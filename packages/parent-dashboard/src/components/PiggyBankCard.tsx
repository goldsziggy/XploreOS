import React, { useState } from 'react';
import type {
  ActivePlaySession,
  CoinLedgerEntry,
  PiggyBankStatus,
} from '@xploreos/shared';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Coins,
  Feather,
  History,
  MailPlus,
  MinusCircle,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  adjustCoins,
  resumePausedPlay,
  sendParentPostcard,
  sendWritingPrompt,
} from '../api';

export interface ToastSender {
  (kind: 'success' | 'error' | 'info', message: string): void;
}

interface PiggyBankCardProps {
  profileId?: string;
  childName?: string;
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  frozenSession: ActivePlaySession | null;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function formatShortTime(isoOrNum: string): string {
  const date = new Date(isoOrNum);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const PiggyBankCard: React.FC<PiggyBankCardProps> = ({
  profileId,
  childName,
  balance,
  piggyBank,
  ledger,
  frozenSession,
  onRefresh,
  onToast,
}) => {
  const [announceTts, setAnnounceTts] = useState(true);
  const [showLedger, setShowLedger] = useState(false);
  const [customDelta, setCustomDelta] = useState('10');
  const [customNote, setCustomNote] = useState('');
  const [coinBusy, setCoinBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);

  const handleAdjustCoins = async (delta: number, note: string) => {
    if (!Number.isFinite(delta) || delta === 0) {
      onToast('error', 'Enter a non-zero coin amount.');
      return;
    }
    setCoinBusy(true);
    try {
      await adjustCoins({
        delta: Math.trunc(delta),
        note: note.trim() || (delta > 0 ? 'Parent Bonus' : 'Parent Deduction'),
        announceOnScreenTts: announceTts,
        profileId: profileId || undefined,
      });
      await onRefresh();
      onToast(
        'success',
        `${delta > 0 ? '+' : ''}${Math.trunc(delta)} Coins applied${childName ? ` to ${childName}` : ''}${announceTts ? ' (TTS)' : ''}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Coin update failed');
    } finally {
      setCoinBusy(false);
    }
  };

  const handleCustomCoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(customDelta, 10);
    await handleAdjustCoins(parsed, customNote || 'Custom Adjustment');
    setCustomNote('');
  };

  const handleResumePlay = async () => {
    setResumeBusy(true);
    try {
      await resumePausedPlay(15);
      await onRefresh();
      onToast('success', 'Sent SIGCONT resume (+15m play window).');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'SIGCONT resume failed');
    } finally {
      setResumeBusy(false);
    }
  };

  const minutesLeft =
    frozenSession && frozenSession.expiresAtMs > Date.now()
      ? Math.max(0, Math.ceil((frozenSession.expiresAtMs - Date.now()) / 60000))
      : 0;

  return (
    <section className="panel-card bento-card" aria-label="Earned Play Ledger">
      <div className="panel-head compact-head">
        <div className="panel-title-group">
          <Coins size={16} className="panel-icon icon-amber" />
          <h2 className="panel-title">Earned Play Ledger</h2>
        </div>

        <button
          type="button"
          className={`icon-pill-toggle ${announceTts ? 'on' : ''}`}
          onClick={() => setAnnounceTts((v) => !v)}
          title="Announce coin awards on device with TTS"
          aria-pressed={announceTts}
        >
          <Volume2 size={12} />
          TTS
        </button>
      </div>

      {/* Big Amber Hero Balance (Mock 17) */}
      <div className="ledger-hero">
        <div className="ledger-balance-row">
          <span className="ledger-balance-num" data-testid="coin-balance">
            {balance} Coins
          </span>
        </div>
        <div className="ledger-subline">
          <span>Lvl {piggyBank.level}</span>
          <span>·</span>
          <span className="text-amber">+{piggyBank.dailyEarned} Coins today</span>
          {piggyBank.unlockedSlugs.length > 0 && (
            <>
              <span>·</span>
              <span>{piggyBank.unlockedSlugs.length} unlocked</span>
            </>
          )}
        </div>
      </div>

      {/* 2-Column Tap-to-Grant Squircle Boxes */}
      <div className="gw-quick-grid" data-testid="gw-piggy-grant-grid">
        <button
          type="button"
          className="gw-box-btn"
          disabled={coinBusy}
          data-testid="piggy-grant-chore"
          onClick={() => void handleAdjustCoins(15, 'Chore Bonus')}
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Chore</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-emerald" aria-hidden="true">
              <Sparkles size={16} />
            </span>
            <span className="gw-tile-status tone-ok">+15</span>
          </div>
        </button>

        <button
          type="button"
          className="gw-box-btn"
          disabled={coinBusy}
          data-testid="piggy-grant-reading"
          onClick={() => void handleAdjustCoins(25, 'Reading Bonus')}
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Reading</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-amber" aria-hidden="true">
              <BookOpen size={16} />
            </span>
            <span className="gw-tile-status tone-ok">+25</span>
          </div>
        </button>

        <button
          type="button"
          className="gw-box-btn"
          disabled={coinBusy}
          data-testid="piggy-grant-bonus"
          onClick={() => void handleAdjustCoins(10, 'Custom Bonus')}
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Quick Bonus</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-amber" aria-hidden="true">
              <Coins size={16} />
            </span>
            <span className="gw-tile-status tone-ok">+10</span>
          </div>
        </button>

        <button
          type="button"
          className="gw-box-btn"
          disabled={coinBusy}
          data-testid="piggy-grant-deduct-5"
          onClick={() => void handleAdjustCoins(-5, 'Parent Deduction')}
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Deduct</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-rose" aria-hidden="true">
              <MinusCircle size={16} />
            </span>
            <span className="gw-tile-status tone-danger">-5</span>
          </div>
        </button>

        <button
          type="button"
          className="gw-box-btn"
          disabled={coinBusy}
          data-testid="piggy-grant-deduct"
          onClick={() => void handleAdjustCoins(-10, 'Parent Deduction')}
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Deduct</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-rose" aria-hidden="true">
              <MinusCircle size={16} />
            </span>
            <span className="gw-tile-status tone-danger">-10</span>
          </div>
        </button>
      </div>

      {/* Custom Coin Adjustment Box */}
      <form onSubmit={handleCustomCoinSubmit} className="sub-panel gw-custom-grant-box">
        <div className="inset-metric-label">CUSTOM AMOUNT</div>
        <div className="gw-custom-grant-form">
          <input
            type="number"
            className="field-input field-input-sm gw-custom-delta-input"
            value={customDelta}
            onChange={(e) => setCustomDelta(e.target.value)}
            aria-label="Custom coin delta"
            placeholder="+/-"
          />
          <input
            type="text"
            className="field-input field-input-sm gw-custom-note-input"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            aria-label="Custom adjustment note"
            placeholder="Reason (or negative to deduct)"
          />
          <button type="submit" className="btn btn-emerald btn-sm" disabled={coinBusy}>
            Apply
          </button>
        </div>
      </form>

      {/* Expandable Ledger Feed */}
      <div className="ledger-history-toggle">
        <button
          type="button"
          className="link-btn muted-link"
          onClick={() => setShowLedger((v) => !v)}
        >
          <History size={12} />
          Recent Ledger ({ledger.length})
          {showLedger ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
        {frozenSession && (
          <span className={`pill-badge ${frozenSession.frozen ? 'pill-amber' : 'pill-emerald'}`}>
            {frozenSession.frozen ? `SIGSTOP: ${frozenSession.appTitle}` : `${minutesLeft}m left`}
          </span>
        )}
      </div>

      {showLedger && (
        <div className="ledger-mini-list">
          {ledger.length === 0 ? (
            <div className="muted-text" style={{ fontSize: '0.75rem' }}>
              No coin entries yet.
            </div>
          ) : (
            ledger.slice(0, 6).map((entry) => (
              <div className="ledger-mini-row" key={entry.id}>
                <span className={`mono-value ${entry.delta >= 0 ? 'text-emerald' : 'text-crimson'}`}>
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
                <span className="ledger-mini-note" title={entry.note || entry.reasonType}>
                  {entry.note || entry.reasonType}
                </span>
                <span className="muted-text mono-value" style={{ fontSize: '0.7rem' }}>
                  {formatShortTime(entry.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Full-Width Amber Resume CTA Matching Mock 17 */}
      <div style={{ marginTop: 'auto', paddingTop: 12 }}>
        <button
          type="button"
          className="btn btn-amber-solid btn-block"
          disabled={resumeBusy}
          onClick={() => void handleResumePlay()}
          data-testid="resume-sigcont-btn"
        >
          <Play size={14} />
          {resumeBusy
            ? 'Sending SIGCONT...'
            : frozenSession?.frozen
              ? `Resume ${frozenSession.appTitle} · SIGCONT`
              : 'Resume Paused App · SIGCONT'}
        </button>
      </div>
    </section>
  );
};

/* ============================================================================
 * Quest Postcard & Story Writer Prompt Sender (Hosted on Tab 4 Mail Quarantine)
 * ============================================================================ */

interface QuestSenderCardProps {
  profileId?: string;
  childName?: string;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const QuestSenderCard: React.FC<QuestSenderCardProps> = ({
  profileId,
  childName,
  onRefresh,
  onToast,
}) => {
  const [questMode, setQuestMode] = useState<'postcard' | 'writing-prompt'>('postcard');
  const [fromPersonaName, setFromPersonaName] = useState('Mom & Dad');
  const [postcardSubject, setPostcardSubject] = useState('Weekend Explorer Quest!');
  const [postcardMessage, setPostcardMessage] = useState(
    'Put away your LEGO bricks and tidy your desk to claim a special Coin bounty!'
  );
  const [postcardReward, setPostcardReward] = useState('15');

  const [promptTitle, setPromptTitle] = useState('The Time-Traveling Treehouse');
  const [promptBody, setPromptBody] = useState(
    'Write 3 sentences about what happens when your treehouse visits a silly dinosaur bakery!'
  );
  const [promptReward, setPromptReward] = useState('15');
  const [questBusy, setQuestBusy] = useState(false);

  const handleSendQuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuestBusy(true);
    try {
      if (questMode === 'postcard') {
        if (!postcardSubject.trim() || !postcardMessage.trim()) {
          onToast('error', 'Subject and postcard message are required.');
          return;
        }
        await sendParentPostcard({
          fromPersonaName: fromPersonaName.trim() || 'Parent',
          subject: postcardSubject.trim(),
          messageText: postcardMessage.trim(),
          rewardCoins: Math.max(0, Number.parseInt(postcardReward, 10) || 0),
          profileId,
        });
        onToast('success', `Quest postcard sent to ${childName || 'active explorer'}!`);
      } else {
        if (!promptTitle.trim() || !promptBody.trim()) {
          onToast('error', 'Story prompt title and text are required.');
          return;
        }
        await sendWritingPrompt({
          title: promptTitle.trim(),
          prompt: promptBody.trim(),
          rewardCoins: Math.max(0, Number.parseInt(promptReward, 10) || 0),
          profileId,
        });
        onToast('success', 'Story Writer prompt delivered live to desktop!');
      }
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to send quest');
    } finally {
      setQuestBusy(false);
    }
  };

  return (
    <form className="panel-card" onSubmit={handleSendQuest} aria-label="Quest Postcard and Prompt Sender">
      <div className="panel-head">
        <div className="panel-title-group">
          {questMode === 'postcard' ? (
            <MailPlus size={17} className="panel-icon" />
          ) : (
            <Feather size={17} className="panel-icon" />
          )}
          <div>
            <h2 className="panel-title">Quest Postcard &amp; Writing Prompt</h2>
            <p className="panel-subtitle">
              Deliver direct coin bounties to {childName || 'the selected explorer'}
            </p>
          </div>
        </div>
      </div>

      <div className="segmented-tabs" role="tablist" style={{ marginBottom: 12 }}>
        <button
          type="button"
          role="tab"
          aria-selected={questMode === 'postcard'}
          className={`seg-tab-btn ${questMode === 'postcard' ? 'active' : ''}`}
          onClick={() => setQuestMode('postcard')}
        >
          <MailPlus size={13} /> Quest Postcard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={questMode === 'writing-prompt'}
          className={`seg-tab-btn ${questMode === 'writing-prompt' ? 'active' : ''}`}
          onClick={() => setQuestMode('writing-prompt')}
        >
          <Feather size={13} /> Writing Prompt
        </button>
      </div>

      {questMode === 'postcard' ? (
        <div className="stack-col">
          <div className="field-grid">
            <label className="field-label">
              From Persona
              <input
                type="text"
                className="field-input"
                value={fromPersonaName}
                onChange={(e) => setFromPersonaName(e.target.value)}
                placeholder="Mom & Dad"
              />
            </label>
            <label className="field-label">
              Reward Coins
              <input
                type="number"
                min={0}
                max={200}
                className="field-input"
                value={postcardReward}
                onChange={(e) => setPostcardReward(e.target.value)}
              />
            </label>
          </div>
          <label className="field-label">
            Subject
            <input
              type="text"
              className="field-input"
              value={postcardSubject}
              onChange={(e) => setPostcardSubject(e.target.value)}
            />
          </label>
          <label className="field-label">
            Postcard Message
            <textarea
              className="field-textarea"
              value={postcardMessage}
              onChange={(e) => setPostcardMessage(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-amber-solid btn-block" disabled={questBusy}>
            <MailPlus size={14} />
            {questBusy ? 'Sending Postcard...' : 'Send Quest Postcard'}
          </button>
        </div>
      ) : (
        <div className="stack-col">
          <div className="field-grid">
            <label className="field-label">
              Story Title
              <input
                type="text"
                className="field-input"
                value={promptTitle}
                onChange={(e) => setPromptTitle(e.target.value)}
              />
            </label>
            <label className="field-label">
              Bounty Coins
              <input
                type="number"
                min={0}
                max={200}
                className="field-input"
                value={promptReward}
                onChange={(e) => setPromptReward(e.target.value)}
              />
            </label>
          </div>
          <label className="field-label">
            Story Writer Prompt
            <textarea
              className="field-textarea"
              value={promptBody}
              onChange={(e) => setPromptBody(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-amber-solid btn-block" disabled={questBusy}>
            <Feather size={14} />
            {questBusy ? 'Sending Prompt...' : 'Send Story Writer Prompt'}
          </button>
        </div>
      )}
    </form>
  );
};
