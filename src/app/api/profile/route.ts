import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, FieldValue } from '@/utils/firebase/admin';
import { requireUser, serializeDoc } from '@/lib/firestore/backendHelpers';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { SESSION_COOKIE_NAME } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({
        authenticated: false,
        profile: null,
      });
    }

    const userRef = adminDb.collection('users').doc(sessionUser.uid);
    const snap = await userRef.get();
    const rawData = snap.exists ? serializeDoc(snap.id, snap.data() || {}) : {};

    const email = String(rawData.email || sessionUser.email || '');
    const fallbackName = email ? email.split('@')[0] : 'Learner';
    const fullName = String(rawData.fullName || rawData.name || fallbackName);
    const handle = String(
      rawData.handle ||
        rawData.username ||
        fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, '_')
    );

    const profile = {
      userId: sessionUser.uid,
      email,
      fullName,
      handle,
      role: String(rawData.role || 'learner'),
      targetRole: String(rawData.targetRole || ''),
      bio: String(rawData.bio || ''),
      phone: String(rawData.phone || ''),
      location: String(rawData.location || ''),
      githubUrl: String(rawData.githubUrl || ''),
      linkedinUrl: String(rawData.linkedinUrl || ''),
      experienceLevel: String(rawData.experienceLevel || 'Beginner'),
      weeklyHours: Number(rawData.weeklyHours || 10),
      totalPoints: Number(rawData.totalPoints || 0),
      activitiesCount: Number(rawData.activitiesCount || 0),
      mentorshipCredits:
        typeof rawData.mentorshipCredits === 'number' ? rawData.mentorshipCredits : 2,
      isPro: Boolean(rawData.isPro),
      savedCourseIds: Array.isArray(rawData.savedCourseIds) ? rawData.savedCourseIds : [],
      preferences: {
        emailNotifs: rawData.preferences?.emailNotifs ?? true,
        streakReminders: rawData.preferences?.streakReminders ?? true,
        communityAlerts: rawData.preferences?.communityAlerts ?? false,
        marketingEmails: rawData.preferences?.marketingEmails ?? false,
        kaiTone: String(rawData.preferences?.kaiTone || 'Balanced & Pragmatic (Architect)'),
        preferredLanguage: String(rawData.preferences?.preferredLanguage || 'English'),
        roadmapIntensity: String(rawData.preferences?.roadmapIntensity || 'Steady (4–6 hrs/wk)'),
      },
    };

    return NextResponse.json({
      authenticated: true,
      profile,
    });
  } catch (error: any) {
    console.error('GET /api/profile error:', error);
    return NextResponse.json(
      { authenticated: false, error: error?.message || 'Failed to load profile' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const allowedPatch: Record<string, any> = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (typeof body.fullName === 'string') {
      const trimmed = body.fullName.trim();
      allowedPatch.fullName = trimmed;
      allowedPatch.name = trimmed;
    }
    if (typeof body.handle === 'string') allowedPatch.handle = body.handle.trim();
    if (typeof body.targetRole === 'string') allowedPatch.targetRole = body.targetRole.trim();
    if (typeof body.bio === 'string') allowedPatch.bio = body.bio.trim();
    if (typeof body.phone === 'string') allowedPatch.phone = body.phone.trim();
    if (typeof body.location === 'string') allowedPatch.location = body.location.trim();
    if (typeof body.githubUrl === 'string') allowedPatch.githubUrl = body.githubUrl.trim();
    if (typeof body.linkedinUrl === 'string') allowedPatch.linkedinUrl = body.linkedinUrl.trim();
    if (typeof body.experienceLevel === 'string') {
      allowedPatch.experienceLevel = body.experienceLevel.trim();
    }
    if (typeof body.weeklyHours === 'number' && !Number.isNaN(body.weeklyHours)) {
      allowedPatch.weeklyHours = Math.max(1, Math.min(80, body.weeklyHours));
    }
    if (Array.isArray(body.savedCourseIds)) {
      allowedPatch.savedCourseIds = body.savedCourseIds.map((id: any) => String(id)).slice(0, 100);
    }
    if (typeof body.isPro === 'boolean') {
      allowedPatch.isPro = body.isPro;
      allowedPatch.plan = body.isPro ? 'Pro' : 'Free';
    }
    if (body.preferences && typeof body.preferences === 'object') {
      allowedPatch.preferences = {
        emailNotifs: Boolean(body.preferences.emailNotifs),
        streakReminders: Boolean(body.preferences.streakReminders),
        communityAlerts: Boolean(body.preferences.communityAlerts),
        marketingEmails: Boolean(body.preferences.marketingEmails),
        kaiTone: String(body.preferences.kaiTone || 'Balanced & Pragmatic (Architect)'),
        preferredLanguage: String(body.preferences.preferredLanguage || 'English'),
        roadmapIntensity: String(body.preferences.roadmapIntensity || 'Steady (4–6 hrs/wk)'),
      };
    }

    await adminDb.collection('users').doc(auth.uid).set(allowedPatch, { merge: true });

    if (typeof allowedPatch.fullName === 'string' && allowedPatch.fullName) {
      await adminAuth
        .updateUser(auth.uid, { displayName: allowedPatch.fullName })
        .catch(() => null);
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('PATCH /api/profile error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update profile' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const uid = auth.uid;
    const collectionsToScrub = [
      'user_courses',
      'user_skills',
      'lesson_progress',
      'quiz_attempts',
      'skill_gap_reports',
      'mentorship_sessions',
      'xps',
    ];

    await Promise.all(
      collectionsToScrub.map(async (col) => {
        const snap = await adminDb.collection(col).where('userId', '==', uid).get().catch(() => null);
        if (!snap || snap.empty) return;
        const batch = adminDb.batch();
        snap.docs.forEach((doc: any) => batch.delete(doc.ref));
        await batch.commit();
      })
    );

    await Promise.all([
      adminDb.collection('users').doc(uid).delete().catch(() => null),
      adminDb.collection('kai_conversations').doc(uid).delete().catch(() => null),
      adminDb.collection('user_streaks').doc(uid).delete().catch(() => null),
    ]);

    await adminAuth.deleteUser(uid).catch(() => null);

    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (error: any) {
    console.error('DELETE /api/profile error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete account' },
      { status: 500 }
    );
  }
}
