import { formatAuthError } from '@/utils/firebase/errors';

export interface PasswordResetResult {
  sent: boolean;
  delivery: 'custom-email' | 'firebase-client';
}

/**
 * Dispatches a password reset email via the branded server endpoint when configured,
 * falling back seamlessly to Firebase Auth's built-in reset email otherwise.
 */
export async function requestPasswordReset(email: string): Promise<PasswordResetResult> {
  const normalized = email.trim();
  if (!normalized) {
    throw new Error('Please enter your email address.');
  }

  let delivery: 'custom-email' | 'firebase-client' = 'firebase-client';

  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalized }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Unable to send reset email.');
    }
    if (data?.delivery === 'custom-email') {
      return { sent: true, delivery: 'custom-email' };
    }
  } catch (err: any) {
    // Re-throw validation/explicit API errors; network glitches fall back to Firebase client SDK
    if (err?.message && err.message !== 'Failed to fetch') {
      throw err;
    }
  }

  try {
    const { sendPasswordResetEmail } = await import('firebase/auth');
    const { auth } = await import('@/utils/firebase/client');
    const continueUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;

    await sendPasswordResetEmail(
      auth,
      normalized,
      continueUrl ? { url: continueUrl, handleCodeInApp: false } : undefined
    );
    return { sent: true, delivery };
  } catch (err: any) {
    throw new Error(formatAuthError(err));
  }
}
