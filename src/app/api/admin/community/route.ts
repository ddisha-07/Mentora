import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { createAdminCrudHandlers } from '@/lib/firestore/adminCrudFactory';
import { verifyAdminRequest } from '@/lib/firestore/backendHelpers';
import { mockCommunities } from '@/lib/admin/data/mockCommunity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, PUT, DELETE } = createAdminCrudHandlers<any>({
  collectionName: 'communities',
  idPrefix: 'com',
  seedItems: mockCommunities,
  buildCreateRecord: (body) => ({
    visibility: 'Public',
    members: [],
    ...body,
  }),
});

export async function PATCH(request: NextRequest) {
  const adminCheck = await verifyAdminRequest(request);
  if (!adminCheck.ok) return adminCheck.response;

  try {
    const body = await request.json().catch(() => ({}));
    const { communityId, action, member, memberId } = body;
    if (!communityId) {
      return NextResponse.json({ success: false, error: 'communityId is required' }, { status: 400 });
    }

    const ref = adminDb.collection('communities').doc(String(communityId));
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ success: false, error: 'Community not found' }, { status: 404 });
    }

    const existingMembers: any[] = Array.isArray(snap.data()?.members)
      ? snap.data()!.members
      : [];

    if (action === 'addMember') {
      const newMember = { id: `mem_${Date.now()}`, role: 'Member', ...member };
      await ref.update({
        members: [...existingMembers, newMember],
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, data: newMember });
    }

    if (action === 'removeMember') {
      const filtered = existingMembers.filter((m: any) => m.id !== memberId);
      await ref.update({
        members: filtered,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, memberId });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Patch failed' }, { status: 500 });
  }
}
