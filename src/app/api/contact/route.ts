import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const runtime = 'nodejs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'contact_form',
    limit: 5,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const subject = String(body.subject || 'General Inquiry').trim();
    const message = String(body.message || '').trim();

    if (!name || !email || !EMAIL_RE.test(email) || !message) {
      return NextResponse.json(
        { error: 'Please provide your name, a valid email address, and a message.' },
        { status: 400 }
      );
    }

    const ref = adminDb.collection('contact_messages').doc();
    await ref.set({
      name,
      email,
      subject,
      message,
      status: 'new',
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      id: ref.id,
      message: 'Your inquiry has been received.',
    });
  } catch (error: any) {
    console.error('POST /api/contact error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to submit contact form.' },
      { status: 500 }
    );
  }
}
