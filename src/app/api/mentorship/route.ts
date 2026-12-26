import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { getOrSeedCollection, requireUser, serializeDoc } from '@/lib/firestore/backendHelpers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export interface MentorRecord {
  id: string;
  name: string;
  role: string;
  company: string;
  avatar: string;
  rating: number;
  sessionsCount: number;
  specialties: string[];
  bio: string;
  creditsRequired: number;
  availableNext: string;
}

const DEFAULT_MENTORS: MentorRecord[] = [
  {
    id: 'm1',
    name: 'Marcus Vance',
    role: 'Principal Architect',
    company: 'Stripe (Ex-AWS)',
    avatar: 'MV',
    rating: 4.98,
    sessionsCount: 84,
    specialties: ['Distributed Systems', 'Kafka', 'High-Throughput APIs', 'Architecture Review'],
    bio: '14+ years architecting global payment rails. Passionate about helping senior engineers break through the Staff+ threshold.',
    creditsRequired: 1,
    availableNext: 'Tomorrow, 4:30 PM',
  },
  {
    id: 'm2',
    name: 'Sarah Lin',
    role: 'Staff Backend Engineer',
    company: 'Netflix',
    avatar: 'SL',
    rating: 4.95,
    sessionsCount: 62,
    specialties: ['System Design', 'Microservices', 'Database Sharding', 'Career Strategy'],
    bio: 'Leading high-concurrency streaming services. Specializes in guiding engineers from Senior to Staff/Principal roles.',
    creditsRequired: 1,
    availableNext: 'Friday, 2:00 PM',
  },
  {
    id: 'm3',
    name: 'Elena Rostova',
    role: 'Head of Infrastructure',
    company: 'Datadog',
    avatar: 'ER',
    rating: 4.99,
    sessionsCount: 110,
    specialties: ['Kubernetes', 'Cloud Infrastructure', 'Observability', 'Team Leadership'],
    bio: 'Built and scaled clusters managing millions of nodes. Pragmatic advice on production resilience and operations.',
    creditsRequired: 1,
    availableNext: 'Next Monday, 11:00 AM',
  },
  {
    id: 'm4',
    name: 'Kenji Sato',
    role: 'Lead Security Engineer',
    company: 'Square',
    avatar: 'KS',
    rating: 4.92,
    sessionsCount: 45,
    specialties: ['Zero Trust Security', 'AppSec', 'Auth & Cryptography', 'Compliance'],
    bio: 'Protecting payments and sensitive telemetry at scale. Helping developers incorporate security by design.',
    creditsRequired: 1,
    availableNext: 'Tomorrow, 6:00 PM',
  },
];

export async function GET(request: NextRequest) {
  try {
    const [mentors, sessionUser] = await Promise.all([
      getOrSeedCollection<MentorRecord>('mentors', DEFAULT_MENTORS),
      getAuthenticatedUser(request),
    ]);

    if (!sessionUser?.uid) {
      return NextResponse.json({
        authenticated: false,
        mentors,
        credits: 2,
        sessions: [],
        learnerName: 'Learner',
      });
    }

    const [userDoc, sessionsSnap] = await Promise.all([
      adminDb.collection('users').doc(sessionUser.uid).get().catch(() => null),
      adminDb
        .collection('mentorship_sessions')
        .where('userId', '==', sessionUser.uid)
        .get()
        .catch(() => null),
    ]);

    const userData = userDoc?.exists ? userDoc.data() : null;
    const credits =
      typeof userData?.mentorshipCredits === 'number' ? userData.mentorshipCredits : 2;
    const learnerName = String(
      userData?.fullName || userData?.name || sessionUser.email?.split('@')[0] || 'Learner'
    );

    const sessions = (sessionsSnap?.docs || [])
      .map((d: any) => serializeDoc(d.id, d.data()))
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

    return NextResponse.json({
      authenticated: true,
      mentors,
      credits,
      sessions,
      learnerName,
    });
  } catch (error: any) {
    console.error('GET /api/mentorship error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to load mentorship data' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const mentorId = String(body.mentorId || '').trim();
    const slot = String(body.slot || '').trim();
    const topic = String(body.topic || '').trim();

    if (!mentorId || !slot || !topic) {
      return NextResponse.json(
        { error: 'mentorId, slot, and topic are required.' },
        { status: 400 }
      );
    }

    const mentorDoc = await adminDb.collection('mentors').doc(mentorId).get();
    const mentor = mentorDoc.exists
      ? (mentorDoc.data() as MentorRecord)
      : DEFAULT_MENTORS.find((m) => m.id === mentorId);

    if (!mentor) {
      return NextResponse.json({ error: 'Selected mentor was not found.' }, { status: 404 });
    }

    const cost = Math.max(1, Number(mentor.creditsRequired || 1));
    const userRef = adminDb.collection('users').doc(auth.uid);
    const sessionRef = adminDb.collection('mentorship_sessions').doc();

    const result = await adminDb.runTransaction(async (tx: any) => {
      const userSnap = await tx.get(userRef);
      const currentCredits =
        typeof userSnap.data()?.mentorshipCredits === 'number'
          ? userSnap.data().mentorshipCredits
          : 2;

      if (currentCredits < cost) {
        return { insufficient: true, credits: currentCredits };
      }

      const nextCredits = currentCredits - cost;
      tx.set(
        userRef,
        { mentorshipCredits: nextCredits, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );

      const sessionData = {
        userId: auth.uid,
        mentorId,
        mentorName: mentor.name,
        mentorRole: `${mentor.role} @ ${mentor.company}`,
        mentorAvatar: mentor.avatar,
        slot,
        topic,
        status: 'upcoming',
        notes: 'Agenda confirmed. Pre-session telemetry and CareerLens gaps attached automatically.',
        actionItems: [
          `Prepare topic notes: ${topic.slice(0, 80)}`,
          'Share architecture diagram or repository snippet prior to call',
        ],
        creditsSpent: cost,
        dateLabel: slot,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      tx.set(sessionRef, sessionData);

      return {
        insufficient: false,
        credits: nextCredits,
        session: {
          id: sessionRef.id,
          ...sessionData,
          createdAt: new Date().toISOString(),
        },
      };
    });

    if (result.insufficient) {
      return NextResponse.json(
        { error: 'Insufficient mentorship credits remaining.', credits: result.credits },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      credits: result.credits,
      session: result.session,
    });
  } catch (error: any) {
    console.error('POST /api/mentorship error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to book mentorship session' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const sessionId = String(body.sessionId || '').trim();
    const action = String(body.action || 'updateAgenda');

    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId is required.' }, { status: 400 });
    }

    const sessionRef = adminDb.collection('mentorship_sessions').doc(sessionId);
    const snap = await sessionRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }

    const data = snap.data() as any;
    if (data.userId !== auth.uid) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    if (action === 'cancel' && data.status === 'upcoming') {
      const refund = Math.max(1, Number(data.creditsSpent || 1));
      const userRef = adminDb.collection('users').doc(auth.uid);
      await adminDb.runTransaction(async (tx: any) => {
        const userSnap = await tx.get(userRef);
        const curCredits =
          typeof userSnap.data()?.mentorshipCredits === 'number'
            ? userSnap.data().mentorshipCredits
            : 0;
        tx.set(userRef, { mentorshipCredits: curCredits + refund }, { merge: true });
        tx.update(sessionRef, { status: 'cancelled', updatedAt: FieldValue.serverTimestamp() });
      });
      return NextResponse.json({ success: true, status: 'cancelled' });
    }

    if (action === 'complete') {
      await sessionRef.update({
        status: 'completed',
        notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : data.notes,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({ success: true, status: 'completed' });
    }

    const nextTopic = typeof body.topic === 'string' ? body.topic.trim() : '';
    if (!nextTopic) {
      return NextResponse.json({ error: 'Updated topic is required.' }, { status: 400 });
    }
    await sessionRef.update({
      topic: nextTopic,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true, topic: nextTopic });
  } catch (error: any) {
    console.error('PATCH /api/mentorship error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to update session' },
      { status: 500 }
    );
  }
}
