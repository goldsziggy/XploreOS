import type { MailContact, QuarantinedMailItem } from '@xploreos/shared';
import { apiRequest } from './core';

export async function sendParentPostcard(payload: {
  fromPersonaName: string;
  subject: string;
  messageText: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/postcard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendWritingPrompt(payload: {
  title: string;
  prompt: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/writing-prompt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}


export async function simulateInboundEmail(payload?: {
  from?: string;
  subject?: string;
  url?: string;
  htmlBody?: string;
  attachImage?: boolean;
}) {
  return apiRequest<{ ok?: boolean; item?: QuarantinedMailItem; id?: string }>(
    '/api/admin/mail/simulate-inbound',
    {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }
  );
}

export async function moderateMailItem(
  id: string,
  payload: {
    action: 'approve_whitelist' | 'approve_once' | 'block';
    displayName?: string;
    profileId?: string;
  }
) {
  return apiRequest<{ ok?: boolean; status?: string }>(
    `/api/admin/mail/${encodeURIComponent(id)}/moderate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function createContact(payload: {
  id?: string;
  displayName: string;
  emailAddress: string;
  avatarUrl: string;
  alwaysReviewInbound: boolean;
  alwaysReviewOutbound: boolean;
  maxOutboundPerHour: number;
}) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>('/api/admin/contacts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateContact(
  id: string,
  payload: Partial<{
    displayName: string;
    emailAddress: string;
    avatarUrl: string;
    alwaysReviewInbound: boolean;
    alwaysReviewOutbound: boolean;
    maxOutboundPerHour: number;
  }>
) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>(
    `/api/admin/contacts/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteContact(id: string) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/contacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
