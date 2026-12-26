import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/utils/firebase/admin';
import { getAdminReports, addAdminReport, AdminReportItem } from '@/lib/admin/services/adminReportStore';
import { requireUser, verifyAdminRequest } from '@/lib/firestore/backendHelpers';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    let reports: any[] = [];

    try {
      const snap = await adminDb
        .collection('admin_reports')
        .orderBy('completedAt', 'desc')
        .limit(30)
        .get();

      if (!snap.empty) {
        reports = snap.docs.map((doc: any) => ({
          id: doc.id,
          ...doc.data(),
        }));
      }
    } catch (err: any) {
      console.warn('Firestore admin_reports fetch error (using memory store fallback):', err?.message);
    }

    // Merge shared memory store reports with fetched Firestore reports avoiding duplicate IDs
    const storeReports = getAdminReports();
    const reportMap = new Map<string, any>();
    [...storeReports, ...reports].forEach((r) => {
      reportMap.set(r.id, r);
    });

    const combined = Array.from(reportMap.values()).sort(
      (a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
    );

    return NextResponse.json({
      success: true,
      reports: combined,
      total: combined.length,
    });
  } catch (error: any) {
    console.error('Error fetching admin reports:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch admin reports', reports: getAdminReports() },
      { status: 500 }
    );
  }
}

const ALLOWED_ACTIVITY_TYPES: ReadonlySet<AdminReportItem['activityType']> = new Set([
  'concept',
  'flashcards',
  'video',
  'dialogue',
  'quiz',
  'task',
]);

export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const limited = applyRateLimit(request, {
    key: 'admin_reports_post',
    limit: 30,
    windowMs: 60_000,
    identifier: auth.uid,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const rawXp = typeof body.xpReward === 'number' && Number.isFinite(body.xpReward) ? body.xpReward : 50;
    const rawScore = typeof body.score === 'number' && Number.isFinite(body.score) ? body.score : null;
    const requestedActivityType = String(body.activityType || 'concept').trim();
    const activityType: AdminReportItem['activityType'] = ALLOWED_ACTIVITY_TYPES.has(
      requestedActivityType as AdminReportItem['activityType']
    )
      ? (requestedActivityType as AdminReportItem['activityType'])
      : 'concept';

    const newReport: AdminReportItem = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      userId: auth.uid,
      userName: String(body.userName || auth.email?.split('@')[0] || 'Learner').trim().slice(0, 80),
      courseId: String(body.courseId || 'crs_1').trim().slice(0, 80),
      courseTitle: String(body.courseTitle || 'Machine Learning Fundamentals').trim().slice(0, 140),
      tileId: String(body.tileId || body.moduleId || 'mod_1').trim().slice(0, 80),
      tileTitle: String(body.tileTitle || body.title || 'Roadmap Activity').trim().slice(0, 140),
      activityType,
      xpReward: Math.min(500, Math.max(0, Math.round(rawXp))),
      score: rawScore === null ? null : Math.min(100, Math.max(0, Math.round(rawScore))),
      completedAt: new Date().toISOString(),
    };

    addAdminReport(newReport);

    try {
      await adminDb.collection('admin_reports').add(newReport);
    } catch {}

    return NextResponse.json({
      success: true,
      report: newReport,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to save admin report' },
      { status: 500 }
    );
  }
}
