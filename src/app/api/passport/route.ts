import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { serializeDoc } from '@/lib/firestore/backendHelpers';
import { applyRateLimit } from '@/lib/security/rateLimit';
import type { CareerLensReport } from '@/lib/careerlens/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface PassportSkillEntry {
  id: string;
  name: string;
  category: string;
  score: number;
  level: string;
  evaluatedAt: string;
  hash: string;
  evaluationsCount: number;
  status: 'verified' | 'pending';
}

export interface PassportBadgeEntry {
  title: string;
  desc: string;
  icon: 'building' | 'zap' | 'gem' | 'flame';
  earned: boolean;
}

export interface PassportPayload {
  passportId: string;
  holderName: string;
  targetRole: string;
  experienceLevel: string;
  issuedOn: string;
  validThru: string;
  signature: string;
  averageScore: number;
  totalXp: number;
  streakDays: number;
  completedModules: number;
  totalModules: number;
  verifiedSkills: PassportSkillEntry[];
  domainProficiency: { domain: string; pct: number; level: string }[];
  badges: PassportBadgeEntry[];
}

function buildPassportId(uid: string): string {
  const shortHash = crypto
    .createHash('sha256')
    .update(`mentora-passport:${uid}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `MTR-PASS-${shortHash}`;
}

function buildSignature(payload: string): string {
  return '0x' + crypto.createHash('sha256').update(payload).digest('hex');
}

function tierLabel(pct: number): string {
  if (pct >= 88) return 'Mastery';
  if (pct >= 75) return 'Advanced';
  if (pct >= 60) return 'Proficient';
  return 'Developing';
}

async function assemblePassportForUser(uid: string): Promise<PassportPayload> {
  const [userDoc, attemptsSnap, skillsSnap, coursesSnap, reportsSnap, streakDoc] = await Promise.all([
    adminDb.collection('users').doc(uid).get().catch(() => null),
    adminDb.collection('quiz_attempts').where('userId', '==', uid).get().catch(() => null),
    adminDb.collection('user_skills').where('userId', '==', uid).get().catch(() => null),
    adminDb.collection('user_courses').where('userId', '==', uid).get().catch(() => null),
    adminDb.collection('skill_gap_reports').where('userId', '==', uid).get().catch(() => null),
    adminDb.collection('user_streaks').doc(uid).get().catch(() => null),
  ]);

  const userData = userDoc?.exists ? serializeDoc(userDoc.id, userDoc.data() || {}) : {};
  const streakData = streakDoc?.exists ? serializeDoc(streakDoc.id, streakDoc.data() || {}) : {};
  const holderName = String(
    userData.fullName || userData.name || userData.email?.split('@')[0] || 'Mentora Learner'
  );

  const reports = (reportsSnap?.docs || [])
    .map((d: any) => d.data() as CareerLensReport)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  const latestReport = reports[0] || null;

  const targetRole = String(
    latestReport?.targetTitle || userData.targetRole || 'Personalized Career Track'
  );
  const experienceLevel = String(
    latestReport?.currentLevel || userData.experienceLevel || 'Starter'
  );

  const attempts = (attemptsSnap?.docs || []).map((d: any) => serializeDoc(d.id, d.data() || {}));
  const passedAttempts = attempts.filter((a: any) => Number(a.score || 0) >= 70);
  const userSkills = (skillsSnap?.docs || []).map((d: any) => serializeDoc(d.id, d.data() || {}));
  const userCourses = (coursesSnap?.docs || []).map((d: any) => serializeDoc(d.id, d.data() || {}));

  const verifiedMap = new Map<string, PassportSkillEntry>();

  for (const attempt of passedAttempts) {
    const title = String(attempt.quizTitle || attempt.courseTitle || attempt.moduleId || 'Verified Evaluation');
    const score = Math.round(Number(attempt.score) || 0);
    const dtStr = attempt.completedAt
      ? new Date(attempt.completedAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : 'Recently';
    const existing = verifiedMap.get(title);
    const evalHash = buildSignature(`${uid}:${title}:${score}`).slice(0, 12);
    if (!existing || score > existing.score) {
      verifiedMap.set(title, {
        id: attempt.id,
        name: title,
        category: String(attempt.category || 'Assessment'),
        score,
        level: tierLabel(score),
        evaluatedAt: dtStr,
        hash: evalHash,
        evaluationsCount: (existing?.evaluationsCount || 0) + 1,
        status: 'verified',
      });
    } else {
      existing.evaluationsCount += 1;
    }
  }

  for (const sk of userSkills) {
    const name = String(sk.skillName || sk.name || '');
    if (!name || verifiedMap.has(name)) continue;
    const score = Math.round(Number(sk.score || sk.proficiency || 75));
    verifiedMap.set(name, {
      id: sk.id,
      name,
      category: String(sk.category || 'Verified Skill'),
      score,
      level: tierLabel(score),
      evaluatedAt: sk.verifiedAt || 'Recently',
      hash: buildSignature(`${uid}:${name}:${score}`).slice(0, 12),
      evaluationsCount: Number(sk.evaluationsCount || 1),
      status: score >= 70 ? 'verified' : 'pending',
    });
  }

  const verifiedSkills = Array.from(verifiedMap.values()).sort((a, b) => b.score - a.score);
  const averageScore =
    verifiedSkills.length > 0
      ? Number(
          (
            verifiedSkills.reduce((sum, s) => sum + s.score, 0) / verifiedSkills.length
          ).toFixed(1)
        )
      : 0;

  const domainProficiency =
    verifiedSkills.length > 0
      ? verifiedSkills.slice(0, 5).map((s) => ({
          domain: s.name,
          pct: s.score,
          level: s.level,
        }))
      : (latestReport?.strengths || []).slice(0, 5).map((s) => ({
          domain: s.skillName,
          pct: Math.round((s.effectiveProficiency / 5) * 100),
          level: tierLabel(Math.round((s.effectiveProficiency / 5) * 100)),
        }));

  const totalXp = Number(userData.totalPoints || 0);
  const completedCoursesCount = userCourses.filter((c: any) => c.status === 'completed').length;
  const streakDays = Math.max(
    0,
    Number(streakData?.longestStreak || 0),
    Number(streakData?.currentStreak || 0),
    Number(userData.streakDays || 0)
  );
  const completedModules = userCourses.reduce(
    (sum: number, c: any) =>
      sum + (Array.isArray(c.completedModuleIds) ? c.completedModuleIds.length : 0),
    0
  );
  const enrolledTotalModules = userCourses.reduce(
    (sum: number, c: any) => sum + Number(c.totalModules || 0),
    0
  );
  const plannedModules = latestReport
    ? (latestReport.plan?.days30?.length || 0) +
      (latestReport.plan?.days60?.length || 0) +
      (latestReport.plan?.days90?.length || 0)
    : 0;
  const totalModules = Math.max(completedModules, enrolledTotalModules || plannedModules || 0);

  const badges: PassportBadgeEntry[] = [
    {
      title: 'Diagnostic Ace',
      desc: 'Score >= 85% on a module evaluation',
      icon: 'zap',
      earned: passedAttempts.some((a: any) => Number(a.score || 0) >= 85),
    },
    {
      title: 'CareerLens Audited',
      desc: 'Complete hybrid skill gap assessment',
      icon: 'building',
      earned: Boolean(latestReport),
    },
    {
      title: 'Track Finisher',
      desc: 'Complete at least 1 full learning track',
      icon: 'gem',
      earned: completedCoursesCount > 0,
    },
    {
      title: 'XP Milestone (500+)',
      desc: 'Earn 500+ verified XP across drills',
      icon: 'flame',
      earned: totalXp >= 500,
    },
  ];

  const passportId = buildPassportId(uid);
  const issuedDate = userData.createdAt ? new Date(userData.createdAt) : new Date();
  const validDate = new Date(issuedDate.getTime());
  validDate.setFullYear(validDate.getFullYear() + 2);

  return {
    passportId,
    holderName,
    targetRole,
    experienceLevel,
    issuedOn: issuedDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    validThru: validDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    signature: buildSignature(`${passportId}:${uid}:${verifiedSkills.length}:${averageScore}`),
    averageScore,
    totalXp,
    streakDays,
    completedModules,
    totalModules,
    verifiedSkills,
    domainProficiency,
    badges,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedPassportId = searchParams.get('passportId')?.trim();

    if (requestedPassportId) {
      const limited = applyRateLimit(request, {
        key: 'passport_lookup',
        limit: 30,
        windowMs: 60_000,
      });
      if (limited) return limited;

      const normalizedId = requestedPassportId.toUpperCase();
      if (!/^MTR-PASS-[A-F0-9]{6}$/.test(normalizedId)) {
        return NextResponse.json(
          { found: false, error: 'Invalid Skill Passport ID format.' },
          { status: 400 }
        );
      }

      const usersSnap = await adminDb.collection('users').limit(200).get();
      const matchedUser = usersSnap.docs.find(
        (d: any) => buildPassportId(d.id) === normalizedId
      );
      if (!matchedUser) {
        return NextResponse.json(
          { found: false, error: 'Skill Passport ID not found.' },
          { status: 404 }
        );
      }
      const passport = await assemblePassportForUser(matchedUser.id);
      return NextResponse.json({ found: true, passport });
    }

    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({
        authenticated: false,
        passport: null,
      });
    }

    const passport = await assemblePassportForUser(sessionUser.uid);
    return NextResponse.json({
      authenticated: true,
      passport,
    });
  } catch (error: any) {
    console.error('GET /api/passport error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to build Skill Passport' },
      { status: 500 }
    );
  }
}
