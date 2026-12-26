import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import {
  getOrSeedCollection,
  serializeDoc,
  verifyAdminRequest,
} from '@/lib/firestore/backendHelpers';

export interface AdminCrudOptions<T extends { id: string }> {
  collectionName: string;
  idPrefix: string;
  seedItems: T[];
  buildCreateRecord?: (body: Record<string, any>) => Record<string, any>;
}

export function createAdminCrudHandlers<T extends { id: string }>(
  options: AdminCrudOptions<T>
) {
  const { collectionName, idPrefix, seedItems, buildCreateRecord } = options;

  async function GET(request: NextRequest) {
    const adminCheck = await verifyAdminRequest(request);
    if (!adminCheck.ok) return adminCheck.response;

    try {
      const data = await getOrSeedCollection<T>(collectionName, seedItems);
      return NextResponse.json({ success: true, data });
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: error?.message || `Failed to load ${collectionName}` },
        { status: 500 }
      );
    }
  }

  async function POST(request: NextRequest) {
    const adminCheck = await verifyAdminRequest(request);
    if (!adminCheck.ok) return adminCheck.response;

    try {
      const body = await request.json().catch(() => ({}));
      const id = String(body.id || `${idPrefix}_${Date.now()}`);
      const baseRecord = buildCreateRecord ? buildCreateRecord(body) : { ...body };
      const record = {
        ...baseRecord,
        id,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await adminDb.collection(collectionName).doc(id).set(record, { merge: true });

      return NextResponse.json(
        {
          success: true,
          data: {
            ...baseRecord,
            id,
            createdAt: new Date().toISOString().slice(0, 10),
            updatedAt: new Date().toISOString().slice(0, 10),
          },
        },
        { status: 201 }
      );
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: error?.message || `Failed to create in ${collectionName}` },
        { status: 500 }
      );
    }
  }

  async function PUT(request: NextRequest) {
    const adminCheck = await verifyAdminRequest(request);
    if (!adminCheck.ok) return adminCheck.response;

    try {
      const body = await request.json().catch(() => ({}));
      const { id, ...patch } = body;
      if (!id) {
        return NextResponse.json({ success: false, error: 'Document id is required' }, { status: 400 });
      }

      const ref = adminDb.collection(collectionName).doc(String(id));
      await ref.set(
        {
          ...patch,
          id: String(id),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const updatedSnap = await ref.get();
      const updated = updatedSnap.exists
        ? serializeDoc(updatedSnap.id, updatedSnap.data() || {})
        : { id: String(id), ...patch };

      return NextResponse.json({ success: true, data: updated });
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: error?.message || `Failed to update in ${collectionName}` },
        { status: 500 }
      );
    }
  }

  async function DELETE(request: NextRequest) {
    const adminCheck = await verifyAdminRequest(request);
    if (!adminCheck.ok) return adminCheck.response;

    try {
      const { searchParams } = new URL(request.url);
      let id = searchParams.get('id');
      if (!id) {
        const body = await request.json().catch(() => ({}));
        id = body?.id ? String(body.id) : null;
      }

      if (!id) {
        return NextResponse.json({ success: false, error: 'Document id is required' }, { status: 400 });
      }

      await adminDb.collection(collectionName).doc(id).delete();
      return NextResponse.json({ success: true, id });
    } catch (error: any) {
      return NextResponse.json(
        { success: false, error: error?.message || `Failed to delete in ${collectionName}` },
        { status: 500 }
      );
    }
  }

  return { GET, POST, PUT, DELETE };
}
