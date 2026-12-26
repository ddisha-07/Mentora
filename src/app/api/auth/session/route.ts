import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseToken } from '@/utils/firebase/tokenVerifier';
import { SESSION_COOKIE_NAME } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { idToken } = body;
    if (!idToken) {
      return NextResponse.json({ error: 'Missing ID token' }, { status: 400 });
    }

    let decodedUser: { uid: string; email: string; name: string; picture?: string };
    try {
      decodedUser = await verifyFirebaseToken(idToken);
    } catch (verifyError: any) {
      console.error('ID token verification failed:', verifyError);
      return NextResponse.json(
        {
          error: verifyError?.message || 'Invalid or expired ID token',
          code: verifyError?.code,
        },
        { status: 401 }
      );
    }

    const { uid } = decodedUser;
    const { adminDb, adminAuth } = await import('@/utils/firebase/admin');

    // Verify user account exists in Firestore (fail closed on DB failure)
    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json(
        {
          error: 'No account found for this user. Please create an account first.',
          notRegistered: true,
        },
        { status: 404 }
      );
    }

    // Mint genuine Firebase Session Cookie (5 days) rather than storing 1h idToken
    const expiresIn = 60 * 60 * 24 * 5 * 1000;
    const sessionCookieVal = await adminAuth.createSessionCookie(idToken, { expiresIn });

    const response = NextResponse.json({ status: 'success', uid }, { status: 200 });
    response.cookies.set(SESSION_COOKIE_NAME, sessionCookieVal, {
      maxAge: expiresIn / 1000,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      sameSite: 'lax',
    });

    return response;
  } catch (error: any) {
    console.error('Session creation error:', error);
    return NextResponse.json(
      {
        error: error?.message || 'Failed to create session',
        code: error?.code,
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value || '';
    if (!sessionCookie) {
      return NextResponse.json({ user: null, onboardingComplete: false }, { status: 401 });
    }

    const { adminAuth, adminDb } = await import('@/utils/firebase/admin');
    let uid: string;

    try {
      const decodedClaims = await adminAuth.verifySessionCookie(sessionCookie, true);
      uid = decodedClaims.uid;
    } catch {
      return NextResponse.json({ user: null, onboardingComplete: false }, { status: 401 });
    }

    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ user: null, onboardingComplete: false }, { status: 404 });
    }

    const raw = userDoc.data() || {};
    const safeUser = {
      userId: uid,
      email: raw.email || '',
      name: raw.fullName || raw.name || '',
      role: raw.role || 'learner',
      targetRole: raw.targetRole || null,
      experienceLevel: raw.experienceLevel || null,
      onboardingComplete: Boolean(raw.onboardingComplete),
    };

    return NextResponse.json({
      user: safeUser,
      onboardingComplete: Boolean(raw.onboardingComplete),
    });
  } catch (error) {
    console.error('Session retrieval error:', error);
    return NextResponse.json({ error: 'Internal server error retrieving session' }, { status: 500 });
  }
}
