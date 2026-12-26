import { adminApiRequest } from './apiClient';
import { uid } from '../utils';

export async function getCommunities() {
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/community');
    return res.data || [];
  } catch (err) {
    console.warn('getCommunities warning:', err);
    return [];
  }
}

export async function addCommunity(communityDraft: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/community', {
    method: 'POST',
    body: JSON.stringify({ id: communityDraft.id || uid('com'), ...communityDraft }),
  });
  return res.data;
}

export async function updateCommunity(id: string, patch: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/community', {
    method: 'PUT',
    body: JSON.stringify({ id, ...patch }),
  });
  return res.data;
}

export async function deleteCommunity(id: string) {
  await adminApiRequest(`/api/admin/community?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}

export async function addMember(communityId: string, member: any) {
  const res = await adminApiRequest<{ data: any }>('/api/admin/community', {
    method: 'PATCH',
    body: JSON.stringify({ communityId, action: 'addMember', member }),
  });
  return res.data;
}

export async function removeMember(communityId: string, memberId: string) {
  await adminApiRequest('/api/admin/community', {
    method: 'PATCH',
    body: JSON.stringify({ communityId, action: 'removeMember', memberId }),
  });
  return { memberId };
}
