import { NextResponse } from 'next/server';
import { getOrSeedCollection } from '@/lib/firestore/backendHelpers';
import { mockCourses } from '@/lib/admin/data/mockCourses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const allCourses = await getOrSeedCollection<any>('courses', mockCourses);
    const published = allCourses.filter(
      (c: any) => String(c.status || 'Published').toLowerCase() === 'published'
    );
    return NextResponse.json({ success: true, data: published });
  } catch (error: any) {
    console.error('GET /api/courses error:', error);
    return NextResponse.json({ success: true, data: mockCourses });
  }
}
