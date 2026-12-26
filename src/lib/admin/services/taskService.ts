import { adminApiRequest } from './apiClient';
import { uid } from '../utils';

export async function getTasks() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/tasks');
    return res.data || [];
  } catch (err) {
    console.warn('getTasks warning:', err);
    return [];
  }
}

export async function addTask(taskDraft: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/tasks', {
    method: 'POST',
    body: JSON.stringify({ id: taskDraft.id || uid('tsk'), ...taskDraft }),
  });
  return res.data;
}

export async function updateTask(id: string, patch: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/tasks', {
    method: 'PUT',
    body: JSON.stringify({ id, ...patch }),
  });
  return res.data;
}

export async function deleteTask(id: string) {
  await adminApiRequest(`/api/admin/tasks?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}

export async function setTaskPoints(id: string, points: number) {
  return updateTask(id, { points });
}

export async function setTaskDate(id: string, date: string) {
  return updateTask(id, { date });
}

export async function setTaskDifficulty(id: string, difficulty: string) {
  return updateTask(id, { difficulty });
}
