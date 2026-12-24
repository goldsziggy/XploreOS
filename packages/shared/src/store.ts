import { z } from 'zod';

export const REWARD_STORE_CATEGORIES = ['toy', 'outing', 'treat', 'privilege'] as const;
export const RewardStoreCategorySchema = z.enum(REWARD_STORE_CATEGORIES);
export type RewardStoreCategory = z.infer<typeof RewardStoreCategorySchema>;

export const REWARD_STORE_CATEGORY_META: Record<
  RewardStoreCategory,
  { label: string; shortLabel: string; accent: 'amber' | 'emerald' | 'sky' | 'rose' | 'purple' }
> = {
  toy: { label: 'Real-World Toys', shortLabel: 'Toys', accent: 'amber' },
  outing: { label: 'Trips & Outings', shortLabel: 'Outings', accent: 'sky' },
  treat: { label: 'Treats & Snacks', shortLabel: 'Treats', accent: 'rose' },
  privilege: { label: 'Family Perks', shortLabel: 'Perks', accent: 'purple' },
};

export const REWARD_STORE_ICONS = [
  '🍕',
  '🛍️',
  '🧸',
  '🧱',
  '🍦',
  '🎬',
  '🎢',
  '🎮',
  '🎁',
  '⭐',
  '🦖',
  '🎨',
  '📚',
  '🚲',
  '⚽',
  '🍿',
] as const;

export const REWARD_STORE_QUICK_PRESETS: ReadonlyArray<{
  title: string;
  description: string;
  priceCoins: number;
  category: RewardStoreCategory;
  icon: string;
}> = [
  {
    title: 'Trip to Chuck E. Cheese',
    description: 'Pizza, arcade games, and prize tickets with Mom & Dad!',
    priceCoins: 250,
    category: 'outing',
    icon: '🍕',
  },
  {
    title: 'Go Shopping',
    description: 'Pick out a real-world toy or treat on our next shopping trip!',
    priceCoins: 150,
    category: 'outing',
    icon: '🛍️',
  },
  {
    title: 'Real-World Toy',
    description: 'Pick out a new toy, LEGO set, or craft kit from the store!',
    priceCoins: 120,
    category: 'toy',
    icon: '🧸',
  },
  {
    title: 'Ice Cream Outing',
    description: 'A special ice cream scoop or sundae treat together!',
    priceCoins: 60,
    category: 'treat',
    icon: '🍦',
  },
  {
    title: 'Pick Family Movie Night',
    description: 'You choose the movie and snacks for the whole family!',
    priceCoins: 45,
    category: 'privilege',
    icon: '🎬',
  },
  {
    title: 'Stay Up 20m Late',
    description: 'Extra reading or hangout time before lights out!',
    priceCoins: 50,
    category: 'privilege',
    icon: '⭐',
  },
];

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
