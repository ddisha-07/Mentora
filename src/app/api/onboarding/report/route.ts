import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({
        authenticated: false,
        report: null,
        user: null,
      });
    }

    const { adminDb } = await import('@/utils/firebase/admin');

    const userDoc = await adminDb.collection('users').doc(sessionUser.uid).get();
    const userData = userDoc.exists ? userDoc.data() : null;

    const reportsSnap = await adminDb
      .collection('skill_gap_reports')
      .where('userId', '==', sessionUser.uid)
      .get();

    let latestReport: any = null;
    if (!reportsSnap.empty) {
      const sorted = reportsSnap.docs
        .map((doc: any) => ({ id: doc.id, ...doc.data() }))
        .sort((a: any, b: any) => {
          const tA = new Date(a.createdAt || 0).getTime();
          const tB = new Date(b.createdAt || 0).getTime();
          return tB - tA;
        });
      latestReport = sorted[0];
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        uid: sessionUser.uid,
        name: userData?.name || sessionUser.name || 'Learner',
        email: userData?.email || sessionUser.email || '',
        targetRole: userData?.targetRole || latestReport?.targetTitle || null,
        readinessScore: userData?.readinessScore ?? latestReport?.readinessScore ?? null,
        activeJourneyId: userData?.activeJourneyId || latestReport?.journeyId || null,
      },
      report: latestReport,
    });
  } catch (error: any) {
    console.warn('Error loading onboarding report:', error?.message || error);
    return NextResponse.json({
      authenticated: false,
      report: null,
      user: null,
    });
  }
}
