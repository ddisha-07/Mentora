import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { applyRateLimit } from '@/lib/security/rateLimit';

const DEMO_QUIZ_ID = '00000000-0000-0000-0000-000000000001';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const sessionUser = await getAuthenticatedUser(request, { checkRevoked: true });
    if (!sessionUser?.uid) {
      return NextResponse.json(
        { error: 'Authentication required to submit quiz attempt' },
        { status: 401 }
      );
    }
    const resolvedUserId = sessionUser.uid;

    const limited = applyRateLimit(request, {
      key: 'quiz_attempt',
      limit: 20,
      windowMs: 60_000,
      identifier: resolvedUserId,
    });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const { answers } = body;

    if (!answers) {
      return NextResponse.json(
        { error: 'Submitted answers are required' },
        { status: 400 }
      );
    }

    // 1. Locate quiz
    let targetQuizId = id;
    let quizDoc = await adminDb.collection('quizzes').doc(targetQuizId).get();

    if (!quizDoc.exists) {
      targetQuizId = DEMO_QUIZ_ID;
      quizDoc = await adminDb.collection('quizzes').doc(targetQuizId).get();
    }

    if (!quizDoc.exists) {
      return NextResponse.json({ error: 'Quiz not found' }, { status: 404 });
    }

    const quizData = quizDoc.data()!;
    const questions = quizData.questions || [];

    // 2. Evaluate answers without defaulting missing answer keys to index 0
    let correctCount = 0;
    const totalQuestions = questions.length;

    const answerBreakdown = questions.map((q: any, idx: number) => {
      let selected: number | undefined;
      if (typeof answers === 'object' && !Array.isArray(answers)) {
        selected = answers[q.id] ?? answers[idx] ?? answers[String(idx)];
      } else if (Array.isArray(answers)) {
        selected = answers[idx];
      }

      const rawCorrect =
        typeof q.correctIndex === 'number'
          ? q.correctIndex
          : typeof q.correctAnswer === 'number'
            ? q.correctAnswer
            : null;
      const isCorrect =
        rawCorrect !== null && typeof selected === 'number' && selected === rawCorrect;
      if (isCorrect) {
        correctCount++;
      }

      return {
        questionId: q.id,
        selectedAnswer: selected,
        correctAnswer: rawCorrect,
        isCorrect,
      };
    });

    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const passingThreshold = quizData.passingScore ?? 70;
    const passed = percentage >= passingThreshold;

    // 3. Enforce idempotent XP reward (do not re-award XP for already-passed quizzes)
    let alreadyPassed = false;
    if (passed) {
      const priorPassSnap = await adminDb
        .collection('quiz_attempts')
        .where('userId', '==', resolvedUserId)
        .where('quizId', '==', targetQuizId)
        .where('passed', '==', true)
        .limit(1)
        .get()
        .catch(() => null);
      alreadyPassed = Boolean(priorPassSnap && !priorPassSnap.empty);
    }

    const pointsToAward = passed && !alreadyPassed ? (quizData.rewardPoints || 100) : 0;

    // 4. Record quiz attempt
    const attemptRef = await adminDb.collection('quiz_attempts').add({
      quizId: targetQuizId,
      userId: resolvedUserId,
      score: percentage,
      passed,
      answerBreakdown,
      startedAt: FieldValue.serverTimestamp(),
      completedAt: FieldValue.serverTimestamp(),
    });

    // 5. Award points if passed
    if (passed && pointsToAward > 0) {
      // Use a transaction to safely increment user's totalPoints
      const userRef = adminDb.collection('users').doc(resolvedUserId);
      
      try {
        await adminDb.runTransaction(async (t: any) => {
          const userDocSnap = await t.get(userRef);
          if (userDocSnap.exists) {
            const currentPoints = userDocSnap.data()?.totalPoints || 0;
            const currentActivities = userDocSnap.data()?.activitiesCount || 0;
            t.update(userRef, {
              totalPoints: currentPoints + pointsToAward,
              activitiesCount: currentActivities + 1,
              lastEarnedAt: FieldValue.serverTimestamp(),
            });
          }
        });
      } catch (err) {
        console.error('Failed to award points transaction:', err);
      }

      // Record XP transaction
      await adminDb.collection('xps').add({
        userId: resolvedUserId,
        points: pointsToAward,
        source: 'quiz',
        refId: targetQuizId,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    return NextResponse.json({
      attemptId: attemptRef.id,
      quizId: targetQuizId,
      quizTitle: quizData.title,
      score: correctCount,
      maxScore: totalQuestions,
      percentage,
      passingScore: passingThreshold,
      passed,
      pointsAwarded: pointsToAward,
      answerBreakdown,
      message: passed
        ? `Congratulations! You scored ${percentage}% (>= ${passingThreshold}%) and earned ${pointsToAward} XP!`
        : `You scored ${percentage}%. You need at least ${passingThreshold}% to earn XP. Review the concepts and try again.`,
    });
  } catch (error) {
    console.error('Error evaluating quiz attempt:', error);
    return NextResponse.json(
      { error: 'Internal server error evaluating quiz attempt' },
      { status: 500 }
    );
  }
}
