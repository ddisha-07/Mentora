import { createAdminCrudHandlers } from '@/lib/firestore/adminCrudFactory';
import { mockTasks } from '@/lib/admin/data/mockTasks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, PUT, DELETE } = createAdminCrudHandlers<any>({
  collectionName: 'daily_tasks',
  idPrefix: 'tsk',
  seedItems: mockTasks,
  buildCreateRecord: (body) => ({
    points: 10,
    difficulty: 'Easy',
    active: true,
    date: new Date().toISOString().slice(0, 10),
    ...body,
  }),
});
