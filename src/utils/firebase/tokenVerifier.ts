import { jwtVerify, createRemoteJWKSet } from 'jose';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

export interface VerifiedToken {
  uid: string;
  email: string;
  name: string;
  picture?: string;
  signInProvider?: string;
}

/**
 * Cryptographically verifies a Firebase ID token against Google's public JWKS
 * certificates. Fails closed if signature verification, issuer, audience, or expiration fails.
 */
export async function verifyFirebaseToken(token: string): Promise<VerifiedToken> {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing Firebase ID token');
  }

  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    'mentora-932c5';

  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    clockTolerance: 60,
  });

  const uid = (payload.user_id as string) || (payload.sub as string);
  if (!uid) {
    throw new Error('Missing user_id/sub in token payload');
  }

  const email = (payload.email as string) || '';
  const name = (payload.name as string) || email.split('@')[0] || 'Learner';
  const picture = payload.picture as string | undefined;
  const firebaseClaim = payload.firebase as { sign_in_provider?: string } | undefined;

  return {
    uid,
    email,
    name,
    picture,
    signInProvider: firebaseClaim?.sign_in_provider,
  };
}
