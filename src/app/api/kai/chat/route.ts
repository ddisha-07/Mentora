import { NextRequest, NextResponse } from 'next/server';
import { answerCoachQuery } from '@/lib/ai/careerlensPrompts';
import type { CareerLensReport } from '@/lib/careerlens';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({ authenticated: false, messages: [] });
    }

    const doc = await adminDb
      .collection('kai_conversations')
      .doc(sessionUser.uid)
      .get()
      .catch(() => null);
    const messages = doc?.exists && Array.isArray(doc.data()?.messages)
      ? doc.data()!.messages
      : [];

    return NextResponse.json({ authenticated: true, messages });
  } catch (error: any) {
    console.error('GET /api/kai/chat error:', error);
    return NextResponse.json({ authenticated: false, messages: [] });
  }
}

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'kai-chat',
    limit: 25,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const question = String(body.message || '').trim();
    const mode =
      body.mode === 'interviewer' ||
      body.mode === 'drill' ||
      body.mode === 'debug'
        ? body.mode
        : 'architect';
    const history = Array.isArray(body.history) ? body.history : [];
    const persistHistory = body.persist !== false;

    if (!question) {
      return NextResponse.json({ error: 'Message is required.' }, { status: 400 });
    }

    const sessionUser = await getAuthenticatedUser(request);
    let report: CareerLensReport | null = sessionUser?.uid ? null : body.reportOverride || null;

    if (sessionUser?.uid) {
      try {
        const snap = await adminDb
          .collection('skill_gap_reports')
          .where('userId', '==', sessionUser.uid)
          .get();
        if (!snap.empty) {
          const sorted = snap.docs
            .map((d: any) => d.data() as CareerLensReport)
            .sort(
              (a, b) =>
                new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
            );
          report = sorted[0];
        } else if (body.reportOverride) {
          report = body.reportOverride;
        }
      } catch (dbErr) {
        console.warn('Kai coach Firestore report lookup warning:', dbErr);
      }
    }

    const result = await answerCoachQuery({
      question,
      mode,
      report,
      history,
    });

    if (sessionUser?.uid && persistHistory) {
      try {
        const convRef = adminDb.collection('kai_conversations').doc(sessionUser.uid);
        const snap = await convRef.get().catch(() => null);
        const existing =
          snap?.exists && Array.isArray(snap.data()?.messages) ? snap.data()!.messages : [];
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const updated = [
          ...existing,
          { id: `usr-${Date.now()}`, sender: 'user', content: question, timestamp: timeStr },
          {
            id: `kai-${Date.now() + 1}`,
            sender: 'kai',
            content: result.reply,
            timestamp: timeStr,
            suggestedFollowups: result.suggestedFollowups || [],
            groundedSource: result.groundedSource,
          },
        ].slice(-40);

        await convRef.set(
          {
            userId: sessionUser.uid,
            messages: updated,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      } catch (saveErr) {
        console.warn('Kai conversation persist warning:', saveErr);
      }
    }

    return NextResponse.json({
      success: true,
      ...result,
      hasReportContext: Boolean(report),
    });
  } catch (error: any) {
    console.error('Kai coach API error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate Kai response.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    if (!sessionUser?.uid) {
      return NextResponse.json({ success: true });
    }
    await adminDb.collection('kai_conversations').doc(sessionUser.uid).delete().catch(() => null);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to clear history' }, { status: 500 });
  }
}
