import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { requireUser } from '@/lib/firestore/backendHelpers';
import { applyRateLimit } from '@/lib/security/rateLimit';
import type { CareerLensReport } from '@/lib/careerlens/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface ContinueLearningCourse {
  id: string;
  title: string;
  category: string;
  moduleTitle: string;
  description: string;
  progress: number;
  completedModules: number;
  totalModules: number;
  remainingMinutes: number;
  totalMinutes: number;
  href: string;
}

export interface CourseHistoryEvent {
  id: string;
  eventType: 'evaluation' | 'module' | 'milestone' | 'quiz' | 'enroll';
  eventLabel: string;
  courseTitle: string;
  instructorAvatar: string;
  instructorName: string;
  lessonsOrCount: string;
  scoreOrXp: string;
  date: string;
  badgeColor: string;
  timestampMs?: number;
}

export interface CourseUserProgress {
  progress: number;
  completedModuleIds: string[];
  status: string;
}

export interface DashboardStatsPayload {
  courses: {
    active: number;
    dueThisWeek: number;
    completed: number;
    monthlyDelta: number;
    activityBars: number[]; // 9 values (8..95)
  };
  learning: {
    weeklyAverageHours: number;
    todayHours: number;
    peakSessionFormatted: string;
    weeklyDeltaHours: number;
    series: number[]; // 7 values (0..100)
  };
  skillGaps: {
    closed: number;
    inReview: number;
    remaining: number;
    completionPercent: number;
  };
  quizzes: {
    avgScore: number;
    totalQuizzes: number;
    avgSpeedFormatted: string;
    monthlyDeltaPercent: number;
  };
  enrolledCourseIds: string[];
  courseProgressById: Record<string, CourseUserProgress>;
  history: CourseHistoryEvent[];
  activeCourse: ContinueLearningCourse | null;
}

const ZERO_STATS: DashboardStatsPayload = {
  courses: {
    active: 0,
    dueThisWeek: 0,
    completed: 0,
    monthlyDelta: 0,
    activityBars: [8, 8, 8, 8, 8, 8, 8, 8, 8],
  },
  learning: {
    weeklyAverageHours: 0,
    todayHours: 0,
    peakSessionFormatted: '00:00h',
    weeklyDeltaHours: 0,
    series: [0, 0, 0, 0, 0, 0, 0],
  },
  skillGaps: {
    closed: 0,
    inReview: 0,
    remaining: 0,
    completionPercent: 0,
  },
  quizzes: {
    avgScore: 0,
    totalQuizzes: 0,
    avgSpeedFormatted: '00:00m',
    monthlyDeltaPercent: 0,
  },
  enrolledCourseIds: [],
  courseProgressById: {},
  history: [],
  activeCourse: null,
};

function toDateSafe(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value?.toDate === 'function') return value.toDate();
  if (typeof value?._seconds === 'number') return new Date(value._seconds * 1000);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDurationHours(minutes: number): string {
  if (!minutes || minutes <= 0) return '00:00h';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}h`;
}

function formatDurationMinutes(seconds: number): string {
  if (!seconds || seconds <= 0) return '00:00m';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}m`;
}

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({
        authenticated: false,
        stats: ZERO_STATS,
      });
    }

    const uid = sessionUser.uid;
    const { adminDb } = await import('@/utils/firebase/admin');

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);

    // Fetch user progress collections in parallel
    const [userCoursesSnap, lessonProgressSnap, quizAttemptsSnap, reportsSnap] =
      await Promise.all([
        adminDb.collection('user_courses').where('userId', '==', uid).get().catch(() => null),
        adminDb.collection('lesson_progress').where('userId', '==', uid).get().catch(() => null),
        adminDb.collection('quiz_attempts').where('userId', '==', uid).get().catch(() => null),
        adminDb.collection('skill_gap_reports').where('userId', '==', uid).get().catch(() => null),
      ]);

    // 1. Courses stats
    const userCourses = userCoursesSnap?.docs.map((d: any) => ({ id: d.id, ...d.data() })) || [];
    const activeCourses = userCourses.filter((c: any) => c.status !== 'completed');
    const completedCourses = userCourses.filter((c: any) => c.status === 'completed');
    const monthlyCourses = userCourses.filter((c: any) => {
      const started = toDateSafe(c.startedAt) || toDateSafe(c.enrolledAt);
      return started ? started >= thirtyDaysAgo : false;
    });
    const enrolledCourseIds = userCourses
      .map((c: any) => String(c.courseId || ''))
      .filter(Boolean);

    // 2. Learning hours & activity series from completed lesson_progress + module durations
    const lessonProgress = lessonProgressSnap?.docs.map((d: any) => d.data()) || [];
    const completedProgress = lessonProgress.filter((lp: any) => lp.status === 'completed');

    let thisWeekMinutes = 0;
    let lastWeekMinutes = 0;
    let todayMinutes = 0;
    let peakSessionMinutes = 0;
    const dailyBuckets = [0, 0, 0, 0, 0, 0, 0]; // last 7 days oldest -> today

    if (completedProgress.length > 0) {
      const moduleIds = Array.from(
        new Set(completedProgress.map((lp: any) => lp.moduleId).filter(Boolean))
      ) as string[];
      const moduleDurationMap = new Map<string, number>();

      await Promise.all(
        moduleIds.slice(0, 30).map(async (mId) => {
          try {
            const mDoc = await adminDb.collection('modules').doc(mId).get();
            if (mDoc.exists) {
              moduleDurationMap.set(mId, Number(mDoc.data()?.estimatedTime) || 45);
            }
          } catch {
            // ignore
          }
        })
      );

      for (const lp of completedProgress) {
        const mins = moduleDurationMap.get(lp.moduleId) || 45;
        const completedAt = toDateSafe(lp.completedAt) || toDateSafe(lp.startedAt) || now;

        if (mins > peakSessionMinutes) {
          peakSessionMinutes = mins;
        }
        if (completedAt.toISOString().slice(0, 10) === todayStr) {
          todayMinutes += mins;
        }
        if (completedAt >= sevenDaysAgo) {
          thisWeekMinutes += mins;
          const daysAgo = Math.min(
            6,
            Math.max(0, Math.floor((now.getTime() - completedAt.getTime()) / 86400000))
          );
          dailyBuckets[6 - daysAgo] += mins;
        } else if (completedAt >= fourteenDaysAgo) {
          lastWeekMinutes += mins;
        }
      }
    }

    const thisWeekHours = Number((thisWeekMinutes / 60).toFixed(1));
    const lastWeekHours = Number((lastWeekMinutes / 60).toFixed(1));
    const todayHours = Number((todayMinutes / 60).toFixed(1));
    const weeklyDeltaHours = Number((thisWeekHours - lastWeekHours).toFixed(1));

    const maxBucket = Math.max(...dailyBuckets, 0);
    const series =
      maxBucket > 0
        ? dailyBuckets.map((v) => Math.round((v / maxBucket) * 100))
        : [0, 0, 0, 0, 0, 0, 0];

    const activityBars =
      maxBucket > 0
        ? [
            ...dailyBuckets.map((v) => Math.max(12, Math.round((v / maxBucket) * 95))),
            Math.max(12, Math.round((todayMinutes / maxBucket) * 95)),
            Math.max(12, Math.round((peakSessionMinutes / Math.max(peakSessionMinutes, 60)) * 75)),
          ]
        : [8, 8, 8, 8, 8, 8, 8, 8, 8];

    // 3. Skill Gaps from latest CareerLens report
    let skillGapsStats = {
      closed: 0,
      inReview: 0,
      remaining: 0,
      completionPercent: 0,
    };

    if (reportsSnap && !reportsSnap.empty) {
      const sortedReports = reportsSnap.docs
        .map((d: any) => d.data() as CareerLensReport)
        .sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
      const latest = sortedReports[0];
      if (latest) {
        skillGapsStats = {
          closed: latest.strengths?.length ?? 0,
          inReview: latest.extractedSkills?.length ?? 0,
          remaining: latest.skillGaps?.length ?? 0,
          completionPercent: latest.readinessScore ?? 0,
        };
      }
    }

    // 4. Quiz Performance
    const attempts = quizAttemptsSnap?.docs.map((d: any) => d.data()) || [];
    const totalQuizzes = attempts.length;
    let avgScore = 0;
    let avgDurationSecs = 0;
    let monthlyDeltaPercent = 0;

    if (totalQuizzes > 0) {
      const scoreSum = attempts.reduce((acc: number, a: any) => acc + (Number(a.score) || 0), 0);
      avgScore = Math.round(scoreSum / totalQuizzes);

      let durationSum = 0;
      let durationCount = 0;
      const recentScores: number[] = [];
      const olderScores: number[] = [];

      for (const a of attempts) {
        const started = toDateSafe(a.startedAt);
        const completed = toDateSafe(a.completedAt);
        if (started && completed) {
          const diffSec = Math.max(15, Math.round((completed.getTime() - started.getTime()) / 1000));
          durationSum += diffSec;
          durationCount += 1;
        }
        const refDate = completed || started;
        if (refDate && refDate >= thirtyDaysAgo) {
          recentScores.push(Number(a.score) || 0);
        } else {
          olderScores.push(Number(a.score) || 0);
        }
      }

      avgDurationSecs = durationCount > 0 ? Math.round(durationSum / durationCount) : 0;
      if (recentScores.length > 0 && olderScores.length > 0) {
        const recentAvg = recentScores.reduce((a, b) => a + b, 0) / recentScores.length;
        const olderAvg = olderScores.reduce((a, b) => a + b, 0) / olderScores.length;
        monthlyDeltaPercent = Math.round(recentAvg - olderAvg);
      } else if (recentScores.length > 0) {
        monthlyDeltaPercent = avgScore;
      }
    }

    // 5. Resolve most recent in-progress course for Continue Learning card
    let activeCourse: ContinueLearningCourse | null = null;
    if (activeCourses.length > 0) {
      const sortedActive = [...activeCourses].sort((a: any, b: any) => {
        const tA =
          (toDateSafe(a.lastAccessedAt) || toDateSafe(a.startedAt) || toDateSafe(a.enrolledAt))?.getTime() || 0;
        const tB =
          (toDateSafe(b.lastAccessedAt) || toDateSafe(b.startedAt) || toDateSafe(b.enrolledAt))?.getTime() || 0;
        return tB - tA;
      });
      const latestUc = sortedActive[0] as any;
      const cid = String(latestUc.courseId || '');
      const completedSet = new Set<string>(
        Array.isArray(latestUc.completedModuleIds) ? latestUc.completedModuleIds : []
      );

      let courseTitle = latestUc.courseTitle || 'Active Learning Track';
      let courseCategory = latestUc.courseCategory || 'Mentora Track';
      let courseDesc = latestUc.courseDescription || 'Continue your personalized learning modules.';
      let moduleTitle = courseTitle;
      let totalModules = 1;
      let completedModules = completedSet.size;
      let totalMinutes = 60;
      let remainingMinutes = 60;
      let href = '/dashboard/courses';

      if (cid) {
        try {
          const courseDoc = await adminDb.collection('courses').doc(cid).get();
          if (courseDoc.exists) {
            const cData = courseDoc.data() as any;
            courseTitle = cData.title || courseTitle;
            courseCategory = cData.category || courseCategory;
            courseDesc = cData.description || courseDesc;
            href = `/dashboard/journeys/${cid}`;

            const modsSnap = await adminDb.collection('modules').where('courseId', '==', cid).get();
            if (!modsSnap.empty) {
              const mods = modsSnap.docs
                .map((m: any) => ({ id: m.id, ...m.data() }))
                .sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0));
              totalModules = mods.length;
              const nextMod = mods.find((m: any) => !completedSet.has(m.id)) || mods[0];
              moduleTitle = nextMod?.title || courseTitle;
              totalMinutes = Math.max(30, Number(nextMod?.estimatedTime) || 60);
              remainingMinutes = completedSet.has(nextMod?.id) ? 0 : totalMinutes;
            }
          }
        } catch {
          // keep fallback metadata stored on user_courses
        }
      }

      activeCourse = {
        id: cid,
        title: courseTitle,
        category: courseCategory,
        moduleTitle,
        description: courseDesc,
        progress: Number(latestUc.progress) || 0,
        completedModules,
        totalModules,
        remainingMinutes,
        totalMinutes,
        href,
      };
    }

    // 6. Per-course user progress & real activity history
    const courseProgressById: Record<string, CourseUserProgress> = {};
    for (const c of userCourses) {
      const cid = String((c as any).courseId || '');
      if (!cid) continue;
      courseProgressById[cid] = {
        progress: Number((c as any).progress) || 0,
        completedModuleIds: Array.isArray((c as any).completedModuleIds)
          ? (c as any).completedModuleIds
          : [],
        status: String((c as any).status || 'in_progress'),
      };
    }

    const formatShortDate = (d: Date | null): string => {
      if (!d) return 'Today';
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    const history: CourseHistoryEvent[] = [];

    for (const c of userCourses as any[]) {
      const dt = toDateSafe(c.enrolledAt) || toDateSafe(c.startedAt);
      const completedCount = Array.isArray(c.completedModuleIds) ? c.completedModuleIds.length : 0;
      history.push({
        id: `enroll_${c.id || c.courseId}`,
        eventType: 'enroll',
        eventLabel: 'Course Enrolled',
        courseTitle: c.courseTitle || c.courseId || 'Learning Track',
        instructorAvatar: 'MF',
        instructorName: 'Mentora Faculty',
        lessonsOrCount: `${completedCount} done`,
        scoreOrXp: `${Number(c.progress) || 0}%`,
        date: formatShortDate(dt),
        badgeColor: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
        timestampMs: dt?.getTime() || 0,
      });
    }

    for (const lp of completedProgress as any[]) {
      const dt = toDateSafe(lp.completedAt) || toDateSafe(lp.startedAt);
      history.push({
        id: `mod_${lp.moduleId}_${dt?.getTime() || 0}`,
        eventType: 'module',
        eventLabel: 'Module Completed',
        courseTitle: lp.moduleTitle || lp.courseTitle || lp.moduleId || 'Course Module',
        instructorAvatar: 'MF',
        instructorName: 'Mentora Faculty',
        lessonsOrCount: '1 module',
        scoreOrXp: `+${Number(lp.xpAwarded) || 100} XP`,
        date: formatShortDate(dt),
        badgeColor: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
        timestampMs: dt?.getTime() || 0,
      });
    }

    for (const a of attempts as any[]) {
      const dt = toDateSafe(a.completedAt) || toDateSafe(a.startedAt);
      const scoreVal = Math.round(Number(a.score) || 0);
      const passed = scoreVal >= 70;
      history.push({
        id: `quiz_${a.moduleId || a.quizId || 'eval'}_${dt?.getTime() || 0}`,
        eventType: passed ? 'evaluation' : 'quiz',
        eventLabel: passed ? 'Evaluation Passed' : 'Diagnostic Quiz',
        courseTitle: a.quizTitle || a.courseTitle || a.moduleId || 'Assessment',
        instructorAvatar: 'MF',
        instructorName: 'Mentora Faculty',
        lessonsOrCount: `${Number(a.totalQuestions) || 1} items`,
        scoreOrXp: `${scoreVal}%`,
        date: formatShortDate(dt),
        badgeColor: passed
          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
          : 'text-purple-400 bg-purple-500/10 border-purple-500/20',
        timestampMs: dt?.getTime() || 0,
      });
    }

    if (reportsSnap && !reportsSnap.empty) {
      const latestDoc = reportsSnap.docs
        .map((d: any) => ({ id: d.id, ...(d.data() as CareerLensReport) }))
        .sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        )[0];
      if (latestDoc) {
        const dt = toDateSafe(latestDoc.createdAt);
        history.push({
          id: `report_${latestDoc.id}`,
          eventType: 'milestone',
          eventLabel: 'Skill Gap Audit',
          courseTitle: latestDoc.targetTitle || 'CareerLens Readiness',
          instructorAvatar: 'CL',
          instructorName: 'CareerLens',
          lessonsOrCount: `${latestDoc.extractedSkills?.length || 0} skills`,
          scoreOrXp: `${latestDoc.readinessScore ?? 0}/100`,
          date: formatShortDate(dt),
          badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
          timestampMs: dt?.getTime() || 0,
        });
      }
    }

    history.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

    const stats: DashboardStatsPayload = {
      courses: {
        active: activeCourses.length,
        dueThisWeek: activeCourses.filter((c: any) => (Number(c.progress) || 0) < 100).length,
        completed: completedCourses.length,
        monthlyDelta: monthlyCourses.length,
        activityBars,
      },
      learning: {
        weeklyAverageHours: thisWeekHours,
        todayHours,
        peakSessionFormatted: formatDurationHours(peakSessionMinutes),
        weeklyDeltaHours,
        series,
      },
      skillGaps: skillGapsStats,
      quizzes: {
        avgScore,
        totalQuizzes,
        avgSpeedFormatted: formatDurationMinutes(avgDurationSecs),
        monthlyDeltaPercent,
      },
      enrolledCourseIds,
      courseProgressById,
      history: history.slice(0, 20),
      activeCourse,
    };

    return NextResponse.json({
      authenticated: true,
      stats,
    });
  } catch (error) {
    console.warn('Dashboard stats fetch warning:', error);
    return NextResponse.json({
      authenticated: false,
      stats: ZERO_STATS,
    });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const limited = applyRateLimit(request, {
    key: 'dashboard_stats_enroll',
    limit: 30,
    windowMs: 60_000,
    identifier: auth.uid,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const courseId = String(body.courseId || '').trim();
    const enrolled = Boolean(body.enrolled);

    if (!courseId || !/^[A-Za-z0-9_.:-]{1,80}$/.test(courseId)) {
      return NextResponse.json({ error: 'Valid courseId is required' }, { status: 400 });
    }

    const { adminDb, FieldValue } = await import('@/utils/firebase/admin');
    const docRef = adminDb.collection('user_courses').doc(`${auth.uid}_${courseId}`);

    if (enrolled) {
      const existingSnap = await docRef.get();
      if (existingSnap.exists) {
        await docRef.set(
          {
            lastAccessedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        await docRef.set(
          {
            userId: auth.uid,
            courseId,
            courseTitle: body.courseTitle ? String(body.courseTitle).trim().slice(0, 140) : undefined,
            courseCategory: body.courseCategory ? String(body.courseCategory).trim().slice(0, 80) : undefined,
            courseDescription: body.courseDescription
              ? String(body.courseDescription).trim().slice(0, 500)
              : undefined,
            status: 'in_progress',
            progress: 0,
            completedModuleIds: [],
            startedAt: FieldValue.serverTimestamp(),
            enrolledAt: FieldValue.serverTimestamp(),
            lastAccessedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    } else {
      await docRef.delete();
    }

    return NextResponse.json({ persisted: true, courseId, enrolled });
  } catch (error: any) {
    console.warn('Dashboard course enroll warning:', error?.message || error);
    return NextResponse.json({ persisted: false }, { status: 500 });
  }
}
