import type { MailContact, SanitizedMailCard } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from './core';

export const FALLBACK_CONTACTS: MailContact[] = [
  {
    id: 'grandma',
    displayName: 'Grandma',
    emailAddress: 'grandma@family.example',
    avatarUrl: '/assets/avatar-grandma.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'dad',
    displayName: 'Dad',
    emailAddress: 'dad@family.example',
    avatarUrl: '/assets/avatar-dad.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'mom',
    displayName: 'Mom',
    emailAddress: 'mom@family.example',
    avatarUrl: '/assets/avatar-mom.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
];

export const FALLBACK_MESSAGES: SanitizedMailCard[] = [
  {
    id: 'welcome-grandma-1',
    direction: 'inbound',
    status: 'delivered',
    contactId: 'grandma',
    senderName: 'Grandma',
    avatarUrl: '/assets/avatar-grandma.jpg',
    subjectPlain: 'Welcome to Clubhouse Mail!',
    bodySanitizedPlain:
      'Hi Explorer! I loved hearing about your rocket adventure. Have fun learning today and earning magic coins! Love, Grandma',
    attachments: [],
    rewardCoins: 10,
    rewardClaimed: false,
    readByKid: false,
    createdAt: new Date().toISOString(),
  },
];


export interface KidMailResponse {
  contacts: MailContact[];
  messages: SanitizedMailCard[];
  unreadCount: number;
  offline?: boolean;
}

export async function fetchKidMail(): Promise<KidMailResponse> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/mail`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Partial<KidMailResponse>;
    const contacts = Array.isArray(data.contacts) ? data.contacts : FALLBACK_CONTACTS;
    const messages = Array.isArray(data.messages) ? data.messages : [];
    const unreadCount =
      typeof data.unreadCount === 'number'
        ? data.unreadCount
        : messages.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    return { contacts, messages, unreadCount, offline: false };
  } catch {
    return {
      contacts: FALLBACK_CONTACTS,
      messages: FALLBACK_MESSAGES,
      unreadCount: FALLBACK_MESSAGES.filter((m) => m.direction === 'inbound' && !m.readByKid).length,
      offline: true,
    };
  }
}
