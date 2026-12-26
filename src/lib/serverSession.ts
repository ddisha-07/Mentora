import type { NextRequest } from 'next/server';
import { verifyFirebaseToken } from '@/utils/firebase/tokenVerifier';

export interface ResolvedSessionUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthSessionOptions {
  checkRevoked?: boolean;
}

/**
 * Resolves the signed-in Firebase user from the `mentora_session` cookie
 * or an `Authorization: Bearer <idToken>` header using cryptographic verification.
 * Returns null when unauthenticated or invalid.
 */
export async function getAuthenticatedUser(
  request: NextRequest,
  options: AuthSessionOptions = {}
): Promise<ResolvedSessionUser | null> {
  const { checkRevoked = false } = options;
  const sessionCookie = request.cookies.get('mentora_session')?.value || '';

  if (sessionCookie) {
    try {
      const { adminAuth } = await import('@/utils/firebase/admin');
      const decoded = await adminAuth.verifySessionCookie(sessionCookie, checkRevoked);
      if (decoded?.uid) {
        return {
          uid: decoded.uid,
          email: decoded.email,
          name: decoded.name,
        };
      }
    } catch {
      // Do not fall back to unverified decoding; session cookies must pass cryptographic checks.
    }

    try {
      const verified = await Promise.race([
        verifyFirebaseToken(sessionCookie),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (verified) {
        return {
          uid: verified.uid,
          email: verified.email,
          name: verified.name,
        };
      }
    } catch {
      // Invalid or expired token
    }
  }

  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken) {
      try {
        const verified = await verifyFirebaseToken(bearerToken);
        return {
          uid: verified.uid,
          email: verified.email,
          name: verified.name,
        };
      } catch {
        return null;
      }
    }
  }

  return null;
}
