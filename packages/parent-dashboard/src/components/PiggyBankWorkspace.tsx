import React, { useCallback, useEffect, useState } from 'react';
import {
  REWARD_STORE_CATEGORIES,
  REWARD_STORE_CATEGORY_META,
  REWARD_STORE_ICONS,
  REWARD_STORE_QUICK_PRESETS,
  type CoinLedgerEntry,
  type PiggyBankSegment,
  type PiggyBankStatus,
  type RewardRedemption,
  type RewardStoreCategory,
  type RewardStoreItem,
} from '@xploreos/shared';
import {
  ArrowRight,
  BookOpen,
  Check,
  Coins,
  Eye,
  EyeOff,
  Feather,
  Mail,
  Mic,
  MinusCircle,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  adjustCoins,
  createAdminStoreItem,
  deleteAdminStoreItem,
  fetchAdminStore,
  resolveAdminStoreRedemption,
  sendParentPostcard,
  sendWritingPrompt,
  updateAdminStoreItem,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

export interface PiggyBankWorkspaceProps {
  activeSegment: PiggyBankSegment;
  profileId: string;
  childName?: string;
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

interface QuestTemplate {
  id: string;
  mode: 'postcard' | 'writing-prompt';
  title: string;
  description: string;
  defaultBounty: number;
  icon: 'book' | 'math' | 'chore';
}

const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  {
    id: 'animal-poems',
    mode: 'postcard',
    title: 'Read 2 Animal Poems Aloud',
    description:
      'Pick 2 animal poems from the library and read them aloud clearly for a quick review.',
    defaultBounty: 15,
    icon: 'book',
  },
  {
    id: 'math-10-sums',
    mode: 'postcard',
    title: 'Math Challenge: 10 Sums',
    description:
      'Complete 10 addition or bridging-ten sums neatly on your desk or worksheet.',
    defaultBounty: 15,
    icon: 'math',
  },
  {
    id: 'clean-desk',
    mode: 'postcard',
    title: 'Clean Desk & Box Toys',
    description:
      'Put away your LEGO bricks, sharpen pencils, and tidy your desk to claim a special bounty!',
    defaultBounty: 25,
    icon: 'chore',
  },
];

function formatLedgerTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (isToday) return `Today, ${timeStr}`;
  if (isYesterday) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export const PiggyBankWorkspace: React.FC<PiggyBankWorkspaceProps> = ({
  activeSegment,
  profileId,
  childName = 'Explorer',
  balance,
  piggyBank,
  ledger,
  connected,
  onRefresh,
  onToast,
}) => {
  const [announceTts, setAnnounceTts] = useState(true);
  const [coinBusy, setCoinBusy] = useState(false);
  const [optimisticEntries, setOptimisticEntries] = useState<CoinLedgerEntry[]>([]);
  const [optimisticDelta, setOptimisticDelta] = useState(0);

  // Custom + Voice Note inline drawer
  const [customOpen, setCustomOpen] = useState(false);
  const [customDelta, setCustomDelta] = useState('15');
  const [customNote, setCustomNote] = useState('');

  // Quest Bounties state (Mock 33 Right)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(QUEST_TEMPLATES[0].id);
  const [bountyCoins, setBountyCoins] = useState<number>(QUEST_TEMPLATES[0].defaultBounty);
  const [customQuestOpen, setCustomQuestOpen] = useState(false);
  const [customQuestMode, setCustomQuestMode] = useState<'postcard' | 'writing-prompt'>('postcard');
  const [customFrom, setCustomFrom] = useState('Mom & Dad');
  const [customTitle, setCustomTitle] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [questBusy, setQuestBusy] = useState(false);

  // Reward Store state (Segment 2: reward_store)
  const [storeItems, setStoreItems] = useState<RewardStoreItem[]>([]);
  const [storeRedemptions, setStoreRedemptions] = useState<RewardRedemption[]>([]);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeBusy, setStoreBusy] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('100');
  const [newItemCategory, setNewItemCategory] = useState<RewardStoreCategory>('toy');
  const [newItemIcon, setNewItemIcon] = useState<string>('🧸');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrice, setEditPrice] = useState('100');
  const [editCategory, setEditCategory] = useState<RewardStoreCategory>('toy');
  const [editIcon, setEditIcon] = useState<string>('🧸');
  const [showPastRedemptions, setShowPastRedemptions] = useState(false);

  const loadStore = useCallback(async () => {
    if (!connected) return;
    setStoreLoading(true);
    try {
      const snap = await fetchAdminStore();
      setStoreItems(snap.items);
      setStoreRedemptions(snap.redemptions);
    } catch {
      // Non-fatal; toast only on user mutations
    } finally {
      setStoreLoading(false);
    }
  }, [connected]);

  useEffect(() => {
    if (activeSegment === 'reward_store') {
      void loadStore();
    }
  }, [activeSegment, loadStore, balance, ledger.length]);

  const handleCreateStoreItem = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanTitle = newItemTitle.trim();
    const parsedPrice = Number.parseInt(newItemPrice, 10);
    if (!cleanTitle) {
      onToast('error', 'Enter a reward name (e.g. Trip to Chuck E. Cheese).');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      onToast('error', 'Enter a valid coin price (1 or more).');
      return;
    }
    setStoreBusy(true);
    try {
      await createAdminStoreItem({
        title: cleanTitle,
        description: newItemDesc.trim(),
        priceCoins: parsedPrice,
        category: newItemCategory,
        icon: newItemIcon,
      });
      setNewItemTitle('');
      setNewItemDesc('');
      await loadStore();
      onToast('success', `Added "${cleanTitle}" (${parsedPrice} Coins) to the Kid Store!`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not add store item');
    } finally {
      setStoreBusy(false);
    }
  };

  const handleStartEditItem = (item: RewardStoreItem) => {
    setEditingItemId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description);
    setEditPrice(String(item.priceCoins));
    setEditCategory(item.category);
    setEditIcon(item.icon);
  };

  const handleSaveEditItem = async (id: string) => {
    const parsedPrice = Number.parseInt(editPrice, 10);
    if (!editTitle.trim() || !Number.isInteger(parsedPrice) || parsedPrice < 1) {
      onToast('error', 'Enter a valid reward name and coin price.');
      return;
    }
    setStoreBusy(true);
    try {
      await updateAdminStoreItem(id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        priceCoins: parsedPrice,
        category: editCategory,
        icon: editIcon,
      });
      setEditingItemId(null);
      await loadStore();
      onToast('success', `Updated "${editTitle.trim()}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update store item');
    } finally {
      setStoreBusy(false);
    }
  };

  const handleToggleItemActive = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    try {
      await updateAdminStoreItem(item.id, { active: !item.active });
      await loadStore();
      onToast('info', item.active ? `Hidden "${item.title}" from Kid Store.` : `"${item.title}" is now visible in Kid Store.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update item visibility');
    } finally {
      setStoreBusy(false);
    }
  };

  const handleDeleteStoreItem = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    try {
      await deleteAdminStoreItem(item.id);
      if (editingItemId === item.id) setEditingItemId(null);
      await loadStore();
      onToast('success', `Removed "${item.title}" from the store.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete store item');
    } finally {
      setStoreBusy(false);
    }
  };

  const handleResolveRedemption = async (redemption: RewardRedemption, action: 'fulfill' | 'refund') => {
    setStoreBusy(true);
    try {
      await resolveAdminStoreRedemption(redemption.id, action);
      await Promise.all([loadStore(), onRefresh()]);
      onToast(
        'success',
        action === 'fulfill'
          ? `Marked "${redemption.itemTitle}" fulfilled for ${redemption.childName}!`
          : `Refunded +${redemption.priceCoins} Coins to ${redemption.childName}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update purchase ticket');
    } finally {
      setStoreBusy(false);
    }
  };

  // Clear optimistic items once server ledger catches up on refresh
  useEffect(() => {
    setOptimisticEntries([]);
    setOptimisticDelta(0);
  }, [ledger, balance, profileId]);

  const displayedBalance = balance + optimisticDelta;
  const displayedDailyEarned = piggyBank.dailyEarned + Math.max(0, optimisticDelta);
  const mergedLedger = [...optimisticEntries, ...ledger];

  const handleGrantCoins = async (delta: number, note: string) => {
    const cleanDelta = Math.trunc(delta);
    if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
      onToast('error', 'Enter a non-zero coin amount.');
      return;
    }
    const cleanNote = note.trim() || (cleanDelta > 0 ? 'Parent Bonus' : 'Parent Deduction');
    setCoinBusy(true);

    // Prepend live into unified ledger immediately
    const optimisticRow: CoinLedgerEntry = {
      id: -Date.now(),
      delta: cleanDelta,
      reasonType: cleanDelta > 0 ? 'PARENT_BONUS' : 'PARENT_DEDUCTION',
      appSlug: null,
      note: cleanNote,
      createdAt: new Date().toISOString(),
    };
    setOptimisticEntries((prev) => [optimisticRow, ...prev]);
    setOptimisticDelta((prev) => prev + cleanDelta);

    try {
      await adjustCoins({
        delta: cleanDelta,
        note: cleanNote,
        announceOnScreenTts: announceTts,
        profileId: profileId || undefined,
      });
      await onRefresh();
      onToast(
        'success',
        `${cleanDelta > 0 ? '+' : ''}${cleanDelta} Coins sent to ${childName}${announceTts ? ' (Voice TTS)' : ''}.`
      );
    } catch (err) {
      setOptimisticEntries((prev) => prev.filter((e) => e.id !== optimisticRow.id));
      setOptimisticDelta((prev) => prev - cleanDelta);
      onToast('error', err instanceof Error ? err.message : 'Coin adjustment failed');
    } finally {
      setCoinBusy(false);
    }
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(customDelta, 10);
    await handleGrantCoins(parsed, customNote || 'Custom Voice Note Bonus');
    setCustomNote('');
    setCustomOpen(false);
  };

  const activeTemplate =
    QUEST_TEMPLATES.find((q) => q.id === selectedTemplateId) ?? QUEST_TEMPLATES[0];

  const handleSelectTemplate = (tpl: QuestTemplate) => {
    setSelectedTemplateId(tpl.id);
    setBountyCoins(tpl.defaultBounty);
    setCustomQuestOpen(false);
  };

  const handleSendActiveQuest = async () => {
    setQuestBusy(true);
    try {
      if (customQuestOpen) {
        if (!customTitle.trim() || !customBody.trim()) {
          onToast('error', 'Enter a quest title and message.');
          return;
        }
        if (customQuestMode === 'writing-prompt') {
          await sendWritingPrompt({
            title: customTitle.trim(),
            prompt: customBody.trim(),
            rewardCoins: bountyCoins,
            profileId: profileId || undefined,
          });
          onToast('success', `Writing prompt (+${bountyCoins}c) sent to ${childName}'s desk!`);
        } else {
          await sendParentPostcard({
            fromPersonaName: customFrom.trim() || 'Mom & Dad',
            subject: customTitle.trim(),
            messageText: customBody.trim(),
            rewardCoins: bountyCoins,
            profileId: profileId || undefined,
          });
          onToast('success', `Quest postcard (+${bountyCoins}c) sent to ${childName}'s desk!`);
        }
        setCustomTitle('');
        setCustomBody('');
        setCustomQuestOpen(false);
      } else {
        await sendParentPostcard({
          fromPersonaName: 'Mom & Dad',
          subject: activeTemplate.title,
          messageText: activeTemplate.description,
          rewardCoins: bountyCoins,
          profileId: profileId || undefined,
        });
        onToast('success', `Sent "${activeTemplate.title}" (+${bountyCoins}c) to ${childName}'s desk!`);
      }
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to send quest');
    } finally {
      setQuestBusy(false);
    }
  };

  if (activeSegment === 'reward_store') {
    const pendingRedemptions = storeRedemptions.filter((r) => r.status === 'pending');
    const pastRedemptions = storeRedemptions.filter((r) => r.status !== 'pending');
    return (
      <div className="gw-v09-stack" data-testid="piggy-reward-store-segment">
        {/* Pending Kids' Tickets */}
        <section className="gw-v09-section" aria-label="Pending Reward Tickets">
          <div className="gw-v09-section-head">
            <h2 className="gw-v09-section-label">
              CLAIMED REWARD TICKETS ({pendingRedemptions.length})
            </h2>
            {pastRedemptions.length > 0 && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowPastRedemptions((v) => !v)}
              >
                {showPastRedemptions ? 'Hide History' : `History (${pastRedemptions.length})`}
              </button>
            )}
          </div>

          <div className="gw-v09-card stack-col" data-testid="parent-store-tickets">
            {pendingRedemptions.length === 0 ? (
              <div className="muted-text" style={{ fontSize: '0.82rem' }}>
                No pending purchases right now. When {childName} buys a toy or outing in the Kid Store, their ticket appears here for you to fulfill or refund.
              </div>
            ) : (
              pendingRedemptions.map((r) => (
                <div key={r.id} className="gw-store-ticket-row" data-testid={`store-ticket-${r.id}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span style={{ fontSize: '1.35rem' }} aria-hidden="true">{r.itemIcon}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="row-primary-text">
                        {r.itemTitle}{' '}
                        <span className="pill-badge pill-amber">{r.priceCoins}c</span>
                      </div>
                      <div className="row-secondary-text">
                        <Ticket size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Bought by {r.childName} · {formatLedgerTime(r.createdAt)}
                      </div>
                    </div>
                  </div>
                  <div className="panel-head-actions">
                    <button
                      type="button"
                      className="btn btn-emerald btn-xs"
                      disabled={!connected || storeBusy}
                      data-testid={`fulfill-ticket-${r.id}`}
                      onClick={() => void handleResolveRedemption(r, 'fulfill')}
                    >
                      <Check size={12} /> Fulfilled
                    </button>
                    <button
                      type="button"
                      className="btn btn-crimson-ghost btn-xs"
                      disabled={!connected || storeBusy}
                      data-testid={`refund-ticket-${r.id}`}
                      onClick={() => void handleResolveRedemption(r, 'refund')}
                    >
                      <RotateCcw size={12} /> Refund
                    </button>
                  </div>
                </div>
              ))
            )}

            {showPastRedemptions && pastRedemptions.length > 0 && (
              <div className="compact-list" style={{ marginTop: 6 }}>
                {pastRedemptions.slice(0, 10).map((r) => (
                  <div key={r.id} className="compact-list-row">
                    <div>
                      <div className="row-primary-text">
                        {r.itemIcon} {r.itemTitle} ({r.priceCoins}c)
                      </div>
                      <div className="row-secondary-text">
                        {r.childName} · {formatLedgerTime(r.createdAt)}
                      </div>
                    </div>
                    <span className={`pill-badge ${r.status === 'fulfilled' ? 'pill-emerald' : 'pill-slate'}`}>
                      {r.status === 'fulfilled' ? 'Fulfilled' : 'Refunded'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Add Custom Real-World Reward Form */}
        <form
          className="gw-v09-card stack-col"
          onSubmit={(ev) => void handleCreateStoreItem(ev)}
          data-testid="parent-store-create-form"
        >
          <div className="panel-head" style={{ marginBottom: 4 }}>
            <div className="panel-title-group">
              <ShoppingBag size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">Add Custom Store Reward</h2>
                <p className="panel-subtitle">
                  Add real-world toys, shopping trips, or outings like Chuck E. Cheese and set the coin price
                </p>
              </div>
            </div>
          </div>

          <div className="gw-store-preset-row" aria-label="Quick reward ideas">
            {REWARD_STORE_QUICK_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                className="gw-store-preset-chip"
                onClick={() => {
                  setNewItemTitle(preset.title);
                  setNewItemDesc(preset.description);
                  setNewItemPrice(String(preset.priceCoins));
                  setNewItemCategory(preset.category);
                  setNewItemIcon(preset.icon);
                }}
              >
                <span>{preset.icon}</span>
                <span>{preset.title}</span>
                <span className="muted-text">{preset.priceCoins}c</span>
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field-label">
              Reward Name
              <input
                type="text"
                className="field-input"
                data-testid="store-item-title-input"
                value={newItemTitle}
                onChange={(e) => setNewItemTitle(e.target.value)}
                placeholder="e.g. Trip to Chuck E. Cheese or Go Shopping"
                maxLength={80}
              />
            </label>

            <label className="field-label">
              Price (Coins)
              <input
                type="number"
                min={1}
                max={100000}
                className="field-input"
                data-testid="store-item-price-input"
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
              />
            </label>
          </div>

          <div className="gw-store-price-chips" role="group" aria-label="Quick prices">
            {[25, 50, 100, 150, 250, 500].map((amt) => (
              <button
                key={amt}
                type="button"
                className={`gw-v09-bounty-chip ${newItemPrice === String(amt) ? 'is-active' : ''}`}
                onClick={() => setNewItemPrice(String(amt))}
              >
                {amt}c
              </button>
            ))}
          </div>

          <div className="field-grid">
            <label className="field-label">
              Category
              <select
                className="field-select"
                data-testid="store-item-category-select"
                value={newItemCategory}
                onChange={(e) => setNewItemCategory(e.target.value as RewardStoreCategory)}
              >
                {REWARD_STORE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {REWARD_STORE_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-label">
              Short Note (Optional)
              <input
                type="text"
                className="field-input"
                data-testid="store-item-desc-input"
                value={newItemDesc}
                onChange={(e) => setNewItemDesc(e.target.value)}
                placeholder="e.g. Pick any $20 toy on Saturday!"
                maxLength={240}
              />
            </label>
          </div>

          <div>
            <div className="inset-metric-label" style={{ marginBottom: 6 }}>ICON</div>
            <div className="gw-store-icon-grid" role="radiogroup" aria-label="Choose reward icon">
              {REWARD_STORE_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  role="radio"
                  aria-checked={newItemIcon === ic}
                  className={`gw-store-icon-btn ${newItemIcon === ic ? 'is-selected' : ''}`}
                  onClick={() => setNewItemIcon(ic)}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="gw-v09-cta-emerald"
            disabled={!connected || storeBusy || !newItemTitle.trim()}
            data-testid="store-item-create-btn"
          >
            <Plus size={15} />
            <span>{storeBusy ? 'Adding…' : 'Add to Kid Reward Store'}</span>
          </button>
        </form>

        {/* Active Store Catalog */}
        <section className="gw-v09-section" aria-label="Store Catalog">
          <h2 className="gw-v09-section-label">
            KID STORE CATALOG ({storeItems.length})
          </h2>
          <div className="gw-v09-card stack-col" data-testid="parent-store-catalog">
            {storeLoading && storeItems.length === 0 ? (
              <div className="muted-text" style={{ fontSize: '0.82rem' }}>Loading store items…</div>
            ) : storeItems.length === 0 ? (
              <div className="empty-state" style={{ border: 'none', background: 'transparent' }}>
                No store items yet. Add real-world toys, outings, or treats above!
              </div>
            ) : (
              storeItems.map((item) => {
                const isEditing = editingItemId === item.id;
                if (isEditing) {
                  return (
                    <div key={item.id} className="sub-panel stack-col" data-testid={`store-edit-${item.id}`}>
                      <div className="field-grid">
                        <label className="field-label">
                          Reward Name
                          <input
                            type="text"
                            className="field-input"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            maxLength={80}
                          />
                        </label>
                        <label className="field-label">
                          Price (Coins)
                          <input
                            type="number"
                            min={1}
                            max={100000}
                            className="field-input"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="field-grid">
                        <label className="field-label">
                          Category
                          <select
                            className="field-select"
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as RewardStoreCategory)}
                          >
                            {REWARD_STORE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {REWARD_STORE_CATEGORY_META[cat].label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field-label">
                          Description
                          <input
                            type="text"
                            className="field-input"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            maxLength={240}
                          />
                        </label>
                      </div>
                      <div className="gw-store-icon-grid">
                        {REWARD_STORE_ICONS.map((ic) => (
                          <button
                            key={ic}
                            type="button"
                            className={`gw-store-icon-btn ${editIcon === ic ? 'is-selected' : ''}`}
                            onClick={() => setEditIcon(ic)}
                          >
                            {ic}
                          </button>
                        ))}
                      </div>
                      <div className="panel-head-actions">
                        <button
                          type="button"
                          className="btn btn-emerald btn-xs"
                          disabled={storeBusy}
                          onClick={() => void handleSaveEditItem(item.id)}
                        >
                          <Check size={12} /> Save Changes
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setEditingItemId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className={`gw-store-item-row ${!item.active ? 'is-paused' : ''}`}
                    data-testid={`parent-store-item-${item.id}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 200px' }}>
                      <span style={{ fontSize: '1.35rem' }} aria-hidden="true">{item.icon}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="row-primary-text">
                          {item.title}{' '}
                          <span className="pill-badge pill-amber">{item.priceCoins} Coins</span>
                          {!item.active && <span className="pill-badge pill-slate" style={{ marginLeft: 4 }}>Hidden</span>}
                        </div>
                        <div className="row-secondary-text">
                          {REWARD_STORE_CATEGORY_META[item.category].shortLabel}
                          {item.description ? ` · ${item.description}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="panel-head-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        disabled={!connected || storeBusy}
                        title={item.active ? 'Hide from Kid Store' : 'Show in Kid Store'}
                        onClick={() => void handleToggleItemActive(item)}
                      >
                        {item.active ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        disabled={!connected || storeBusy}
                        title="Edit reward"
                        onClick={() => handleStartEditItem(item)}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-crimson-ghost btn-xs"
                        disabled={!connected || storeBusy}
                        title="Delete reward"
                        onClick={() => void handleDeleteStoreItem(item)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    );
  }

  if (activeSegment === 'quest_bounties') {
    return (
      <div className="gw-v09-stack" data-testid="piggy-quests-segment">
        {/* 3-Step Visual Header (Mock 33 Right) */}
        <div className="gw-v09-quest-steps" aria-label="Quest workflow steps">
          <div className="gw-v09-qstep">
            <span className="gw-v09-qstep-num">1.</span>
            <span>Choose Prompt or Chore</span>
          </div>
          <ArrowRight size={13} className="gw-v09-step-arrow" aria-hidden="true" />
          <div className="gw-v09-qstep">
            <span className="gw-v09-qstep-num">2.</span>
            <span>Set +15c / +25c Bounty</span>
          </div>
          <ArrowRight size={13} className="gw-v09-step-arrow" aria-hidden="true" />
          <div className="gw-v09-qstep">
            <span className="gw-v09-qstep-num">
              <Mail size={13} />
            </span>
            <span>Send Postcard to {childName}</span>
          </div>
        </div>

        {/* Selected Quest Hero Card (Emerald Border — Mock 33 Right) */}
        <section
          className="gw-v09-card gw-v09-quest-hero"
          data-testid="quest-selected-card"
        >
          {!customQuestOpen ? (
            <>
              <div className="gw-v09-quest-hero-top">
                <span className="gw-v09-quest-icon-wrap" aria-hidden="true">
                  {activeTemplate.icon === 'book' ? (
                    <BookOpen size={20} />
                  ) : activeTemplate.icon === 'math' ? (
                    <Sparkles size={20} />
                  ) : (
                    <Coins size={20} />
                  )}
                </span>
                <div className="gw-v09-quest-hero-meta">
                  <h2 className="gw-v09-quest-title">
                    {activeTemplate.title} (+{bountyCoins}c)
                  </h2>
                  <span className="gw-v09-verified-pill">
                    <Check size={12} /> Selected Quest
                  </span>
                </div>
              </div>
              <p className="gw-v09-quest-desc">{activeTemplate.description}</p>
            </>
          ) : (
            <div className="stack-col">
              <div className="gw-v09-tier-seg" role="tablist" aria-label="Custom quest type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={customQuestMode === 'postcard'}
                  className={`gw-v09-tier-btn ${customQuestMode === 'postcard' ? 'is-active' : ''}`}
                  onClick={() => setCustomQuestMode('postcard')}
                >
                  <Mail size={13} /> Quest Postcard
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={customQuestMode === 'writing-prompt'}
                  className={`gw-v09-tier-btn ${customQuestMode === 'writing-prompt' ? 'is-active' : ''}`}
                  onClick={() => setCustomQuestMode('writing-prompt')}
                >
                  <Feather size={13} /> Writing Prompt
                </button>
              </div>
              {customQuestMode === 'postcard' && (
                <label className="field-label">
                  From Persona
                  <input
                    type="text"
                    className="field-input"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    placeholder="Mom & Dad"
                  />
                </label>
              )}
              <label className="field-label">
                {customQuestMode === 'postcard' ? 'Quest Subject' : 'Story Prompt Title'}
                <input
                  type="text"
                  className="field-input"
                  data-testid="custom-quest-title-input"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Dinosaur Bakery Adventure"
                />
              </label>
              <label className="field-label">
                Instructions / Prompt
                <textarea
                  className="field-textarea"
                  rows={2}
                  data-testid="custom-quest-body-input"
                  value={customBody}
                  onChange={(e) => setCustomBody(e.target.value)}
                  placeholder="Describe the quest or writing prompt…"
                />
              </label>
            </div>
          )}

          {/* Bounty Amount Picker */}
          <div className="gw-v09-bounty-row" role="radiogroup" aria-label="Quest coin bounty">
            {[10, 15, 25, 40].map((amt) => (
              <button
                key={amt}
                type="button"
                role="radio"
                aria-checked={bountyCoins === amt}
                data-testid={`quest-bounty-${amt}`}
                className={`gw-v09-bounty-chip ${bountyCoins === amt ? 'is-active' : ''}`}
                onClick={() => setBountyCoins(amt)}
              >
                +{amt}c
              </button>
            ))}
          </div>

          <button
            type="button"
            className="gw-v09-cta-emerald"
            disabled={!connected || questBusy}
            onClick={() => void handleSendActiveQuest()}
            data-testid="send-quest-desk-btn"
          >
            <Send size={15} />
            <span>
              {questBusy ? 'Sending to Desk…' : `Send Quest to Desk (+${bountyCoins}c)`}
            </span>
          </button>
        </section>

        {/* QUICK TEMPLATES Squircle Rows (Mock 33 Right) */}
        <section className="gw-v09-section" aria-label="Quick Quest Templates">
          <h2 className="gw-v09-section-label">QUICK TEMPLATES</h2>
          <div className="gw-v09-template-stack">
            {QUEST_TEMPLATES.map((tpl) => {
              const selected = !customQuestOpen && selectedTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  className={`gw-v09-template-row ${selected ? 'is-selected' : ''}`}
                  data-testid={`quest-template-${tpl.id}`}
                  onClick={() => handleSelectTemplate(tpl)}
                >
                  <span className="gw-v09-template-icon" aria-hidden="true">
                    {tpl.icon === 'book' ? (
                      <BookOpen size={15} />
                    ) : tpl.icon === 'math' ? (
                      <Sparkles size={15} />
                    ) : (
                      <Coins size={15} />
                    )}
                  </span>
                  <span className="gw-v09-template-label">
                    {tpl.title} (+{tpl.defaultBounty}c)
                  </span>
                  {selected && <Check size={15} className="text-emerald" />}
                </button>
              );
            })}

            <button
              type="button"
              className={`gw-v09-template-row ${customQuestOpen ? 'is-selected' : ''}`}
              data-testid="quest-create-custom-btn"
              onClick={() => setCustomQuestOpen((v) => !v)}
            >
              <span className="gw-v09-template-icon" aria-hidden="true">
                <Plus size={15} />
              </span>
              <span className="gw-v09-template-label">Create Custom Quest</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Segment: Coins & Ledger (Unified — Mock 33 Center)
  return (
    <div className="gw-v09-stack" data-testid="piggy-coins-ledger-segment">
      {/* Hero Wallet Card */}
      <section className="gw-v09-card gw-v09-wallet-hero" data-testid="piggy-wallet-hero">
        <div className="gw-v09-wallet-top">
          <div className="gw-v09-wallet-balance-wrap">
            <span className="gw-v09-coin-disc" aria-hidden="true">
              <Coins size={18} />
            </span>
            <span className="gw-v09-wallet-num" data-testid="coin-balance">
              {displayedBalance} Coins
            </span>
            <span className="gw-v09-today-pill">+{displayedDailyEarned} today</span>
          </div>

          <button
            type="button"
            className={`icon-pill-toggle ${announceTts ? 'on' : ''}`}
            onClick={() => setAnnounceTts((v) => !v)}
            title="Announce coin awards aloud with piper-tts"
            aria-pressed={announceTts}
            data-testid="piggy-tts-toggle"
          >
            <Volume2 size={12} />
            TTS
          </button>
        </div>

        <div className="gw-v09-wallet-sub">
          {childName}&apos;s Wallet · Level {piggyBank.level} ·{' '}
          {piggyBank.unlockedSlugs.length > 0
            ? `${piggyBank.unlockedSlugs.length} game unlocked`
            : 'Target: 20c for SNES 15m play'}
        </div>
      </section>

      {/* QUICK GRANT COINS 2×2 Squircle Grid */}
      <section className="gw-v09-section" aria-label="Quick Grant Coins">
        <h2 className="gw-v09-section-label">QUICK GRANT COINS</h2>
        <div className="gw-v09-grid-2x2" data-testid="gw-piggy-grant-grid">
          <button
            type="button"
            className="gw-v09-coin-btn"
            disabled={!connected || coinBusy}
            data-testid="piggy-grant-10"
            onClick={() => void handleGrantCoins(10, 'Quick Bonus')}
          >
            <span className="gw-v09-coin-mini">
              <Coins size={14} />
            </span>
            <span>+10 Coins</span>
          </button>

          <button
            type="button"
            className="gw-v09-coin-btn"
            disabled={!connected || coinBusy}
            data-testid="piggy-grant-15"
            onClick={() => void handleGrantCoins(15, 'Chore & Study Bonus')}
          >
            <span className="gw-v09-coin-mini">
              <Coins size={14} />
            </span>
            <span>+15 Coins</span>
          </button>

          <button
            type="button"
            className="gw-v09-coin-btn"
            disabled={!connected || coinBusy}
            data-testid="piggy-grant-25"
            onClick={() => void handleGrantCoins(25, 'Reading & Milestone Bonus')}
          >
            <span className="gw-v09-coin-mini">
              <Coins size={14} />
            </span>
            <span>+25 Coins</span>
          </button>

          <button
            type="button"
            className="gw-v09-coin-btn is-deduct"
            disabled={!connected || coinBusy}
            data-testid="piggy-grant-minus-5"
            onClick={() => void handleGrantCoins(-5, 'Parent Deduction')}
          >
            <span className="gw-v09-coin-mini is-deduct">
              <MinusCircle size={14} />
            </span>
            <span>-5 Coins</span>
          </button>

          <button
            type="button"
            className={`gw-v09-coin-btn is-full-span ${customOpen ? 'is-active' : ''}`}
            aria-expanded={customOpen}
            data-testid="piggy-grant-custom-toggle"
            onClick={() => setCustomOpen((v) => !v)}
          >
            <span className="gw-v09-coin-mini is-voice">
              <Mic size={14} />
            </span>
            <span>Custom + Voice Note</span>
          </button>
        </div>

        {/* Expandable Inline Custom + Voice Note Form */}
        {customOpen && (
          <form
            className="gw-v09-card gw-v09-custom-coin-form"
            onSubmit={(e) => void handleCustomSubmit(e)}
            data-testid="piggy-custom-grant-form"
          >
            <div className="field-grid">
              <label className="field-label">
                Coins (+ grant / − deduct)
                <input
                  type="number"
                  className="field-input"
                  value={customDelta}
                  onChange={(e) => setCustomDelta(e.target.value)}
                  aria-label="Custom coin amount"
                />
              </label>
              <label className="field-label">
                Voice Note / Ledger Label
                <input
                  type="text"
                  className="field-input"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Great job helping set the table!"
                  aria-label="Custom coin note"
                />
              </label>
            </div>
            <div className="gw-v09-inline-actions" style={{ justifyContent: 'space-between' }}>
              <label className="checkbox-row" style={{ fontSize: '0.8rem' }}>
                <input
                  type="checkbox"
                  checked={announceTts}
                  onChange={(e) => setAnnounceTts(e.target.checked)}
                />
                Speak aloud via piper-tts on {childName}&apos;s Mac
              </label>
              <button
                type="submit"
                className="btn btn-emerald"
                style={{ minHeight: 44 }}
                disabled={!connected || coinBusy}
              >
                Send Coins
              </button>
            </div>
          </form>
        )}
      </section>

      {/* UNIFIED TRANSACTION LEDGER Directly Underneath (Mock 33 Center) */}
      <section
        className="gw-v09-section"
        aria-label="Transaction Ledger"
        data-testid="piggy-unified-ledger"
      >
        <h2 className="gw-v09-section-label">TRANSACTION LEDGER</h2>
        <div className="gw-v09-card gw-v09-ledger-card">
          {mergedLedger.length === 0 ? (
            <div className="empty-state" style={{ border: 'none', background: 'transparent' }}>
              No transactions yet. Tap any quick grant above to see it stream live here.
            </div>
          ) : (
            mergedLedger.slice(0, 15).map((entry) => {
              const positive = entry.delta >= 0;
              return (
                <div key={entry.id} className="gw-v09-ledger-row">
                  <span
                    className={`gw-v09-ledger-delta ${positive ? 'is-pos' : 'is-neg'}`}
                  >
                    {positive ? `+${entry.delta}c` : `${entry.delta}c`}
                  </span>
                  <span className="gw-v09-ledger-note" title={entry.note || entry.reasonType}>
                    {entry.note || entry.reasonType}
                  </span>
                  <span className="gw-v09-ledger-time">{formatLedgerTime(entry.createdAt)}</span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
