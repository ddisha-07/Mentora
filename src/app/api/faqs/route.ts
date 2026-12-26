import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { serializeDoc } from '@/lib/firestore/backendHelpers';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const snap = await adminDb.collection('faqs').get().catch(() => null);
    const items = (snap?.docs || []).map((d: any) => serializeDoc(d.id, d.data() || {}));
    return NextResponse.json({ success: true, data: items });
  } catch (error: any) {
    console.error('GET /api/faqs error:', error);
    return NextResponse.json({ success: true, data: [] });
  }
}

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'faqs_submit',
    limit: 5,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const question = String(body.question || '').trim();

    if (!question || question.length < 5) {
      return NextResponse.json(
        { error: 'Please enter a valid question (at least 5 characters).' },
        { status: 400 }
      );
    }

    const ref = adminDb.collection('faqs').doc();
    const record = {
      category: 'Community Question',
      q: question,
      a: 'Thank you for submitting this question! Our curriculum engineers and community moderators review incoming questions continuously and will update this entry shortly.',
      isCommunity: true,
      author: 'Community Member',
      status: 'queued',
      createdAt: FieldValue.serverTimestamp(),
    };

    await ref.set(record);

    return NextResponse.json({
      success: true,
      item: {
        id: ref.id,
        category: record.category,
        q: record.q,
        a: record.a,
        isCommunity: true,
        author: record.author,
      },
    });
  } catch (error: any) {
    console.error('POST /api/faqs error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to save FAQ question.' },
      { status: 500 }
    );
  }
}
