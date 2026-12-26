import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb, FieldValue } from '@/utils/firebase/admin';
import { serializeDoc, verifyAdminRequest } from '@/lib/firestore/backendHelpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const AVATAR_PALETTE = [
  '#ff7a1a',
  '#5c8bff',
  '#34d399',
  '#c084fc',
  '#f87171',
  '#ffb74d',
  '#38bdf8',
];

function mapFirestoreUser(docId: string, raw: Record<string, any>, enrollCounts: Map<string, number>) {
  const s = serializeDoc(docId, raw);
  const email = String(s.email || '');
  const displayRole = String(s.role || 'learner');
  const normalizedRole =
    displayRole.charAt(0).toUpperCase() + displayRole.slice(1).toLowerCase();

  return {
    id: docId,
    name: String(s.fullName || s.name || email.split('@')[0] || 'Mentora User'),
    email,
    role: normalizedRole,
    status: String(s.status || 'Active'),
    plan: s.plan || (s.isPro ? 'Pro' : 'Free'),
    joinedAt: String(s.joinedAt || s.createdAt || new Date().toISOString()).slice(0, 10),
    points: Number(s.totalPoints ?? s.points ?? 0),
    coursesEnrolled: enrollCounts.get(docId) ?? Number(s.coursesEnrolled || 0),
    avatarColor:
      s.avatarColor ||
      AVATAR_PALETTE[docId.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_PALETTE.length],
  };
}

export async function GET(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const [usersSnap, enrollmentsSnap] = await Promise.all([
      adminDb.collection('users').limit(200).get(),
      adminDb.collection('user_courses').limit(500).get().catch(() => null),
    ]);

    const enrollCounts = new Map<string, number>();
    if (enrollmentsSnap) {
      for (const d of enrollmentsSnap.docs) {
        const uid = String(d.data()?.userId || '');
        if (uid) enrollCounts.set(uid, (enrollCounts.get(uid) || 0) + 1);
      }
    }

    const users = usersSnap.docs
      .map((d: any) => mapFirestoreUser(d.id, d.data() || {}, enrollCounts))
      .sort((a: any, b: any) => b.joinedAt.localeCompare(a.joinedAt));

    return NextResponse.json({ success: true, data: users });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load users' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || `usr_${Date.now()}`);
    const roleRaw = String(body.role || 'learner').toLowerCase();
    const record = {
      name: String(body.name || 'New User').trim(),
      fullName: String(body.name || 'New User').trim(),
      email: String(body.email || '').trim().toLowerCase(),
      role: roleRaw,
      status: String(body.status || 'Active'),
      plan: String(body.plan || 'Free'),
      isPro: String(body.plan || '').toLowerCase() === 'pro',
      totalPoints: Number(body.points || 0),
      points: Number(body.points || 0),
      coursesEnrolled: Number(body.coursesEnrolled || 0),
      joinedAt: new Date().toISOString().slice(0, 10),
      avatarColor:
        body.avatarColor || AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await adminDb.collection('users').doc(id).set(record, { merge: true });

    return NextResponse.json(
      {
        success: true,
        data: mapFirestoreUser(id, record, new Map()),
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create user' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const body = await request.json().catch(() => ({}));
    const { id, ...patch } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'User id is required' }, { status: 400 });
    }

    const updateData: Record<string, any> = {
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (patch.name !== undefined) {
      updateData.name = patch.name;
      updateData.fullName = patch.name;
    }
    if (patch.email !== undefined) updateData.email = String(patch.email).toLowerCase();
    if (patch.role !== undefined) updateData.role = String(patch.role).toLowerCase();
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.plan !== undefined) {
      updateData.plan = patch.plan;
      updateData.isPro = String(patch.plan).toLowerCase() === 'pro';
    }
    if (patch.points !== undefined) {
      updateData.totalPoints = Math.max(0, Number(patch.points) || 0);
      updateData.points = updateData.totalPoints;
    }

    const ref = adminDb.collection('users').doc(String(id));
    await ref.set(updateData, { merge: true });
    const snap = await ref.get();

    return NextResponse.json({
      success: true,
      data: mapFirestoreUser(String(id), snap.data() || {}, new Map()),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update user' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'User id is required' }, { status: 400 });
    }

    await Promise.all([
      adminDb.collection('users').doc(id).delete(),
      adminAuth.deleteUser(id).catch(() => null),
    ]);

    return NextResponse.json({ success: true, id });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete user' },
      { status: 500 }
    );
  }
}
