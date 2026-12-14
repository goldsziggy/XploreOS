import React, { useEffect, useState } from 'react';
import type {
  ActivePlaySession,
  CoinLedgerEntry,
  PiggyBankStatus,
  SystemPolicies,
} from '@xploreos/shared';
import {
  Clock,
  Coins,
  Feather,
  MailPlus,
  Play,
  ShieldCheck,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  adjustCoins,
  resumePausedPlay,
  sendParentPostcard,
  sendWritingPrompt,
  updatePolicies,
} from '../api';

export interface ToastSender {
  (kind: 'success' | 'error' | 'info', message: string): void;
}

interface PiggyBankCardProps {
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  frozenSession: ActivePlaySession | null;
  policies: SystemPolicies;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function formatShortTime(isoOrNum: string): string {
  const date = new Date(isoOrNum);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function GoldenPiggySvg() {
  return (
    <svg viewBox="0 0 110 92" width="76" height="66" aria-hidden="true">
      <defs>
        <radialGradient id="pigBody" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#FFF2B8" />
          <stop offset="48%" stopColor="#F5BC56" />
          <stop offset="100%" stopColor="#C97B1E" />
        </radialGradient>
        <linearGradient id="coinGold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFF7C4" />
          <stop offset="100%" stopColor="#E09B22" />
        </linearGradient>
      </defs>
      {/* Curly tail */}
      <path
        d="M19 46 C9 42, 9 30, 17 31 C22 32, 20 39, 15 39"
        fill="none"
        stroke="#B96E18"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      {/* Legs */}
      <rect x="30" y="67" width="13" height="17" rx="6" fill="#C97B1E" stroke="#7A420A" strokeWidth="2.5" />
      <rect x="64" y="67" width="13" height="17" rx="6" fill="#C97B1E" stroke="#7A420A" strokeWidth="2.5" />
      {/* Back Ear */}
      <path d="M62 20 L74 10 L76 26 Z" fill="#E39D34" stroke="#7A420A" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Main Body */}
      <ellipse cx="55" cy="48" rx="35" ry="28" fill="url(#pigBody)" stroke="#7A420A" strokeWidth="3" />
      {/* Coin Slot */}
      <rect x="44" y="23" width="20" height="5" rx="2.5" fill="#6F3C0A" />
      {/* Dropping Coin */}
      <circle cx="54" cy="14" r="9.5" fill="url(#coinGold)" stroke="#8B530E" strokeWidth="2.2" />
      <text x="54" y="18" textAnchor="middle" fontSize="11" fontWeight="900" fill="#7A420A">
        ★
      </text>
      {/* Front Ear */}
      <path d="M68 23 L83 14 L82 32 Z" fill="#F2B64D" stroke="#7A420A" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Snout */}
      <ellipse cx="91" cy="51" rx="10" ry="12" fill="#F8C86A" stroke="#7A420A" strokeWidth="2.8" />
      <ellipse cx="89" cy="49" rx="2" ry="3.2" fill="#7A420A" />
      <ellipse cx="94" cy="49" rx="2" ry="3.2" fill="#7A420A" />
      {/* Eye & Smile */}
      <circle cx="74" cy="43" r="3.4" fill="#4A2706" />
      <circle cx="75.2" cy="41.8" r="1.2" fill="#FFFFFF" />
      <ellipse cx="70" cy="53" rx="4.5" ry="2.6" fill="#E8845B" opacity="0.55" />
      <path d="M77 56 Q81 60 85 57" fill="none" stroke="#7A420A" strokeWidth="2.2" strokeLinecap="round" />
      {/* Specular shine */}
      <ellipse cx="42" cy="36" rx="9" ry="4.5" transform="rotate(-18 42 36)" fill="#FFFFFF" opacity="0.45" />
    </svg>
  );
}

export const PiggyBankCard: React.FC<PiggyBankCardProps> = ({
  balance,
  piggyBank,
  ledger,
  frozenSession,
  policies,
  onRefresh,
  onToast,
}) => {
  const [announceTts, setAnnounceTts] = useState(true);
  const [customDelta, setCustomDelta] = useState('10');
  const [customNote, setCustomNote] = useState('');
  const [coinBusy, setCoinBusy] = useState(false);

  const [bonusMinutes, setBonusMinutes] = useState(15);
  const [resumeBusy, setResumeBusy] = useState(false);

  // Policies form state (guarded by dirty flag against 4s polling overwrite)
  const [policyForm, setPolicyForm] = useState<SystemPolicies>(policies);
  const [policyDirty, setPolicyDirty] = useState(false);
  const [policyBusy, setPolicyBusy] = useState(false);

  useEffect(() => {
    if (!policyDirty) {
      setPolicyForm(policies);
    }
  }, [policies, policyDirty]);

  // Quest Postcard vs Writing Prompt sender
  const [questMode, setQuestMode] = useState<'postcard' | 'writing-prompt'>('postcard');
  const [fromPersonaName, setFromPersonaName] = useState('Mom & Dad');
  const [postcardSubject, setPostcardSubject] = useState('Weekend Explorer Quest!');
  const [postcardMessage, setPostcardMessage] = useState(
    'Put away your LEGO bricks and tidy your desk to claim a special Magic Coin bounty!'
  );
  const [postcardReward, setPostcardReward] = useState('15');

  const [promptTitle, setPromptTitle] = useState('The Time-Traveling Treehouse');
  const [promptBody, setPromptBody] = useState(
    'Write 3 sentences about what happens when your treehouse visits a silly dinosaur bakery!'
  );
  const [promptReward, setPromptReward] = useState('15');
  const [questBusy, setQuestBusy] = useState(false);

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
      });
      await onRefresh();
      onToast(
        'success',
        `${delta > 0 ? '+' : ''}${Math.trunc(delta)} Magic Coins applied${announceTts ? ' (TTS announced)' : ''}.`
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
    await handleAdjustCoins(parsed, customNote || 'Custom Parent Reward');
    setCustomNote('');
  };

  const handleResumePlay = async () => {
    setResumeBusy(true);
    try {
      await resumePausedPlay(bonusMinutes);
      await onRefresh();
      onToast('success', `Sent SIGCONT resume (+${bonusMinutes} min play window).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Resume failed');
    } finally {
      setResumeBusy(false);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyBusy(true);
    try {
      await updatePolicies(policyForm);
      setPolicyDirty(false);
      await onRefresh();
      onToast('success', 'System policies saved & pushed to desktop.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save policies');
    } finally {
      setPolicyBusy(false);
    }
  };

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
        });
        onToast('success', `Quest postcard from ${fromPersonaName || 'Parent'} delivered to Clubhouse Mail!`);
      } else {
        if (!promptTitle.trim() || !promptBody.trim()) {
          onToast('error', 'Story prompt title and text are required.');
          return;
        }
        await sendWritingPrompt({
          title: promptTitle.trim(),
          prompt: promptBody.trim(),
          rewardCoins: Math.max(0, Number.parseInt(promptReward, 10) || 0),
        });
        onToast('success', 'Story Writer prompt sent live to desktop!');
      }
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to send quest');
    } finally {
      setQuestBusy(false);
    }
  };

  const minutesLeft =
    frozenSession && frozenSession.expiresAtMs > Date.now()
      ? Math.max(0, Math.ceil((frozenSession.expiresAtMs - Date.now()) / 60000))
      : 0;

  return (
    <section className="control-card" aria-label="Piggy Bank, Screen Time and Quest Sender">
      <div className="card-plaque">
        <h2>PIGGY BANK &amp; TIME</h2>
      </div>

      {/* Live Magic Coin Balance Hero */}
      <div className="piggy-hero">
        <div className="piggy-svg-wrap">
          <GoldenPiggySvg />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="coin-counter-box">
            <div className="coin-counter-num" data-testid="coin-balance">
              {balance}
            </div>
            <div className="coin-counter-label">MAGIC COINS</div>
          </div>
          <div className="piggy-meta-row">
            <span className="mini-stat-pill">
              <Sparkles size={12} /> +{piggyBank.dailyEarned} today
            </span>
            <span className="mini-stat-pill">Lvl {piggyBank.level}</span>
            {piggyBank.unlockedSlugs.length > 0 && (
              <span className="mini-stat-pill">{piggyBank.unlockedSlugs.length} unlocked</span>
            )}
          </div>
        </div>
      </div>

      {/* 1-Click Rewards & Custom Adjustment */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Coins size={15} /> Instant Coin Controls
          </h3>
          <label className="checkbox-row" style={{ fontSize: '0.73rem' }}>
            <input
              type="checkbox"
              checked={announceTts}
              onChange={(e) => setAnnounceTts(e.target.checked)}
            />
            <Volume2 size={13} />
            Announce on Screen with TTS
          </label>
        </div>

        <div className="quick-bonus-grid" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            disabled={coinBusy}
            onClick={() => handleAdjustCoins(15, 'Chore Bonus')}
          >
            +15 Chore Bonus
          </button>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            disabled={coinBusy}
            onClick={() => handleAdjustCoins(25, 'Reading Bonus')}
          >
            +25 Reading Bonus
          </button>
          <button
            type="button"
            className="btn btn-crimson btn-sm"
            disabled={coinBusy}
            onClick={() => handleAdjustCoins(-10, 'Parent Deduction')}
          >
            -10 Deduct
          </button>
        </div>

        <form onSubmit={handleCustomCoinSubmit} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input
            type="number"
            className="field-input"
            style={{ width: 78, flexShrink: 0 }}
            value={customDelta}
            onChange={(e) => setCustomDelta(e.target.value)}
            aria-label="Custom coin delta"
            placeholder="+10"
          />
          <input
            type="text"
            className="field-input"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            aria-label="Custom adjustment note"
            placeholder="Custom note (e.g. Practiced piano!)"
          />
          <button type="submit" className="btn btn-cream btn-sm" disabled={coinBusy}>
            Apply
          </button>
        </form>

        {/* Recent coin_ledger */}
        <div style={{ marginTop: 10 }}>
          <div
            style={{
              fontSize: '0.71rem',
              fontWeight: 900,
              textTransform: 'uppercase',
              color: 'var(--ink-muted)',
              marginBottom: 5,
            }}
          >
            Recent Coin Ledger ({ledger.length})
          </div>
          {ledger.length === 0 ? (
            <div className="empty-state" style={{ padding: '9px' }}>
              No ledger activity recorded yet.
            </div>
          ) : (
            <div className="ledger-list">
              {ledger.slice(0, 8).map((entry) => (
                <div className="ledger-item" key={entry.id}>
                  <span className={`ledger-delta ${entry.delta >= 0 ? 'pos' : 'neg'}`}>
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontWeight: 800,
                    }}
                    title={entry.note || entry.reasonType}
                  >
                    {entry.note || entry.reasonType}
                  </span>
                  <span style={{ color: 'var(--ink-muted)', fontSize: '0.7rem', flexShrink: 0 }}>
                    {formatShortTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SIGCONT Resume Paused Game */}
      <div className={frozenSession?.frozen ? 'frozen-banner' : 'sub-panel'}>
        <div className="sub-panel-header" style={{ marginBottom: 6 }}>
          <h3 className="sub-panel-title">
            <Clock size={15} /> Play Session &amp; SIGCONT
          </h3>
          {frozenSession?.frozen ? (
            <span className="status-pill status-quarantined">PAUSED (SIGSTOP)</span>
          ) : frozenSession ? (
            <span className="tier-pill tier-learn">ACTIVE · {minutesLeft}m left</span>
          ) : (
            <span className="runner-badge">IDLE</span>
          )}
        </div>

        <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 8 }}>
          {frozenSession?.frozen
            ? `"${frozenSession.appTitle}" is gently frozen on screen. Send SIGCONT to grant bonus minutes without losing progress.`
            : frozenSession
              ? `Playing "${frozenSession.appTitle}" (PID ${frozenSession.pid}). You can extend or resume anytime.`
              : 'No game is paused right now. You can still issue SIGCONT to clear a lock screen and grant bonus time.'}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            className="field-select"
            style={{ width: 108, flexShrink: 0 }}
            value={bonusMinutes}
            onChange={(e) => setBonusMinutes(Number(e.target.value))}
            aria-label="Bonus minutes"
          >
            <option value={5}>+5 min</option>
            <option value={10}>+10 min</option>
            <option value={15}>+15 min</option>
            <option value={30}>+30 min</option>
          </select>
          <button
            type="button"
            className={`btn ${frozenSession?.frozen ? 'btn-emerald' : 'btn-gold'} btn-block`}
            disabled={resumeBusy}
            onClick={handleResumePlay}
          >
            <Play size={15} />
            RESUME PAUSED GAME (SIGCONT)
          </button>
        </div>
      </div>

      {/* Policies Form */}
      <form className="sub-panel" onSubmit={handleSavePolicies}>
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Sliders size={15} /> Bedtime, Volume &amp; Screen Limits
          </h3>
          {policyDirty && <span className="runner-badge">Unsaved</span>}
        </div>

        <div className="field-grid" style={{ marginBottom: 9 }}>
          <label className="field-label">
            Bedtime Start
            <input
              type="time"
              className="field-input"
              value={policyForm.bedtimeStart}
              onChange={(e) => {
                setPolicyDirty(true);
                setPolicyForm((p) => ({ ...p, bedtimeStart: e.target.value }));
              }}
            />
          </label>
          <label className="field-label">
            Bedtime End
            <input
              type="time"
              className="field-input"
              value={policyForm.bedtimeEnd}
              onChange={(e) => {
                setPolicyDirty(true);
                setPolicyForm((p) => ({ ...p, bedtimeEnd: e.target.value }));
              }}
            />
          </label>
        </div>

        <label className="field-label" style={{ marginBottom: 8 }}>
          <span>
            Max Volume Ceiling: <strong>{policyForm.maxVolumePercent}%</strong>
          </span>
          <input
            type="range"
            className="range-slider"
            min={0}
            max={100}
            step={5}
            value={policyForm.maxVolumePercent}
            onChange={(e) => {
              setPolicyDirty(true);
              setPolicyForm((p) => ({ ...p, maxVolumePercent: Number(e.target.value) }));
            }}
          />
        </label>

        <label className="field-label" style={{ marginBottom: 10 }}>
          <span>
            Daily Screen Time Limit: <strong>{policyForm.dailyScreenLimitMinutes} min</strong>
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="range"
              className="range-slider"
              min={15}
              max={360}
              step={5}
              value={policyForm.dailyScreenLimitMinutes}
              onChange={(e) => {
                setPolicyDirty(true);
                setPolicyForm((p) => ({ ...p, dailyScreenLimitMinutes: Number(e.target.value) }));
              }}
            />
            <input
              type="number"
              className="field-input"
              style={{ width: 72, flexShrink: 0 }}
              min={10}
              max={480}
              value={policyForm.dailyScreenLimitMinutes}
              onChange={(e) => {
                setPolicyDirty(true);
                setPolicyForm((p) => ({
                  ...p,
                  dailyScreenLimitMinutes: Math.max(10, Math.min(480, Number(e.target.value) || 60)),
                }));
              }}
            />
          </div>
        </label>

        <button type="submit" className="btn btn-cream btn-sm btn-block" disabled={policyBusy}>
          <ShieldCheck size={14} />
          {policyBusy ? 'Saving Policies...' : 'Save Policies'}
        </button>
      </form>

      {/* Send Quest Postcard / Story Writer Prompt */}
      <form className="sub-panel" onSubmit={handleSendQuest}>
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            {questMode === 'postcard' ? <MailPlus size={15} /> : <Feather size={15} />}
            Quest &amp; Prompt Sender
          </h3>
        </div>

        <div className="tab-strip" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={questMode === 'postcard'}
            className={`tab-btn ${questMode === 'postcard' ? 'active' : ''}`}
            onClick={() => setQuestMode('postcard')}
          >
            <MailPlus size={13} /> Quest Postcard
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={questMode === 'writing-prompt'}
            className={`tab-btn ${questMode === 'writing-prompt' ? 'active' : ''}`}
            onClick={() => setQuestMode('writing-prompt')}
          >
            <Feather size={13} /> Writing Prompt
          </button>
        </div>

        {questMode === 'postcard' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="field-grid">
              <label className="field-label">
                From Persona
                <input
                  type="text"
                  className="field-input"
                  value={fromPersonaName}
                  onChange={(e) => setFromPersonaName(e.target.value)}
                  placeholder="Grandma / Mom & Dad"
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
                placeholder="Quest title"
              />
            </label>
            <label className="field-label">
              Postcard Message
              <textarea
                className="field-textarea"
                value={postcardMessage}
                onChange={(e) => setPostcardMessage(e.target.value)}
                placeholder="Write a warm quest note..."
              />
            </label>
            <button type="submit" className="btn btn-gold btn-block" disabled={questBusy}>
              <MailPlus size={15} />
              {questBusy ? 'Sending Postcard...' : 'Send Quest Postcard'}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="field-grid">
              <label className="field-label">
                Story Title
                <input
                  type="text"
                  className="field-input"
                  value={promptTitle}
                  onChange={(e) => setPromptTitle(e.target.value)}
                  placeholder="Adventure prompt title"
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
                placeholder="Describe a fun creative writing idea..."
              />
            </label>
            <button type="submit" className="btn btn-gold btn-block" disabled={questBusy}>
              <Feather size={15} />
              {questBusy ? 'Sending Prompt...' : 'Send Story Writer Prompt'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
};
