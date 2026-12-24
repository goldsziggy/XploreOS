import React from 'react';
import {
  Plus,
  Send,
} from 'lucide-react';
import {
  QUEST_TEMPLATES,
} from './helpers';
import { useParentMode } from './ParentModeContext';

export const EconomyQuestsPanel: React.FC = () => {
  const {
    selectedQuestId,
    setSelectedQuestId,
    questBountyCoins,
    setQuestBountyCoins,
    customQuestMode,
    setCustomQuestMode,
    customQuestTitle,
    setCustomQuestTitle,
    questBusy,
    child,
    handleSendQuestToDesk,
  } = useParentMode();

  if (!child) return null;

  return (
                <div data-testid="pm-quest-bounties" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-bento-3">
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>1. Choose Prompt or Chore</div>
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>2. Set +{questBountyCoins}c Bounty</div>
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>3. Send Postcard to {child.displayName}</div>
                  </div>

                  {/* Selected Quest Highlight Card */}
                  <div className="pm-subcard" style={{ borderColor: '#10B981', gap: 10 }}>
                    {customQuestMode ? (
                      <input
                        className="pm-input"
                        placeholder="Custom quest title (e.g., Practice piano 15 minutes)"
                        value={customQuestTitle}
                        onChange={(ev) => setCustomQuestTitle(ev.target.value)}
                      />
                    ) : (
                      <>
                        <div style={{ fontSize: 16, fontWeight: 750 }}>
                          {(QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0]).title} (+{questBountyCoins}c)
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {(QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0]).detail}
                        </div>
                      </>
                    )}

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Bounty:</span>
                      {[10, 15, 25, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          className={`xploreos-pill-btn ${questBountyCoins === amt ? 'xploreos-pill-green' : ''}`}
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => setQuestBountyCoins(amt)}
                        >
                          +{amt}c
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="pm-send-quest-btn"
                      disabled={questBusy}
                      className="xploreos-pill-btn xploreos-pill-green"
                      style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                      onClick={() => void handleSendQuestToDesk()}
                    >
                      <Send size={15} />
                      {questBusy ? 'Sending…' : 'Send Quest to Desk'}
                    </button>
                  </div>

                  {/* Quick Templates */}
                  <div className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Quick Templates</div>
                    {QUEST_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className={`pm-box-btn ${!customQuestMode && selectedQuestId === tpl.id ? 'active-ok' : ''}`}
                        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                        onClick={() => {
                          setCustomQuestMode(false);
                          setSelectedQuestId(tpl.id);
                          setQuestBountyCoins(tpl.coins);
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{tpl.title}</span>
                        <span className="pm-tabular" style={{ fontSize: 12.5, color: '#10B981', fontWeight: 750 }}>
                          +{tpl.coins}c
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`pm-box-btn ${customQuestMode ? 'active' : ''}`}
                      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                      onClick={() => setCustomQuestMode(true)}
                    >
                      <Plus size={14} />
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>Create Custom Quest</span>
                    </button>
                  </div>
                </div>
  );
};
