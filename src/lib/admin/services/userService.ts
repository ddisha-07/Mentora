import { adminApiRequest } from './apiClient';
import { uid } from '../utils';

export async function getUsers() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/users');
    return res.data || [];
  } catch (err) {
    console.warn('getUsers warning:', err);
    return [];
  }
}

export async function getUserById(id: string) {
  const users = await getUsers();
  return users.find((u: any) => u.id === id) || null;
}

export async function addUser(userDraft: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ id: userDraft.id || uid('usr'), ...userDraft }),
  });
  return res.data;
}

export async function updateUser(id: string, patch: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/users', {
    method: 'PUT',
    body: JSON.stringify({ id, ...patch }),
  });
  return res.data;
}

export async function deleteUser(id: string) {
  await adminApiRequest(`/api/admin/users?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}
