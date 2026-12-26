import { adminApiRequest } from './apiClient';
import { uid } from '../utils';

export async function getEvents() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/schedule');
    return res.data || [];
  } catch (err) {
    console.warn('getEvents warning:', err);
    return [];
  }
}

export async function addEvent(eventDraft: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/schedule', {
    method: 'POST',
    body: JSON.stringify({ id: eventDraft.id || uid('evt'), ...eventDraft }),
  });
  return res.data;
}

export async function updateEvent(id: string, patch: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/schedule', {
    method: 'PUT',
    body: JSON.stringify({ id, ...patch }),
  });
  return res.data;
}

export async function deleteEvent(id: string) {
  await adminApiRequest(`/api/admin/schedule?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}
