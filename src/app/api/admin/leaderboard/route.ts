import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { serializeDoc, verifyAdminRequest } from '@/lib/firestore/backendHelpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PALETTE = ['#ff7a1a', '#5c8bff', '#34d399', '#c084fc', '#ffb74d'];

async function getSortedBoard() {
  const snap = await adminDb.collection('users').limit(200).get();
  const entries = snap.docs.map((d: any, idx: number) => {
    const data = serializeDoc(d.id, d.data() || {});
    return {
      id: d.id,
      name: String(data.fullName || data.name || data.email?.split('@')[0] || 'Learner'),
      points: Number(data.totalPoints ?? data.points ?? 0),
      avatarColor: data.avatarColor || PALETTE[idx % PALETTE.length],
    };
  });

  entries.sort((a: any, b: any) => b.points - a.points);
  return entries;
}

export async function GET(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const data = await getSortedBoard();
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load leaderboard' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    const action = String(body.action || 'set');
    const amount = Math.max(0, Number(body.amount || 0));

    if (!id) {
      return NextResponse.json({ success: false, error: 'User id is required' }, { status: 400 });
    }

    const userRef = adminDb.collection('users').doc(id);
    await adminDb.runTransaction(async (tx: any) => {
      const snap = await tx.get(userRef);
      const current = Number(snap.data()?.totalPoints ?? snap.data()?.points ?? 0);
      let next = current;
      if (action === 'add') next = current + amount;
      else if (action === 'remove') next = Math.max(0, current - amount);
      else next = amount;

      tx.set(
        userRef,
        {
          totalPoints: next,
          points: next,
          lastEarnedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const xpRef = adminDb.collection('xps').doc();
      tx.set(xpRef, {
        userId: id,
        amount: next - current,
        source: 'admin_adjustment',
        reason: `Admin ${action} points`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    const data = await getSortedBoard();
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update points' },
      { status: 500 }
    );
  }
}
