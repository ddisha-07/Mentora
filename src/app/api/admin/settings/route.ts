import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { verifyAdminRequest } from '@/lib/firestore/backendHelpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DEFAULT_SETTINGS = {
  orgName: 'Mentora',
  supportEmail: 'support@mentora.io',
  timezone: 'UTC',
  emailNotifs: true,
  pushNotifs: false,
  weeklyDigest: true,
  twoFactor: true,
};

export async function GET(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const doc = await adminDb.collection('admin_settings').doc('global').get();
    const data = doc.exists ? { ...DEFAULT_SETTINGS, ...doc.data() } : DEFAULT_SETTINGS;
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: true, data: DEFAULT_SETTINGS });
  }
}

export async function PUT(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const body = await request.json().catch(() => ({}));
    const payload = {
      orgName: String(body.orgName || DEFAULT_SETTINGS.orgName),
      supportEmail: String(body.supportEmail || DEFAULT_SETTINGS.supportEmail),
      timezone: String(body.timezone || DEFAULT_SETTINGS.timezone),
      emailNotifs: Boolean(body.emailNotifs ?? DEFAULT_SETTINGS.emailNotifs),
      pushNotifs: Boolean(body.pushNotifs ?? DEFAULT_SETTINGS.pushNotifs),
      weeklyDigest: Boolean(body.weeklyDigest ?? DEFAULT_SETTINGS.weeklyDigest),
      twoFactor: Boolean(body.twoFactor ?? DEFAULT_SETTINGS.twoFactor),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await adminDb.collection('admin_settings').doc('global').set(payload, { merge: true });
    return NextResponse.json({ success: true, data: payload });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to save admin settings' },
      { status: 500 }
    );
  }
}
