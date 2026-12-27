import { NextRequest, NextResponse } from 'next/server';
import {
  OCCUPATIONS_CATALOG,
  buildHorizonPlan,
  computeGapAnalysis,
  getOccupationByIdOrTitle,
} from '@/lib/careerlens';
import type {
  CareerLensReport,
  ExtractedSkillEvidence,
  RedactionSummary,
  TargetRequirement,
} from '@/lib/careerlens';
import { synthesizeGroundedNarrative } from '@/lib/ai/careerlensPrompts';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'onboarding-analyze',
    limit: 15,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const targetMode: 'role' | 'jd' = body.targetMode === 'jd' ? 'jd' : 'role';
    const targetId: string | undefined = body.targetId;
    const targetTitleInput: string = String(body.targetTitle || '').trim();
    const fieldOfInterestInput: string = String(body.fieldOfInterest || '').trim();
    const weeklyHours = Math.min(40, Math.max(2, Number(body.weeklyHours) || 8));

    const userSkills: ExtractedSkillEvidence[] = Array.isArray(body.userSkills)
      ? body.userSkills
      : [];

    let targetRequirements: TargetRequirement[] = Array.isArray(body.targetRequirements)
      ? body.targetRequirements
      : [];

    const fallbackOccupation =
      (targetId ? getOccupationByIdOrTitle(targetId) : undefined) ||
      (targetTitleInput ? getOccupationByIdOrTitle(targetTitleInput) : undefined) ||
      OCCUPATIONS_CATALOG[0];

    if (targetRequirements.length === 0) {
      targetRequirements = fallbackOccupation.requirements;
    }

    const targetTitle = targetTitleInput || fallbackOccupation.title;
    const fieldOfInterest = fieldOfInterestInput || fallbackOccupation.category;
    const redactionSummary: RedactionSummary = body.redactionSummary || {
      emailsRedacted: 0,
      phonesRedacted: 0,
      addressesRedacted: 0,
      idsRedacted: 0,
    };

    // 1. Deterministic Gap Scoring Engine
    const gapOutput = computeGapAnalysis({
      userSkills,
      targetRequirements,
    });

    // 2. Deterministic MMR Recommender & 30/60/90-Day Plan Packer
    const plan = buildHorizonPlan({
      skillGaps: gapOutput.skillGaps,
      userLevel: gapOutput.currentLevel,
      weeklyHours,
    });

    // 3. Run P-05 Narrative Synthesis and session verification in parallel (< 5s total)
    const [narrative, sessionUser] = await Promise.all([
      synthesizeGroundedNarrative({
        targetTitle,
        readinessScore: gapOutput.readinessScore,
        currentLevel: gapOutput.currentLevel,
        skillGaps: gapOutput.skillGaps,
        strengths: gapOutput.strengths,
        plan,
      }),
      getAuthenticatedUser(request),
    ]);

    const reportId = `cl_${Date.now()}`;
    const createdAt = new Date().toISOString();

    const report: CareerLensReport = {
      reportId,
      createdAt,
      targetMode,
      targetId: targetId || (targetMode === 'role' ? fallbackOccupation.id : undefined),
      targetTitle,
      fieldOfInterest,
      weeklyHours,
      readinessScore: gapOutput.readinessScore,
      currentLevel: gapOutput.currentLevel,
      redactionSummary,
      extractedSkills: gapOutput.normalizedUserSkills,
      skillGaps: gapOutput.skillGaps,
      strengths: gapOutput.strengths,
      plan,
      narrative,
    };

    // 4. Persist to Cloud Firestore when authenticated (bounded to 2.2s so UI always completes < 5s)
    let persisted = false;

    if (sessionUser?.uid) {
      report.userId = sessionUser.uid;
      const persistPromise = (async () => {
        try {
          const { adminDb, FieldValue } = await import('@/utils/firebase/admin');
          const batch = adminDb.batch();

          // Build Mentora 3-tier course/journey from the 30/60/90-day plan
          const horizonModules = [
            ...plan.days30.map((item) => ({ ...item, tier: 1 })),
            ...plan.days60.map((item) => ({ ...item, tier: 2 })),
            ...plan.days90.map((item) => ({ ...item, tier: 3 })),
          ];

          const newCourseRef = adminDb.collection('courses').doc();
          report.journeyId = newCourseRef.id;

          const userRef = adminDb.collection('users').doc(sessionUser.uid);
          const existingUserSnap = await userRef.get();
          const alreadyOnboarded = Boolean(existingUserSnap.data()?.onboardingComplete);

          batch.set(
            userRef,
            {
              onboardingComplete: true,
              targetRole: targetTitle,
              fieldOfInterest,
              experienceLevel: gapOutput.currentLevel.toLowerCase(),
              readinessScore: gapOutput.readinessScore,
              activeJourneyId: newCourseRef.id,
              latestReportId: reportId,
              updatedAt: FieldValue.serverTimestamp(),
              ...(alreadyOnboarded
                ? {}
                : {
                    totalPoints: FieldValue.increment(50),
                    activitiesCount: FieldValue.increment(1),
                  }),
            },
            { merge: true }
          );

          // Persist CareerLens report
          const reportRef = adminDb.collection('skill_gap_reports').doc(reportId);
          batch.set(reportRef, {
            ...report,
            createdAtServer: FieldValue.serverTimestamp(),
          });

          // Persist user_skills with proficiency + evidence
          for (const sk of gapOutput.normalizedUserSkills) {
            const userSkillRef = adminDb
              .collection('user_skills')
              .doc(`${sessionUser.uid}_${sk.skillId}`);
            batch.set(
              userSkillRef,
              {
                userId: sessionUser.uid,
                skillId: sk.skillId,
                skillName: sk.skillName,
                category: sk.category,
                level: Math.round(sk.proficiency),
                proficiency: sk.proficiency,
                effectiveProficiency: sk.decayedProficiency,
                monthsSinceLastUsed: sk.monthsSinceLastUsed,
                evidenceQuote: sk.evidenceQuote,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }

          // Persist Journey Course + Modules + Lessons + Progress
          batch.set(newCourseRef, {
            title: `${targetTitle} 30/60/90 Roadmap`,
            description: narrative.executiveSummary,
            category: fieldOfInterest,
            difficulty: gapOutput.currentLevel.toLowerCase(),
            status: 'published',
            createdBy: sessionUser.uid,
            xpCount: Math.max(1, horizonModules.length) * 100,
            estimatedTime: Math.round(plan.totalPlannedHours * 60),
            dailyGoal: Math.round((weeklyHours * 60) / 7),
            tags: [targetTitle, gapOutput.currentLevel, ...gapOutput.skillGaps.slice(0, 3).map((g) => g.skillName)],
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

          const userCourseRef = adminDb
            .collection('user_courses')
            .doc(`${sessionUser.uid}_${newCourseRef.id}`);
          batch.set(userCourseRef, {
            userId: sessionUser.uid,
            courseId: newCourseRef.id,
            status: 'in_progress',
            progress: 0,
            completedModuleIds: [],
            startedAt: FieldValue.serverTimestamp(),
            enrolledAt: FieldValue.serverTimestamp(),
          });

          horizonModules.forEach((item, idx) => {
            const modRef = adminDb.collection('modules').doc();
            batch.set(modRef, {
              courseId: newCourseRef.id,
              title: item.resource.title,
              description: `${item.resource.description} (Covers: ${item.gapCoverage.join(', ')})`,
              displayOrder: idx + 1,
              tier: item.tier,
              horizon: item.horizon,
              xp: 100,
              estimatedTime: item.estimatedHours * 60,
              status: 'active',
              createdAt: FieldValue.serverTimestamp(),
            });

            const lessonRef = adminDb.collection('lessons').doc();
            batch.set(lessonRef, {
              moduleId: modRef.id,
              title: item.resource.title,
              description: item.resource.description,
              content: item.resource.description,
              type: item.resource.type,
              displayOrder: 1,
              xp: 100,
              estimatedTime: item.estimatedHours * 60,
              status: 'active',
              createdAt: FieldValue.serverTimestamp(),
            });

            const progressRef = adminDb
              .collection('lesson_progress')
              .doc(`${sessionUser.uid}_${lessonRef.id}`);
            batch.set(progressRef, {
              userId: sessionUser.uid,
              courseId: newCourseRef.id,
              moduleId: modRef.id,
              lessonId: lessonRef.id,
              status: idx === 0 ? 'in_progress' : 'not_started',
              progress: 0,
              startedAt: idx === 0 ? FieldValue.serverTimestamp() : null,
            });
          });

          if (!alreadyOnboarded) {
            const xpRef = adminDb.collection('xps').doc();
            batch.set(xpRef, {
              userId: sessionUser.uid,
              points: 50,
              source: 'bonus',
              refId: reportId,
              createdAt: FieldValue.serverTimestamp(),
            });

            const streakRef = adminDb.collection('user_streaks').doc(sessionUser.uid);
            batch.set(
              streakRef,
              {
                userId: sessionUser.uid,
                currentStreak: 1,
                longestStreak: 1,
                lastActivityDate: new Date().toISOString().split('T')[0],
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }

          await batch.commit();
          return true;
        } catch (dbErr) {
          console.warn('Firestore persistence warning in /api/onboarding/analyze:', dbErr);
          return false;
        }
      })();

      persisted = await Promise.race([
        persistPromise,
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4500)),
      ]);
      if (!persisted) {
        delete report.journeyId;
      }
    }

    return NextResponse.json({
      success: true,
      persisted,
      report,
      redirectUrl: persisted && report.journeyId ? `/dashboard/journeys/${report.journeyId}` : '/dashboard/journeys/active',
    });
  } catch (error: any) {
    console.error('CareerLens onboarding analyze error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to compute skill gap analysis.' },
      { status: 500 }
    );
  }
}
