import { z } from 'zod';
import { REWARD_STORE_CATEGORIES } from './constants/store.js';

export * from './constants/store.js';

export const RewardStoreCategorySchema = z.enum(REWARD_STORE_CATEGORIES);

export const RewardStoreItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80),
  description: z.string().max(240).default(''),
  priceCoins: z.number().int().min(1).max(100000),
  category: RewardStoreCategorySchema.default('toy'),
  icon: z.string().min(1).max(16).default('🎁'),
  active: z.boolean().default(true),
  repeatable: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RewardStoreItem = z.infer<typeof RewardStoreItemSchema>;

export const RewardRedemptionStatusSchema = z.enum(['pending', 'fulfilled', 'refunded']);
export type RewardRedemptionStatus = z.infer<typeof RewardRedemptionStatusSchema>;

export const RewardRedemptionSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  childName: z.string().default('Explorer'),
  itemId: z.string().nullable().default(null),
  itemTitle: z.string().min(1),
  itemIcon: z.string().default('🎁'),
  itemCategory: RewardStoreCategorySchema.default('toy'),
  priceCoins: z.number().int().nonnegative(),
  status: RewardRedemptionStatusSchema,
  note: z.string().default(''),
  createdAt: z.string(),
  resolvedAt: z.string().nullable().default(null),
});
export type RewardRedemption = z.infer<typeof RewardRedemptionSchema>;

export const RewardStoreSnapshotSchema = z.object({
  items: z.array(RewardStoreItemSchema),
  redemptions: z.array(RewardRedemptionSchema),
  pendingCount: z.number().int().nonnegative(),
});
export type RewardStoreSnapshot = z.infer<typeof RewardStoreSnapshotSchema>;
