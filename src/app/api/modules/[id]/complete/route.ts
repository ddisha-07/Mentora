import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionUser = await getAuthenticatedUser(request);
    const userId = sessionUser?.uid || null;

    // 1. Locate current module
    const currentModuleDoc = await adminDb.collection('modules').doc(id).get();
    if (!currentModuleDoc.exists) {
      return NextResponse.json({ error: 'Module not found' }, { status: 404 });
    }
    const currentModule = { id: currentModuleDoc.id, ...currentModuleDoc.data() } as any;

    // 2. Find all modules in this course in sequence
    const allModulesSnap = await adminDb
      .collection('modules')
      .where('courseId', '==', currentModule.courseId)
      .get();

    const allModules = allModulesSnap.docs
      .map((doc: any) => ({ id: doc.id, ...doc.data() } as any))
      .sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0));

    const currentIndex = allModules.findIndex((m: any) => m.id === currentModule.id);
    const nextModule =
      currentIndex >= 0 && currentIndex + 1 < allModules.length
        ? allModules[currentIndex + 1]
        : null;

    // 3. Persist module completion & progress in user_courses and lesson_progress
    let xpAwarded = 0;
    if (userId) {
      const userCourseId = `${userId}_${currentModule.courseId}`;
      const userCourseRef = adminDb.collection('user_courses').doc(userCourseId);

      try {
        const ucSnap = await userCourseRef.get();
        const existingCompleted: string[] = Array.isArray(ucSnap.data()?.completedModuleIds)
          ? ucSnap.data()!.completedModuleIds
          : [];

        const alreadyCompleted = existingCompleted.includes(currentModule.id);
        const updatedCompleted = alreadyCompleted
          ? existingCompleted
          : [...existingCompleted, currentModule.id];

        const progressPercent = Math.min(
          100,
          Math.round((updatedCompleted.length / Math.max(1, allModules.length)) * 100)
        );

        const batch = adminDb.batch();

        batch.set(
          userCourseRef,
          {
            userId,
            courseId: currentModule.courseId,
            completedModuleIds: updatedCompleted,
            progress: progressPercent,
            status: progressPercent >= 100 ? 'completed' : 'in_progress',
            completedAt: progressPercent >= 100 ? FieldValue.serverTimestamp() : null,
            lastAccessedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // Update matching lesson_progress documents
        const lpSnap = await adminDb
          .collection('lesson_progress')
          .where('userId', '==', userId)
          .where('moduleId', '==', currentModule.id)
          .get();

        lpSnap.docs.forEach((lpDoc: any) => {
          batch.set(
            lpDoc.ref,
            {
              status: 'completed',
              progress: 100,
              completedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });

        // Award module XP once
        if (!alreadyCompleted) {
          xpAwarded = Number(currentModule.xp) || 100;
          const userRef = adminDb.collection('users').doc(userId);
          batch.set(
            userRef,
            {
              totalPoints: FieldValue.increment(xpAwarded),
              activitiesCount: FieldValue.increment(1),
              lastEarnedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          const xpRef = adminDb.collection('xps').doc();
          batch.set(xpRef, {
            userId,
            points: xpAwarded,
            source: 'module',
            refId: currentModule.id,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        console.error('Failed to update user course progress:', err);
      }
    }

    let unlockedModule = null;
    if (nextModule) {
      unlockedModule = {
        id: nextModule.id,
        title: nextModule.title,
        order: nextModule.displayOrder,
        level:
          nextModule.tier ||
          (nextModule.displayOrder <= 3 ? 1 : nextModule.displayOrder <= 6 ? 2 : 3),
        status: 'available',
      };
    }

    return NextResponse.json({
      message: 'Module completed successfully',
      xpAwarded,
      completedModule: {
        id: currentModule.id,
        title: currentModule.title,
        status: 'completed',
      },
      nextUnlockedModule: unlockedModule,
      isJourneyComplete: !nextModule,
    });
  } catch (error) {
    console.error('Error completing module:', error);
    return NextResponse.json(
      { error: 'Internal server error completing module' },
      { status: 500 }
    );
  }
}
