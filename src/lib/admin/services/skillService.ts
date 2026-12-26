import { adminApiRequest } from './apiClient';
import { uid } from '../utils';

export async function getSkills() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/skills');
    return res.data || [];
  } catch (err) {
    console.warn('getSkills warning:', err);
    return [];
  }
}

export async function addSkill(skillDraft: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/skills', {
    method: 'POST',
    body: JSON.stringify({ id: skillDraft.id || uid('skl'), ...skillDraft }),
  });
  return res.data;
}

export async function updateSkill(id: string, patch: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/skills', {
    method: 'PUT',
    body: JSON.stringify({ id, ...patch }),
  });
  return res.data;
}

export async function deleteSkill(id: string) {
  await adminApiRequest(`/api/admin/skills?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}
