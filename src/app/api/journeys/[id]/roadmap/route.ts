import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/utils/firebase/admin';
import { requireUser } from '@/lib/firestore/backendHelpers';

const LEVEL_NAMES: Record<number, string> = {
  1: 'Days 1–30 · Foundations & Core Gaps',
  2: 'Days 31–60 · Applied Architecture',
  3: 'Days 61–90 · Mastery & Specialization',
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    const userId = auth.uid;

    let targetCourseId = id;
    let courseDocData: any = null;
    let courseDocId: string | null = null;

    if (id === 'active') {
      // Check courses created for/by this user first, then active enrolled user_courses
      const userCoursesSnap = await adminDb
        .collection('courses')
        .where('createdBy', '==', userId)
        .get();
      if (!userCoursesSnap.empty) {
        const sorted = userCoursesSnap.docs.sort((a: any, b: any) => {
          const timeA = a.data().createdAt?.toMillis?.() || new Date(a.data().createdAt || 0).getTime();
          const timeB = b.data().createdAt?.toMillis?.() || new Date(b.data().createdAt || 0).getTime();
          return timeB - timeA;
        });
        courseDocId = sorted[0].id;
        courseDocData = sorted[0].data();
      }

      if (!courseDocData) {
        const enrolledSnap = await adminDb
          .collection('user_courses')
          .where('userId', '==', userId)
          .limit(5)
          .get();
        const firstCid = enrolledSnap.docs[0]?.data()?.courseId;
        if (firstCid) {
          const docSnap = await adminDb.collection('courses').doc(String(firstCid)).get();
          if (docSnap.exists) {
            courseDocId = docSnap.id;
            courseDocData = docSnap.data();
          }
        }
      }

      if (courseDocId) {
        targetCourseId = courseDocId;
      }
    }

    if (!courseDocData && targetCourseId !== 'active') {
      const docSnap = await adminDb.collection('courses').doc(targetCourseId).get();
      if (docSnap.exists) {
        courseDocId = docSnap.id;
        courseDocData = docSnap.data();
      }
    }

    if (!courseDocData || !courseDocId) {
      return NextResponse.json(
        { error: 'No active journey found. Please complete onboarding first.' },
        { status: 404 }
      );
    }

    // Enforce ownership/access: owner, enrolled learner, or published catalog course
    if (
      courseDocData.createdBy &&
      courseDocData.createdBy !== userId &&
      courseDocData.status !== 'Published'
    ) {
      const ucSnap = await adminDb
        .collection('user_courses')
        .doc(`${userId}_${courseDocId}`)
        .get();
      if (!ucSnap.exists) {
        return NextResponse.json(
          { error: 'Forbidden: you do not have access to this roadmap.' },
          { status: 403 }
        );
      }
    }

    // Retrieve modules for this course
    const modulesSnap = await adminDb
      .collection('modules')
      .where('courseId', '==', courseDocId)
      .get();

    const moduleList = modulesSnap.docs
      .map((doc: any) => ({ id: doc.id, ...(doc.data() as any) }))
      .sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0));

    // Load persisted completion set from user_courses
    const completedIds = new Set<string>();
    if (userId) {
      try {
        const ucSnap = await adminDb
          .collection('user_courses')
          .doc(`${userId}_${courseDocId}`)
          .get();
        const completedArr = ucSnap.data()?.completedModuleIds;
        if (Array.isArray(completedArr)) {
          completedArr.forEach((mId: string) => completedIds.add(mId));
        }
      } catch {
        // ignore
      }
    }

    if (moduleList.length === 0) {
      return NextResponse.json({
        journey: {
          id: courseDocId,
          title: courseDocData.title,
          role: courseDocData.category || 'AI Engineer',
          level: courseDocData.difficulty,
          totalModules: 0,
        },
        levels: [
          { level: 1, name: LEVEL_NAMES[1], modules: [] },
          { level: 2, name: LEVEL_NAMES[2], modules: [] },
          { level: 3, name: LEVEL_NAMES[3], modules: [] },
        ],
      });
    }

    const levelsMap: Record<number, any[]> = { 1: [], 2: [], 3: [] };

    for (let i = 0; i < moduleList.length; i++) {
      const mod = moduleList[i];
      const lvl =
        mod.tier && [1, 2, 3].includes(mod.tier)
          ? mod.tier
          : mod.displayOrder <= 3
            ? 1
            : mod.displayOrder <= 6
              ? 2
              : 3;

      const isCompleted = completedIds.has(mod.id);
      const prevCompleted = i === 0 ? true : completedIds.has(moduleList[i - 1].id);
      const status = isCompleted ? 'completed' : prevCompleted ? 'available' : 'locked';

      levelsMap[lvl].push({
        id: mod.id,
        journeyId: mod.courseId,
        courseId: mod.courseId,
        title: mod.title,
        skill: mod.horizon ? `${mod.horizon.toUpperCase()} · ${mod.title}` : mod.title,
        description: mod.description,
        level: lvl,
        order: mod.displayOrder,
        estimatedHours: Math.round((mod.estimatedTime || 360) / 60),
        status,
        completedAt: null,
      });
    }

    const levels = [1, 2, 3].map((lvl) => ({
      level: lvl,
      name: LEVEL_NAMES[lvl] || `Level ${lvl}`,
      modules: levelsMap[lvl] || [],
    }));

    return NextResponse.json({
      journey: {
        id: courseDocId,
        title: courseDocData.title,
        role: courseDocData.category || 'AI Engineer',
        level: courseDocData.difficulty,
        totalModules: moduleList.length,
      },
      levels,
    });
  } catch (error) {
    console.error('Error fetching journey roadmap:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching roadmap' },
      { status: 500 }
    );
  }
}
