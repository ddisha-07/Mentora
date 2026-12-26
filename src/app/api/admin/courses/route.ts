import { createAdminCrudHandlers } from '@/lib/firestore/adminCrudFactory';
import { mockCourses } from '@/lib/admin/data/mockCourses';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, PUT, DELETE } = createAdminCrudHandlers<any>({
  collectionName: 'courses',
  idPrefix: 'crs',
  seedItems: mockCourses,
  buildCreateRecord: (body) => ({
    status: 'Draft',
    enrolled: 0,
    modules: [],
    resources: null,
    level: 'Beginner',
    duration: '',
    ...body,
    updatedAt: new Date().toISOString().slice(0, 10),
  }),
});
