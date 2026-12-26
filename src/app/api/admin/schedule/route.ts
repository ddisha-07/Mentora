import { createAdminCrudHandlers } from '@/lib/firestore/adminCrudFactory';
import { mockEvents } from '@/lib/admin/data/mockSchedule';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { GET, POST, PUT, DELETE } = createAdminCrudHandlers<any>({
  collectionName: 'schedule_events',
  idPrefix: 'evt',
  seedItems: mockEvents,
  buildCreateRecord: (body) => ({
    type: 'Webinar',
    location: 'Online',
    ...body,
  }),
});
