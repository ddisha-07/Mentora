import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseToken } from '@/utils/firebase/tokenVerifier';
import { SESSION_COOKIE_NAME } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { idToken, fullName, targetRole, experienceLevel } = body;

    if (!idToken) {
      return NextResponse.json({ error: 'Missing ID token' }, { status: 400 });
    }

    // Cryptographically verify token (no unverified decode fallback)
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseToken(idToken);
    } catch (verifyErr: any) {
      return NextResponse.json(
        { error: verifyErr?.message || 'Invalid or expired ID token' },
        { status: 401 }
      );
    }

    const { uid, email, name: tokenName, signInProvider } = decodedToken;
    const isVerifiedGoogle = signInProvider === 'google.com';
    const resolvedName = fullName?.trim() || tokenName || email?.split('@')[0] || 'Learner';

    // Always assign default lowest-privilege role on public signup
    let currentUserData: any = {
      userId: uid,
      email: email || '',
      name: resolvedName,
      fullName: resolvedName,
      role: 'learner',
      status: 'active',
      targetRole: targetRole || null,
      experienceLevel: experienceLevel || null,
      createdAt: new Date(),
      updatedAt: new Date(),
      onboardingComplete: false,
    };

    const { adminDb, adminAuth } = await import('@/utils/firebase/admin');
    const userRef = adminDb.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (userDoc.exists) {
      if (isVerifiedGoogle) {
        await userRef.update({
          targetRole: targetRole || userDoc.data()?.targetRole || null,
          experienceLevel: experienceLevel || userDoc.data()?.experienceLevel || null,
          updatedAt: new Date(),
        });
        currentUserData = (await userRef.get()).data();
      } else {
        return NextResponse.json({ error: 'User already exists' }, { status: 409 });
      }
    } else {
      await userRef.set(currentUserData);
    }

    const expiresIn = 60 * 60 * 24 * 5 * 1000;
    const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });

    const response = NextResponse.json(
      {
        message: 'User registered successfully',
        user: currentUserData,
      },
      { status: 201 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: expiresIn / 1000,
    });

    return response;
  } catch (error: any) {
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: error?.message || 'Internal server error during registration' },
      { status: 500 }
    );
  }
}
