import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/utils/firebase/admin';
import { buildPasswordResetEmail } from '@/lib/email/passwordResetTemplate';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveAppOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'forgot_password',
    limit: 5,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || '').trim().toLowerCase();

    if (!email || !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    if (!resendApiKey) {
      // Custom SMTP/Resend sender not configured yet; fall back cleanly to Firebase client reset email.
      return NextResponse.json({
        ok: true,
        delivery: 'firebase-client',
      });
    }

    const origin = resolveAppOrigin(request);

    try {
      const userRecord = await adminAuth.getUserByEmail(email).catch(() => null);
      if (!userRecord) {
        // Return neutral 200 to avoid email enumeration.
        return NextResponse.json({ ok: true, delivery: 'custom-email' });
      }

      const firebaseLink = await adminAuth.generatePasswordResetLink(email, {
        url: `${origin}/login`,
        handleCodeInApp: false,
      });

      const parsed = new URL(firebaseLink);
      const oobCode = parsed.searchParams.get('oobCode');
      const customResetUrl = oobCode
        ? `${origin}/reset-password?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`
        : firebaseLink;

      const { subject, html, text } = buildPasswordResetEmail({
        email,
        resetUrl: customResetUrl,
        recipientName: userRecord.displayName || undefined,
      });

      const fromAddress =
        process.env.EMAIL_FROM?.trim() || 'Mentora Security <onboarding@resend.dev>';

      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [email],
          subject,
          html,
          text,
        }),
      });

      if (!emailRes.ok) {
        const errText = await emailRes.text().catch(() => '');
        console.error('Resend API dispatch failed:', emailRes.status, errText);
        // Fall back to Firebase client dispatch if provider rejects sender/domain
        return NextResponse.json({ ok: true, delivery: 'firebase-client' });
      }

      return NextResponse.json({ ok: true, delivery: 'custom-email' });
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        return NextResponse.json({ ok: true, delivery: 'custom-email' });
      }
      console.warn('Password reset generation warning:', err?.message || err);
      return NextResponse.json({ ok: true, delivery: 'firebase-client' });
    }
  } catch (error) {
    console.error('Forgot password endpoint error:', error);
    return NextResponse.json(
      { error: 'Unable to process password reset request right now.' },
      { status: 500 }
    );
  }
}
