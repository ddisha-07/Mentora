import type { NextRequest } from 'next/server';
import { verifyFirebaseToken } from '@/utils/firebase/tokenVerifier';

export interface ResolvedSessionUser {
  uid: string;
  email?: string;
  name?: string;
}

/**
 * Resolves the signed-in Firebase user from the `mentora_session` cookie.
 * Returns null when unauthenticated or invalid rather than throwing.
 */
export async function getAuthenticatedUser(
  request: NextRequest
): Promise<ResolvedSessionUser | null> {
  const sessionCookie = request.cookies.get('mentora_session')?.value || '';
  if (!sessionCookie) return null;

  try {
    const { adminAuth } = await import('@/utils/firebase/admin');
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
    if (decoded?.uid) {
      return {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
      };
    }
  } catch {
    // Fall through to verifyFirebaseToken when session cookie is a raw ID token
  }

  try {
    const verified = await Promise.race([
      verifyFirebaseToken(sessionCookie),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (!verified) return null;
    return {
      uid: verified.uid,
      email: verified.email,
      name: verified.name,
    };
  } catch {
    return null;
  }
}
