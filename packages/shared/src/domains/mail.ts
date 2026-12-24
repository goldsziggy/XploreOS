import { z } from 'zod';

export const MailAttachmentSchema = z.object({
  type: z.enum(['image', 'audio']),
  filename: z.string().min(1),
  localUrl: z.string().min(1),
});
export type MailAttachment = z.infer<typeof MailAttachmentSchema>;

export const MailContactSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  emailAddress: z.string().min(3).includes('@'),
  avatarUrl: z.string().min(1),
  alwaysReviewInbound: z.boolean().default(false),
  alwaysReviewOutbound: z.boolean().default(false),
  maxOutboundPerHour: z.number().int().positive().default(3),
});
export type MailContact = z.infer<typeof MailContactSchema>;

export const MailDirectionSchema = z.enum(['inbound', 'outbound']);
export type MailDirection = z.infer<typeof MailDirectionSchema>;

export const MailStatusSchema = z.enum([
  'delivered',
  'sent',
  'quarantined',
  'pending_parent_review',
  'blocked',
]);
export type MailStatus = z.infer<typeof MailStatusSchema>;

export const SanitizedMailCardSchema = z.object({
  id: z.string().min(1),
  direction: MailDirectionSchema,
  status: MailStatusSchema,
  contactId: z.string().nullable(),
  senderName: z.string(),
  avatarUrl: z.string(),
  subjectPlain: z.string(),
  bodySanitizedPlain: z.string(),
  attachments: z.array(MailAttachmentSchema).default([]),
  rewardCoins: z.number().int().nonnegative().default(0),
  rewardClaimed: z.boolean().default(false),
  readByKid: z.boolean().default(false),
  createdAt: z.string(),
});
export type SanitizedMailCard = z.infer<typeof SanitizedMailCardSchema>;

export const QuarantinedMailItemSchema = z.object({
  id: z.string().min(1),
  direction: MailDirectionSchema,
  status: MailStatusSchema,
  contactId: z.string().nullable(),
  rawSenderAddress: z.string(),
  subjectPlain: z.string(),
  bodySanitizedPlain: z.string(),
  attachments: z.array(MailAttachmentSchema).default([]),
  reason: z.string(),
  createdAt: z.string(),
  profileId: z.string().optional(),
  childName: z.string().optional(),
});
export type QuarantinedMailItem = z.infer<typeof QuarantinedMailItemSchema>;
