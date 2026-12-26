import { createAdminCrudHandlers } from '@/lib/firestore/adminCrudFactory';
import { mockSkills } from '@/lib/admin/data/mockSkills';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, PUT, DELETE } = createAdminCrudHandlers<any>({
  collectionName: 'skills',
  idPrefix: 'skl',
  seedItems: mockSkills,
  buildCreateRecord: (body) => ({
    learners: 0,
    category: 'Professional',
    level: 'Beginner',
    ...body,
  }),
});
