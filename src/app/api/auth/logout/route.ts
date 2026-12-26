import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { getAuthenticatedUser } from '@/lib/serverSession';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (user?.uid) {
      const { adminAuth } = await import('@/utils/firebase/admin');
      await adminAuth.revokeRefreshTokens(user.uid).catch(() => null);
    }
  } catch {
    // Still clear client cookie even if revocation call fails
  }

  const response = NextResponse.json({ message: 'Logged out successfully' });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    maxAge: 0,
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
