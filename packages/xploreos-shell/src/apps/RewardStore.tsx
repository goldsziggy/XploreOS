import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  REWARD_STORE_CATEGORIES,
  REWARD_STORE_CATEGORY_META,
  type AppManifest,
  type RewardRedemption,
  type RewardStoreCategory,
  type RewardStoreItem,
  type VisualTheme,
} from '@xploreos/shared';
import {
  CheckCircle2,
  Coins,
  Gamepad2,
  Gift,
  Lock,
  PartyPopper,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { fetchKidStore, redeemKidStoreItem } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export interface RewardStoreProps {
  coins: number;
  childName: string;
  visualTheme: VisualTheme;
  playApps: AppManifest[];
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  refreshNonce?: number;
  onCoinsUpdated: (balance: number) => void;
  onLaunchGame: (app: AppManifest) => void;
  onOpenGamesLibrary: () => void;
  onNotify?: (message: string) => void;
}

type StoreTab = 'shop' | 'tickets' | 'games';
type StoreCategoryFilter = 'all' | RewardStoreCategory;

const ACCENT_COLORS: Record<string, { bg: string; border: string; ink: string }> = {
  amber: {
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.36)',
    ink: '#F59E0B',
  },
  sky: {
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.36)',
    ink: '#38BDF8',
  },
  rose: {
    bg: 'rgba(251, 113, 133, 0.14)',
    border: 'rgba(251, 113, 133, 0.36)',
    ink: '#FB7185',
  },
  purple: {
    bg: 'rgba(168, 85, 247, 0.14)',
    border: 'rgba(168, 85, 247, 0.36)',
    ink: '#C084FC',
  },
  emerald: {
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.36)',
    ink: '#10B981',
  },
};

function formatTicketTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const RewardStore: React.FC<RewardStoreProps> = React.memo(
  ({
    coins,
    childName,
    visualTheme,
    playApps,
    unlockedSlugs,
    freeExploreMode,
    refreshNonce = 0,
    onCoinsUpdated,
    onLaunchGame,
    onOpenGamesLibrary,
    onNotify,
  }) => {
    const [activeTab, setActiveTab] = useState<StoreTab>('shop');
    const [categoryFilter, setCategoryFilter] = useState<StoreCategoryFilter>('all');
    const [items, setItems] = useState<RewardStoreItem[]>([]);
    const [redemptions, setRedemptions] = useState<RewardRedemption[]>([]);
    const [loading, setLoading] = useState(true);
    const [confirmItem, setConfirmItem] = useState<RewardStoreItem | null>(null);
    const [buying, setBuying] = useState(false);
    const [justBought, setJustBought] = useState<RewardRedemption | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const loadStore = useCallback(async () => {
      const snap = await fetchKidStore();
      if (snap) {
        setItems(snap.items);
        setRedemptions(snap.redemptions);
        if (typeof snap.balance === 'number') {
          onCoinsUpdated(snap.balance);
        }
      }
      setLoading(false);
    }, [onCoinsUpdated]);

    useEffect(() => {
      void loadStore();
    }, [loadStore, refreshNonce]);

    const pendingCount = useMemo(
      () => redemptions.filter((r) => r.status === 'pending').length,
      [redemptions]
    );

    const filteredItems = useMemo(() => {
      if (categoryFilter === 'all') return items;
      return items.filter((item) => item.category === categoryFilter);
    }, [items, categoryFilter]);

    const categoryCounts = useMemo(() => {
      const counts: Record<string, number> = { all: items.length };
      for (const cat of REWARD_STORE_CATEGORIES) counts[cat] = 0;
      for (const item of items) {
        counts[item.category] = (counts[item.category] ?? 0) + 1;
      }
      return counts;
    }, [items]);

    // Closest item the kid is still saving up for
    const nextGoalItem = useMemo(() => {
      const unaffordable = items
        .filter((i) => i.priceCoins > coins)
        .sort((a, b) => a.priceCoins - b.priceCoins);
      return unaffordable[0] ?? null;
    }, [items, coins]);

    const affordableCount = useMemo(
      () => items.filter((i) => i.priceCoins <= coins).length,
      [items, coins]
    );

    const handleConfirmPurchase = async () => {
      if (!confirmItem || buying) return;
      setBuying(true);
      setErrorMsg(null);
      try {
        const res = await redeemKidStoreItem(confirmItem.id);
        if (!res.ok || !res.redemption) {
          uiSfx.lockedRattle();
          setErrorMsg(res.error ?? 'Could not complete purchase.');
          return;
        }
        uiSfx.coinMintFanfare();
        if (typeof res.balance === 'number') {
          onCoinsUpdated(res.balance);
        }
        setJustBought(res.redemption);
        setConfirmItem(null);
        onNotify?.(`Bought "${res.redemption.itemTitle}"! Show Mom or Dad your ticket!`);
        await loadStore();
      } catch (err) {
        uiSfx.lockedRattle();
        setErrorMsg(err instanceof Error ? err.message : 'Purchase failed.');
      } finally {
        setBuying(false);
      }
    };

    const isToybox = visualTheme === 'toybox';

    return (
      <div
        data-testid="kid-reward-store"
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--xplore-surface-window)',
          color: 'var(--xplore-text-primary)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Top Hero Wallet & Goal Strip */}
        <div
          style={{
            padding: '16px 20px 14px',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            background: 'var(--xplore-surface-tile)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                  color: '#0F172A',
                  boxShadow: isToybox ? '3px 3px 0 #1E293B' : '0 6px 18px rgba(245, 158, 11, 0.28)',
                }}
              >
                <ShoppingBag size={22} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em' }}>
                  {childName}&apos;s Reward Store
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>
                  Spend your earned coins on real-world toys, outings &amp; fun prizes!
                </div>
              </div>
            </div>

            {/* Big Coin Balance Pill */}
            <div
              data-testid="store-coin-balance"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 16px',
                borderRadius: 999,
                background: 'rgba(245, 158, 11, 0.16)',
                border: '1.5px solid rgba(245, 158, 11, 0.45)',
                color: '#F59E0B',
                fontWeight: 800,
                fontSize: 17,
              }}
            >
              <Coins size={19} />
              <span>{coins} Coins</span>
            </div>
          </div>

          {/* Goal Progress Bar */}
          {nextGoalItem ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '8px 12px',
                borderRadius: 12,
                background: 'var(--xplore-surface-window)',
                border: '1px solid var(--xplore-border-hairline)',
              }}
            >
              <span style={{ fontSize: 20 }} aria-hidden="true">{nextGoalItem.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                  <span>Next Goal: {nextGoalItem.title}</span>
                  <span style={{ color: '#F59E0B' }}>
                    {nextGoalItem.priceCoins - coins} more coins to go!
                  </span>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 999,
                    background: 'var(--xplore-border-hairline)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(4, Math.round((coins / nextGoalItem.priceCoins) * 100)))}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: 'linear-gradient(90deg, #10B981, #F59E0B)',
                      transition: 'width 240ms ease',
                    }}
                  />
                </div>
              </div>
            </div>
          ) : items.length > 0 ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 12,
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.34)',
                fontSize: 13,
                fontWeight: 700,
                color: '#10B981',
              }}
            >
              <Sparkles size={15} />
              <span>Awesome saving! You can afford any reward in the store right now!</span>
            </div>
          ) : null}

          {/* Main Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div
              role="tablist"
              aria-label="Reward Store Views"
              style={{
                display: 'inline-flex',
                gap: 4,
                padding: 4,
                borderRadius: 999,
                background: 'var(--xplore-surface-window)',
                border: '1px solid var(--xplore-border-hairline)',
              }}
            >
              {(
                [
                  { id: 'shop', label: `Prize Shop (${items.length})`, icon: <Gift size={14} /> },
                  {
                    id: 'tickets',
                    label: pendingCount > 0 ? `My Tickets (${pendingCount})` : 'My Tickets',
                    icon: <Ticket size={14} />,
                  },
                  { id: 'games', label: 'Unlock Games', icon: <Gamepad2 size={14} /> },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`store-tab-${tab.id}`}
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveTab(tab.id);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      border: 'none',
                      borderRadius: 999,
                      padding: '6px 14px',
                      fontSize: 13,
                      fontWeight: active ? 750 : 600,
                      cursor: 'pointer',
                      background: active ? 'var(--xplore-accent)' : 'transparent',
                      color: active ? '#0F172A' : 'var(--xplore-text-secondary)',
                    }}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'shop' && affordableCount > 0 && (
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#10B981' }}>
                ✓ {affordableCount} {affordableCount === 1 ? 'prize' : 'prizes'} ready to buy
              </span>
            )}
          </div>
        </div>

        {/* Celebration Toast Banner */}
        {justBought && (
          <div
            data-testid="store-purchase-celebration"
            style={{
              margin: '12px 20px 0',
              padding: '12px 16px',
              borderRadius: 14,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1.5px solid rgba(16, 185, 129, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <PartyPopper size={20} color="#10B981" />
              <div>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                  Woohoo! You bought {justBought.itemIcon} {justBought.itemTitle}!
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>
                  Show your ticket in &quot;My Tickets&quot; to Mom or Dad!
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                onClick={() => {
                  setActiveTab('tickets');
                  setJustBought(null);
                }}
              >
                View My Ticket
              </button>
              <button
                type="button"
                className="xploreos-pill-btn"
                onClick={() => setJustBought(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px 24px' }}>
          {activeTab === 'shop' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Category Filter Chips */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="store-cat-all"
                  className={`xploreos-pill-btn ${categoryFilter === 'all' ? 'xploreos-pill-green' : ''}`}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setCategoryFilter('all');
                  }}
                >
                  All ({categoryCounts.all ?? 0})
                </button>
                {REWARD_STORE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`store-cat-${cat}`}
                    className={`xploreos-pill-btn ${categoryFilter === cat ? 'xploreos-pill-green' : ''}`}
                    onClick={() => {
                      uiSfx.clickThunk();
                      setCategoryFilter(cat);
                    }}
                  >
                    {REWARD_STORE_CATEGORY_META[cat].label} ({categoryCounts[cat] ?? 0})
                  </button>
                ))}
              </div>

              {loading ? (
                <div style={{ padding: 32, textAlign: 'center', color: 'var(--xplore-text-muted)' }}>
                  Opening the Reward Store…
                </div>
              ) : filteredItems.length === 0 ? (
                <div
                  style={{
                    padding: 36,
                    textAlign: 'center',
                    borderRadius: 16,
                    border: '1px dashed var(--xplore-border-strong)',
                    color: 'var(--xplore-text-muted)',
                  }}
                >
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🛍️</div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--xplore-text-primary)' }}>
                    No prizes in this aisle yet!
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    Ask a grown-up to add toys, shopping trips, or outings in Parent Mode → Piggy Bank → Reward Store.
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                    gap: 14,
                  }}
                >
                  {filteredItems.map((item) => {
                    const catMeta = REWARD_STORE_CATEGORY_META[item.category];
                    const accent = ACCENT_COLORS[catMeta.accent] ?? ACCENT_COLORS.amber;
                    const canAfford = coins >= item.priceCoins;
                    const needed = Math.max(0, item.priceCoins - coins);
                    const pct = Math.min(100, Math.round((coins / Math.max(1, item.priceCoins)) * 100));

                    return (
                      <div
                        key={item.id}
                        data-testid={`kid-store-item-${item.id}`}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          padding: 16,
                          borderRadius: 16,
                          background: 'var(--xplore-surface-tile)',
                          border: canAfford
                            ? '1.5px solid rgba(16, 185, 129, 0.5)'
                            : '1px solid var(--xplore-border-hairline)',
                          boxShadow: isToybox ? '3px 3px 0 #1E293B' : undefined,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                          <div
                            style={{
                              width: 54,
                              height: 54,
                              borderRadius: 15,
                              background: accent.bg,
                              border: `1px solid ${accent.border}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 28,
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          >
                            {item.icon}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '4px 10px',
                                borderRadius: 999,
                                fontSize: 13,
                                fontWeight: 800,
                                background: 'rgba(245, 158, 11, 0.16)',
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                                color: '#F59E0B',
                              }}
                            >
                              <Coins size={13} />
                              {item.priceCoins}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: accent.ink,
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                              }}
                            >
                              {catMeta.shortLabel}
                            </span>
                          </div>
                        </div>

                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.25 }}>{item.title}</div>
                          {item.description && (
                            <div
                              style={{
                                fontSize: 12.5,
                                color: 'var(--xplore-text-muted)',
                                marginTop: 4,
                                lineHeight: 1.4,
                              }}
                            >
                              {item.description}
                            </div>
                          )}
                        </div>

                        {!canAfford && (
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 11.5,
                                color: 'var(--xplore-text-muted)',
                                marginBottom: 4,
                                fontWeight: 600,
                              }}
                            >
                              <span>{pct}% saved</span>
                              <span>Need {needed} more</span>
                            </div>
                            <div
                              style={{
                                height: 6,
                                borderRadius: 999,
                                background: 'var(--xplore-border-hairline)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${Math.max(4, pct)}%`,
                                  height: '100%',
                                  borderRadius: 999,
                                  background: accent.ink,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          data-testid={`kid-store-buy-${item.id}`}
                          className={`xploreos-pill-btn ${canAfford ? 'xploreos-pill-green' : ''}`}
                          style={{
                            width: '100%',
                            justifyContent: 'center',
                            minHeight: 40,
                            fontWeight: 750,
                            opacity: canAfford ? 1 : 0.72,
                          }}
                          onClick={() => {
                            if (!canAfford) {
                              uiSfx.lockedRattle();
                              onNotify?.(`Keep saving! You need ${needed} more coins for ${item.title}.`);
                              return;
                            }
                            uiSfx.clickThunk();
                            setErrorMsg(null);
                            setConfirmItem(item);
                          }}
                        >
                          {canAfford ? (
                            <>
                              <ShoppingBag size={14} />
                              <span>Buy for {item.priceCoins} Coins</span>
                            </>
                          ) : (
                            <>
                              <Lock size={13} />
                              <span>Save {needed} More Coins</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'tickets' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="kid-store-tickets">
              {redemptions.length === 0 ? (
                <div
                  style={{
                    padding: 36,
                    textAlign: 'center',
                    borderRadius: 16,
                    border: '1px dashed var(--xplore-border-strong)',
                    color: 'var(--xplore-text-muted)',
                  }}
                >
                  <div style={{ fontSize: 34, marginBottom: 8 }}>🎟️</div>
                  <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--xplore-text-primary)' }}>
                    No reward tickets yet!
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    When you buy a toy or trip in the Prize Shop, your ticket will appear right here to show Mom &amp; Dad.
                  </div>
                </div>
              ) : (
                redemptions.map((r) => {
                  const isPending = r.status === 'pending';
                  const isFulfilled = r.status === 'fulfilled';
                  return (
                    <div
                      key={r.id}
                      data-testid={`kid-ticket-${r.id}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '14px 16px',
                        borderRadius: 15,
                        background: isPending
                          ? 'rgba(245, 158, 11, 0.1)'
                          : 'var(--xplore-surface-tile)',
                        border: isPending
                          ? '1.5px dashed rgba(245, 158, 11, 0.55)'
                          : '1px solid var(--xplore-border-hairline)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: 28 }} aria-hidden="true">{r.itemIcon}</span>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 15.5 }}>{r.itemTitle}</div>
                          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>
                            Spent {r.priceCoins} Coins · {formatTicketTime(r.createdAt)}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '5px 12px',
                          borderRadius: 999,
                          fontSize: 12.5,
                          fontWeight: 750,
                          background: isPending
                            ? 'rgba(245, 158, 11, 0.18)'
                            : isFulfilled
                              ? 'rgba(16, 185, 129, 0.16)'
                              : 'rgba(148, 163, 184, 0.16)',
                          color: isPending ? '#F59E0B' : isFulfilled ? '#10B981' : 'var(--xplore-text-muted)',
                        }}
                      >
                        {isPending ? (
                          <>
                            <Ticket size={13} /> Show Mom &amp; Dad!
                          </>
                        ) : isFulfilled ? (
                          <>
                            <CheckCircle2 size={13} /> Enjoyed!
                          </>
                        ) : (
                          <>
                            <RotateCcw size={13} /> Coins Returned
                          </>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'games' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 13.5, color: 'var(--xplore-text-muted)' }}>
                  You can also spend coins to unlock 15-minute Arcade &amp; Retro game sessions!
                </div>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  onClick={onOpenGamesLibrary}
                >
                  <Gamepad2 size={14} /> Open Full Games Library
                </button>
              </div>
              {playApps.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--xplore-text-muted)' }}>
                  No locked play games right now.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                  {playApps.map((game) => {
                    const unlocked = freeExploreMode || unlockedSlugs.includes(game.slug);
                    const cost = game.unlockCostCoins || 20;
                    const canAfford = coins >= cost;
                    return (
                      <div
                        key={game.slug}
                        style={{
                          padding: 14,
                          borderRadius: 14,
                          background: 'var(--xplore-surface-tile)',
                          border: '1px solid var(--xplore-border-hairline)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ fontWeight: 800, fontSize: 14.5 }}>{game.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)', flex: 1 }}>
                          {game.subtitle}
                        </div>
                        <button
                          type="button"
                          className={`xploreos-pill-btn ${unlocked || canAfford ? 'xploreos-pill-green' : ''}`}
                          style={{ width: '100%', justifyContent: 'center', fontWeight: 700 }}
                          onClick={() => onLaunchGame(game)}
                        >
                          {unlocked ? 'Play Now (Unlocked)' : `Unlock · ${cost} Coins`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Purchase Confirmation Modal */}
        {confirmItem && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Reward Purchase"
            data-testid="store-confirm-modal"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(2, 6, 23, 0.72)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 20,
              zIndex: 20,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !buying) setConfirmItem(null);
            }}
          >
            <div
              style={{
                width: 390,
                maxWidth: '100%',
                borderRadius: 20,
                background: 'var(--xplore-surface-elevated)',
                border: '1.5px solid var(--xplore-border-strong)',
                padding: 22,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 12,
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div style={{ fontSize: 48 }} aria-hidden="true">{confirmItem.icon}</div>
              <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                Buy {confirmItem.title}?
              </h3>
              {confirmItem.description && (
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--xplore-text-muted)' }}>
                  {confirmItem.description}
                </p>
              )}
              <div
                style={{
                  padding: '8px 14px',
                  borderRadius: 12,
                  background: 'var(--xplore-surface-tile)',
                  border: '1px solid var(--xplore-border-hairline)',
                  fontSize: 13.5,
                  fontWeight: 700,
                }}
              >
                Cost: <span style={{ color: '#F59E0B' }}>{confirmItem.priceCoins} Coins</span> · Leftover:{' '}
                <span style={{ color: '#10B981' }}>{Math.max(0, coins - confirmItem.priceCoins)} Coins</span>
              </div>
              {errorMsg && (
                <div style={{ fontSize: 13, color: '#FB7185', fontWeight: 600 }}>{errorMsg}</div>
              )}
              <div style={{ display: 'flex', gap: 10, width: '100%', marginTop: 4 }}>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  style={{ flex: 1, justifyContent: 'center', minHeight: 42 }}
                  disabled={buying}
                  onClick={() => setConfirmItem(null)}
                >
                  Keep Saving
                </button>
                <button
                  type="button"
                  data-testid="store-confirm-buy-btn"
                  className="xploreos-pill-btn xploreos-pill-green"
                  style={{ flex: 1, justifyContent: 'center', minHeight: 42, fontWeight: 800 }}
                  disabled={buying}
                  onClick={() => void handleConfirmPurchase()}
                >
                  {buying ? 'Buying…' : 'Yes, Buy It!'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
