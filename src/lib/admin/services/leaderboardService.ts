import { adminApiRequest } from './apiClient';

export async function getLeaderboard() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/leaderboard');
    return res.data || [];
  } catch (err) {
    console.warn('getLeaderboard warning:', err);
    return [];
  }
}

export async function addPoints(id: string, amount: number) {
  const res = await adminApiRequest<{ data: any[] }>('/api/admin/leaderboard', {
    method: 'PUT',
    body: JSON.stringify({ id, action: 'add', amount: Math.abs(amount) }),
  });
  return res.data;
}

export async function removePoints(id: string, amount: number) {
  const res = await adminApiRequest<{ data: any[] }>('/api/admin/leaderboard', {
    method: 'PUT',
    body: JSON.stringify({ id, action: 'remove', amount: Math.abs(amount) }),
  });
  return res.data;
}

export async function setPoints(id: string, amount: number) {
  const res = await adminApiRequest<{ data: any[] }>('/api/admin/leaderboard', {
    method: 'PUT',
    body: JSON.stringify({ id, action: 'set', amount: Math.max(0, amount) }),
  });
  return res.data;
}
