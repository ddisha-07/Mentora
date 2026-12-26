import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';

export interface AuthGuardSuccess {
  ok: true;
  uid: string;
  email?: string;
}

export interface AuthGuardFailure {
  ok: false;
  response: NextResponse;
}

export async function requireUser(
  request: NextRequest
): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const sessionUser = await getAuthenticatedUser(request);
  if (!sessionUser?.uid) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }
  return {
    ok: true,
    uid: sessionUser.uid,
    email: sessionUser.email,
  };
}

/**
 * Checks admin authorization for /api/admin/* mutations.
 * Strictly enforced in production or when ENFORCE_ADMIN_ROLE=true.
 */
export async function verifyAdminRequest(
  request: NextRequest
): Promise<{ ok: true; uid?: string } | AuthGuardFailure> {
  const strict =
    process.env.NODE_ENV === 'production' ||
    process.env.ENFORCE_ADMIN_ROLE === 'true';

  const sessionUser = await getAuthenticatedUser(request);
  if (!sessionUser?.uid) {
    if (strict) {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'Admin authentication required.' },
          { status: 401 }
        ),
      };
    }
    return { ok: true };
  }

  try {
    const userDoc = await adminDb.collection('users').doc(sessionUser.uid).get();
    const role = userDoc.exists ? String(userDoc.data()?.role || 'learner') : 'learner';
    if (strict && role !== 'admin') {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'Forbidden: admin role required.' },
          { status: 403 }
        ),
      };
    }
  } catch (err) {
    if (strict) {
      console.warn('Admin verification DB error:', err);
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'Unable to verify admin privileges.' },
          { status: 500 }
        ),
      };
    }
  }

  return { ok: true, uid: sessionUser.uid };
}

export function serializeDoc(docId: string, data: Record<string, any>) {
  const out: Record<string, any> = { id: docId, ...data };
  for (const key of Object.keys(out)) {
    const val = out[key];
    if (val && typeof val.toDate === 'function') {
      out[key] = val.toDate().toISOString();
    } else if (val && typeof val._seconds === 'number') {
      out[key] = new Date(val._seconds * 1000).toISOString();
    }
  }
  return out;
}

/**
 * Reads all docs in a Firestore collection, seeding initial records once if completely empty.
 */
export async function getOrSeedCollection<T extends { id: string }>(
  collectionName: string,
  seedItems: T[]
): Promise<T[]> {
  try {
    const snap = await adminDb.collection(collectionName).get();
    if (!snap.empty) {
      return snap.docs.map((d: any) => serializeDoc(d.id, d.data()) as T);
    }

    if (seedItems.length === 0) return [];

    const batch = adminDb.batch();
    for (const item of seedItems) {
      const ref = adminDb.collection(collectionName).doc(String(item.id));
      batch.set(ref, {
        ...item,
        seededAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    return [...seedItems];
  } catch (err) {
    console.warn(`Firestore getOrSeedCollection(${collectionName}) warning:`, err);
    return [...seedItems];
  }
}
