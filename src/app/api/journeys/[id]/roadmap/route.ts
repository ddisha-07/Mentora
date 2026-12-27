import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { requireUser } from '@/lib/firestore/backendHelpers';
import { mockCourses } from '@/lib/admin/data/mockCourses';

const LEVEL_NAMES: Record<number, string> = {
  1: 'Days 1–30 · Foundations & Core Gaps',
  2: 'Days 31–60 · Applied Architecture',
  3: 'Days 61–90 · Mastery & Specialization',
};

const PRESET_JOURNEYS: Record<
  string,
  { title: string; role: string; level: string; topics: string[] }
> = {
  demo: {
    title: 'Full-Stack Cloud Architect',
    role: 'Lead Cloud Architect',
    level: 'intermediate',
    topics: [
      'Core Cloud Resilience & Multi-Region VPCs',
      'Distributed Event-Driven Systems & Kafka',
      'Zero-Downtime Terraform & Kubernetes',
    ],
  },
  'backend-spec': {
    title: 'Senior Backend & Distributed Systems Specialist',
    role: 'Staff Backend Engineer',
    level: 'intermediate',
    topics: [
      'Concurrency Models & Distributed Locks',
      'PostgreSQL Partitioning & Indexing Internals',
      'High-Throughput gRPC & Kafka Pipelines',
    ],
  },
  'ai-engineer': {
    title: 'AI Systems & LLM Application Engineer',
    role: 'Applied AI Engineer',
    level: 'intermediate',
    topics: [
      'Production RAG Pipelines & Embeddings',
      'Agentic Workflows & Tool Calling',
      'LLM Evaluation Telemetry & Guardrails',
    ],
  },
  'devops-lead': {
    title: 'DevOps & Cloud-Native Platform Lead',
    role: 'Platform Engineering Lead',
    level: 'intermediate',
    topics: [
      'Kubernetes Control Planes & Helm Charts',
      'GitOps Delivery with ArgoCD',
      'OpenTelemetry & Prometheus Observability',
    ],
  },
  'frontend-architect': {
    title: 'Frontend Performance & Design Systems Architect',
    role: 'Staff Frontend Engineer',
    level: 'intermediate',
    topics: [
      'Enterprise Design Tokens & Accessibility',
      'Next.js Server Components & Streaming',
      'Core Web Vitals & Bundle Diagnostics',
    ],
  },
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
      // 1. Recover from saved CareerLens skill_gap_reports if course creation didn't finish in time
      const reportsSnap = await adminDb
        .collection('skill_gap_reports')
        .where('userId', '==', userId)
        .get()
        .catch(() => null);

      const userReports = (reportsSnap?.docs || [])
        .map((d: any) => d.data())
        .filter((r: any) => r?.plan)
        .sort(
          (a: any, b: any) =>
            new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
        );

      const matchedReport =
        userReports.find((r: any) => r.journeyId === id) ||
        (id === 'active' ? userReports[0] : userReports[0]);

      if (matchedReport?.plan) {
        const resolvedCourseId = id !== 'active' ? id : matchedReport.journeyId || `cl_${Date.now()}`;
        const horizonItems = [
          ...(Array.isArray(matchedReport.plan.days30)
            ? matchedReport.plan.days30.map((item: any) => ({ ...item, tier: 1 }))
            : []),
          ...(Array.isArray(matchedReport.plan.days60)
            ? matchedReport.plan.days60.map((item: any) => ({ ...item, tier: 2 }))
            : []),
          ...(Array.isArray(matchedReport.plan.days90)
            ? matchedReport.plan.days90.map((item: any) => ({ ...item, tier: 3 }))
            : []),
        ];

        const levelsMap: Record<number, any[]> = { 1: [], 2: [], 3: [] };
        const backfillBatch = adminDb.batch();
        const courseRef = adminDb.collection('courses').doc(resolvedCourseId);
        backfillBatch.set(
          courseRef,
          {
            title: `${matchedReport.targetTitle || 'CareerLens'} 30/60/90 Roadmap`,
            description: matchedReport.narrative?.executiveSummary || 'Personalized CareerLens roadmap.',
            category: matchedReport.fieldOfInterest || 'AI & Engineering',
            difficulty: String(matchedReport.currentLevel || 'intermediate').toLowerCase(),
            status: 'published',
            createdBy: userId,
            xpCount: Math.max(1, horizonItems.length) * 100,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        backfillBatch.set(
          adminDb.collection('user_courses').doc(`${userId}_${resolvedCourseId}`),
          {
            userId,
            courseId: resolvedCourseId,
            status: 'in_progress',
            progress: 0,
            completedModuleIds: [],
            enrolledAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        horizonItems.forEach((item: any, idx: number) => {
          const modId = `${resolvedCourseId}_mod_${idx + 1}`;
          const tier = [1, 2, 3].includes(item.tier) ? item.tier : 1;
          const title = item.resource?.title || `Module ${idx + 1}`;
          const desc = `${item.resource?.description || 'Core gap milestone'} (Covers: ${(item.gapCoverage || []).join(', ')})`;

          backfillBatch.set(
            adminDb.collection('modules').doc(modId),
            {
              courseId: resolvedCourseId,
              title,
              description: desc,
              displayOrder: idx + 1,
              tier,
              horizon: item.horizon || `days${tier * 30}`,
              xp: 100,
              estimatedTime: (Number(item.estimatedHours) || 6) * 60,
              status: 'active',
              createdAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          levelsMap[tier].push({
            id: modId,
            journeyId: resolvedCourseId,
            courseId: resolvedCourseId,
            title,
            skill: `${String(item.horizon || 'ROADMAP').toUpperCase()} · ${title}`,
            description: desc,
            level: tier,
            order: idx + 1,
            estimatedHours: Number(item.estimatedHours) || 6,
            status: idx === 0 ? 'available' : 'locked',
            completedAt: null,
          });
        });

        await backfillBatch.commit().catch(() => null);

        return NextResponse.json({
          journey: {
            id: resolvedCourseId,
            title: `${matchedReport.targetTitle || 'CareerLens'} 30/60/90 Roadmap`,
            role: matchedReport.fieldOfInterest || 'Personalized Track',
            level: String(matchedReport.currentLevel || 'intermediate').toLowerCase(),
            totalModules: horizonItems.length,
          },
          levels: [1, 2, 3].map((lvl) => ({
            level: lvl,
            name: LEVEL_NAMES[lvl] || `Level ${lvl}`,
            modules: levelsMap[lvl] || [],
          })),
        });
      }

      // 2. Fallback to catalog mockCourses or preset journey tracks (e.g., 'crs_1', 'demo', 'backend-spec')
      const mockCourse = mockCourses.find((c) => c.id === id);
      if (mockCourse) {
        const levelsMap: Record<number, any[]> = { 1: [], 2: [], 3: [] };
        (mockCourse.modules || []).forEach((mod: any, idx: number) => {
          const lvl = idx < 2 ? 1 : idx < 4 ? 2 : 3;
          levelsMap[lvl].push({
            id: mod.id || `${mockCourse.id}_mod_${idx + 1}`,
            journeyId: mockCourse.id,
            courseId: mockCourse.id,
            title: mod.title,
            description: mod.tagline || mod.content?.summary || mockCourse.description,
            level: lvl,
            order: idx + 1,
            estimatedHours: 4,
            xpPoints: 100,
            status: idx === 0 ? 'available' : 'locked',
            video: mod.video,
            flashcards: mod.flashcards,
            completedAt: null,
          });
        });

        return NextResponse.json({
          journey: {
            id: mockCourse.id,
            title: mockCourse.title,
            role: mockCourse.category,
            level: mockCourse.level,
            totalModules: mockCourse.modules?.length || 0,
          },
          levels: [1, 2, 3].map((lvl) => ({
            level: lvl,
            name: LEVEL_NAMES[lvl] || `Level ${lvl}`,
            modules: levelsMap[lvl] || [],
          })),
        });
      }

      const preset = PRESET_JOURNEYS[id];
      const ucSnap = await adminDb.collection('user_courses').doc(`${userId}_${id}`).get().catch(() => null);
      if (preset || ucSnap?.exists) {
        const ucData = ucSnap?.data() || {};
        const title = preset?.title || ucData.courseTitle || 'Personalized Learning Roadmap';
        const role = preset?.role || ucData.courseCategory || 'Career Track';
        const topics = preset?.topics || [
          `${title}: Core Foundations`,
          `${title}: Applied Architecture`,
          `${title}: Production Mastery Gate`,
        ];

        const levels = topics.map((topic, idx) => ({
          level: idx + 1,
          name: LEVEL_NAMES[idx + 1] || `Level ${idx + 1}`,
          modules: [
            {
              id: `${id}_mod_${idx + 1}`,
              journeyId: id,
              courseId: id,
              title: topic,
              description: ucData.courseDescription || `Master ${topic} through guided drills and checkpoint evaluations.`,
              level: idx + 1,
              order: idx + 1,
              estimatedHours: 6,
              xpPoints: 100,
              status: idx === 0 ? 'available' : 'locked',
              completedAt: null,
            },
          ],
        }));

        return NextResponse.json({
          journey: {
            id,
            title,
            role,
            level: preset?.level || 'intermediate',
            totalModules: topics.length,
          },
          levels,
        });
      }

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
