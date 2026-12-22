import React, { useEffect, useState } from 'react';
import type { CoinLedgerEntry, PiggyBankSegment, PiggyBankStatus } from '@xploreos/shared';
import {
  ArrowRight,
  BookOpen,
  Check,
  Coins,
  Feather,
  Mail,
  Mic,
  Plus,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  adjustCoins,
  sendParentPostcard,
  sendWritingPrompt,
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
            className={`gw-v09-coin-btn ${customOpen ? 'is-active' : ''}`}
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
