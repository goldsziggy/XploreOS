import React from 'react';
import {
  REWARD_STORE_CATEGORIES,
  REWARD_STORE_CATEGORY_META,
  REWARD_STORE_ICONS,
  REWARD_STORE_QUICK_PRESETS,
  type RewardStoreCategory,
} from '@xploreos/shared';
import {
  Check,
  Coins,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Ticket,
  Trash2,
} from 'lucide-react';
import {
  formatShortTime,
} from './helpers';
import { useParentMode } from './ParentModeContext';

export const EconomyStorePanel: React.FC = () => {
  const {
    child,
    storeItems,
    storeRedemptions,
    storeBusy,
    newStoreTitle,
    setNewStoreTitle,
    newStoreDesc,
    setNewStoreDesc,
    newStorePrice,
    setNewStorePrice,
    newStoreCategory,
    setNewStoreCategory,
    newStoreIcon,
    setNewStoreIcon,
    editingStoreId,
    setEditingStoreId,
    editStoreTitle,
    setEditStoreTitle,
    editStoreDesc,
    setEditStoreDesc,
    editStorePrice,
    setEditStorePrice,
    editStoreCategory,
    setEditStoreCategory,
    editStoreIcon,
    setEditStoreIcon,
    handleCreateStoreItem,
    handleSaveEditStoreItem,
    handleToggleStoreItemActive,
    handleDeleteStoreItem,
    handleResolveStoreRedemption,
  } = useParentMode();

  if (!child) return null;

  return (
                <div data-testid="pm-reward-store" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Pending Kids' Tickets */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">
                      Claimed Reward Tickets ({storeRedemptions.filter((r) => r.status === 'pending').length})
                    </div>
                    {storeRedemptions.filter((r) => r.status === 'pending').length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No pending reward tickets right now. When kids buy a toy, shopping trip, or outing in the Reward Store, their ticket shows up here.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {storeRedemptions
                          .filter((r) => r.status === 'pending')
                          .map((r) => (
                            <div
                              key={r.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '10px 12px',
                                borderRadius: 12,
                                border: '1px solid rgba(245, 158, 11, 0.45)',
                                background: 'rgba(245, 158, 11, 0.08)',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 22 }}>{r.itemIcon}</span>
                                <div>
                                  <div style={{ fontWeight: 750, fontSize: 14 }}>
                                    {r.itemTitle} <span style={{ color: '#F59E0B' }}>({r.priceCoins}c)</span>
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    <Ticket size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                                    {r.childName} · {formatShortTime(r.createdAt)}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn xploreos-pill-green"
                                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                                  disabled={storeBusy}
                                  onClick={() => void handleResolveStoreRedemption(r, 'fulfill')}
                                >
                                  <Check size={12} /> Fulfilled
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12, color: '#FB7185' }}
                                  disabled={storeBusy}
                                  onClick={() => void handleResolveStoreRedemption(r, 'refund')}
                                >
                                  <RotateCcw size={12} /> Refund
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Add Custom Store Reward */}
                  <form className="pm-subcard" style={{ gap: 10 }} onSubmit={(ev) => void handleCreateStoreItem(ev)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ShoppingBag size={16} color="#F59E0B" />
                      <div className="pm-section-kicker" style={{ margin: 0 }}>
                        Add Custom Real-World Reward
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {REWARD_STORE_QUICK_PRESETS.map((preset) => (
                        <button
                          key={preset.title}
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            setNewStoreTitle(preset.title);
                            setNewStoreDesc(preset.description);
                            setNewStorePrice(String(preset.priceCoins));
                            setNewStoreCategory(preset.category);
                            setNewStoreIcon(preset.icon);
                          }}
                        >
                          <span>{preset.icon}</span>
                          <span>{preset.title}</span>
                          <span style={{ opacity: 0.72 }}>{preset.priceCoins}c</span>
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        className="pm-input"
                        style={{ flex: '2 1 200px' }}
                        value={newStoreTitle}
                        onChange={(ev) => setNewStoreTitle(ev.target.value)}
                        placeholder="Reward name (e.g. Trip to Chuck E. Cheese, Go Shopping)"
                        maxLength={80}
                      />
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        className="pm-input"
                        style={{ width: 120 }}
                        value={newStorePrice}
                        onChange={(ev) => setNewStorePrice(ev.target.value)}
                        aria-label="Reward price in coins"
                      />
                      <select
                        className="pm-input"
                        style={{ width: 160 }}
                        value={newStoreCategory}
                        onChange={(ev) => setNewStoreCategory(ev.target.value as RewardStoreCategory)}
                      >
                        {REWARD_STORE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {REWARD_STORE_CATEGORY_META[cat].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <input
                      className="pm-input"
                      value={newStoreDesc}
                      onChange={(ev) => setNewStoreDesc(ev.target.value)}
                      placeholder="Short note (optional, e.g. Pick out a real-world toy on Saturday!)"
                      maxLength={240}
                    />

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {REWARD_STORE_ICONS.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          className={`xploreos-pill-btn ${newStoreIcon === ic ? 'xploreos-pill-green' : ''}`}
                          style={{ minHeight: 34, minWidth: 36, padding: '4px 8px', fontSize: 16, justifyContent: 'center' }}
                          onClick={() => setNewStoreIcon(ic)}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      data-testid="pm-store-add-btn"
                      disabled={storeBusy || !newStoreTitle.trim()}
                      className="xploreos-pill-btn xploreos-pill-green"
                      style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 42 }}
                    >
                      <Plus size={15} />
                      {storeBusy ? 'Adding…' : 'Add to Kid Reward Store'}
                    </button>
                  </form>

                  {/* Store Catalog */}
                  <div className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Kid Store Catalog ({storeItems.length})</div>
                    {storeItems.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No store items yet. Add real-world toys or outings above!
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {storeItems.map((item) => {
                          if (editingStoreId === item.id) {
                            return (
                              <div
                                key={item.id}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                  <input
                                    className="pm-input"
                                    style={{ flex: '2 1 180px' }}
                                    value={editStoreTitle}
                                    onChange={(ev) => setEditStoreTitle(ev.target.value)}
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    max={100000}
                                    className="pm-input"
                                    style={{ width: 110 }}
                                    value={editStorePrice}
                                    onChange={(ev) => setEditStorePrice(ev.target.value)}
                                  />
                                  <select
                                    className="pm-input"
                                    value={editStoreCategory}
                                    onChange={(ev) => setEditStoreCategory(ev.target.value as RewardStoreCategory)}
                                  >
                                    {REWARD_STORE_CATEGORIES.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {REWARD_STORE_CATEGORY_META[cat].label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <input
                                  className="pm-input"
                                  value={editStoreDesc}
                                  onChange={(ev) => setEditStoreDesc(ev.target.value)}
                                  placeholder="Description"
                                />
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  {REWARD_STORE_ICONS.map((ic) => (
                                    <button
                                      key={ic}
                                      type="button"
                                      className={`xploreos-pill-btn ${editStoreIcon === ic ? 'xploreos-pill-green' : ''}`}
                                      style={{ minHeight: 30, minWidth: 32, padding: '2px 6px', fontSize: 15 }}
                                      onClick={() => setEditStoreIcon(ic)}
                                    >
                                      {ic}
                                    </button>
                                  ))}
                                </div>
                                <div style={{ display: 'flex', gap: 8 }}>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn xploreos-pill-green"
                                    disabled={storeBusy}
                                    onClick={() => void handleSaveEditStoreItem(item.id)}
                                  >
                                    <Check size={13} /> Save
                                  </button>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn"
                                    onClick={() => setEditingStoreId(null)}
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
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '9px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                opacity: item.active ? 1 : 0.6,
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 22 }}>{item.icon}</span>
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                                    {item.title}{' '}
                                    <span style={{ color: '#F59E0B', fontWeight: 750 }}>· {item.priceCoins} Coins</span>
                                    {!item.active ? (
                                      <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.7 }}>(Hidden)</span>
                                    ) : null}
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {REWARD_STORE_CATEGORY_META[item.category].shortLabel}
                                    {item.description ? ` · ${item.description}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px' }}
                                  disabled={storeBusy}
                                  title={item.active ? 'Hide item' : 'Show item'}
                                  onClick={() => void handleToggleStoreItemActive(item)}
                                >
                                  {item.active ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px' }}
                                  disabled={storeBusy}
                                  title="Edit item"
                                  onClick={() => {
                                    setEditingStoreId(item.id);
                                    setEditStoreTitle(item.title);
                                    setEditStoreDesc(item.description);
                                    setEditStorePrice(String(item.priceCoins));
                                    setEditStoreCategory(item.category);
                                    setEditStoreIcon(item.icon);
                                  }}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px', color: '#FB7185' }}
                                  disabled={storeBusy}
                                  title="Delete item"
                                  onClick={() => void handleDeleteStoreItem(item)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
  );
};
