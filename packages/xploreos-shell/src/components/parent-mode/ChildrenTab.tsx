import React from 'react';
import {
  AGE_THEMES,
  PROFILE_AVATARS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  resolveAvatarGuideId,
  themeCssVars,
} from '@xploreos/shared';
import {
  Bluetooth,
  Coins,
  Keyboard,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  parentJson,
  scanBluetoothGamepads,
  setBluetoothPower,
} from '../../utils/api';
import {
  GuideSpriteAvatar,
} from '../GuideSpriteAvatar';
import { ANIMAL_GUIDE_CARDS, ageTierShortLabel, tonePillStyle } from './helpers';

import { useParentMode } from './ParentModeContext';

export const ChildrenTab: React.FC = () => {
  const {
    token,
    overview,
    setStatusNote,
    typingSkills,
    setTypingSkills,
    confirmRemoveChildId,
    setConfirmRemoveChildId,
    removeChildBusyId,
    gamepadsState,
    setGamepadsState,
    gamepadsBusy,
    setGamepadsBusy,
    child,
    previewTheme,
    activeVisualTheme,
    tokens,
    save,
    currentSegment,
    handleRemoveExplorerAccount,
  } = useParentMode();

  return (
    <>{
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'look_guide' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* 2x2 Visual Theme Grid (Mock 34 middle) */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">Visual Theme</div>
                    <div className="pm-box-grid-2">
                      {VISUAL_THEMES.map((vt) => {
                        const meta = VISUAL_THEME_META[vt];
                        const sw = meta.previewPalette;
                        const selected = activeVisualTheme === vt;
                        return (
                          <button
                            key={vt}
                            type="button"
                            data-testid={`parent-visual-theme-${vt}`}
                            aria-pressed={selected}
                            className={`pm-box-btn ${selected ? 'active-ok' : ''}`}
                            onClick={() =>
                              void save(
                                `/api/kid/parent/children/${child.id}`,
                                'PATCH',
                                { visualTheme: vt },
                                `${child.displayName}’s visual theme set to ${meta.label}.`
                              )
                            }
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                              <div style={{ display: 'flex', gap: 5 }}>
                                {[sw.canvas, sw.chrome, sw.window, sw.accent].map((hex, i) => (
                                  <span
                                    key={i}
                                    style={{
                                      width: 12,
                                      height: 12,
                                      borderRadius: '50%',
                                      background: hex,
                                      border: '1px solid rgba(128,128,128,0.4)',
                                    }}
                                  />
                                ))}
                              </div>
                              {selected ? (
                                <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 750, padding: '2px 7px', borderRadius: 999 }}>
                                  ✓ Active
                                </span>
                              ) : null}
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 750 }}>{meta.label}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{meta.tagline}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3-Col Animal Guide Cards (Tumble, Wren, Juniper — Mock 34 middle) */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">Animal Guide</div>
                    <div className="pm-bento-3">
                      {ANIMAL_GUIDE_CARDS.map((guide) => {
                        const currentGuide = typingSkills.guideId || resolveAvatarGuideId(child.avatarUrl);
                        const selected = currentGuide === guide.id;
                        const matchingProfileAvatar = PROFILE_AVATARS.find((a) => a.guideId === guide.id);
                        return (
                          <button
                            key={guide.id}
                            type="button"
                            data-testid={`pm-guide-${guide.id}`}
                            aria-pressed={selected}
                            className={`pm-box-btn ${selected ? 'active-ok' : ''}`}
                            style={{ alignItems: 'center', textAlign: 'center', padding: 14 }}
                            onClick={() => {
                              void parentJson(token, `/api/kid/parent/learning/${child.id}`, 'PUT', { guideId: guide.id });
                              setTypingSkills((prev) => ({ ...prev, guideId: guide.id }));
                              if (matchingProfileAvatar) {
                                void save(
                                  `/api/kid/parent/children/${child.id}`,
                                  'PATCH',
                                  { avatarUrl: matchingProfileAvatar.url },
                                  `${child.displayName}'s Animal Guide set to ${guide.label}.`
                                );
                              } else {
                                setStatusNote(`${child.displayName}'s Animal Guide set to ${guide.label}.`);
                              }
                            }}
                          >
                            <GuideSpriteAvatar
                              guideId={guide.id}
                              size={56}
                              radius={12}
                              animation={selected ? 'cheer' : 'idle'}
                              waveOnHover
                            />
                            <div style={{ fontSize: 14, fontWeight: 750 }}>{guide.label}</div>
                            {selected ? (
                              <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 750, padding: '2px 8px', borderRadius: 999 }}>
                                ✓ Active
                              </span>
                            ) : (
                              <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{guide.role}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mac Keys & Right Cmd Voice Toggle (Mock 34 bottom) */}
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Mac Keys &amp; Voice</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Keyboard size={18} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>
                            Mac Keys · {child.macKeyboardMode !== false ? 'ON' : 'OFF'} / Right Cmd Voice
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Maps ⌘+C/V/X/Z/A &amp; ⌘+Arrows; hold Right ⌘ to dictate answers or speak to Compass.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="parent-mac-keyboard-toggle"
                        aria-checked={child.macKeyboardMode !== false}
                        className={`pm-switch ${child.macKeyboardMode !== false ? 'on' : ''}`}
                        onClick={() => {
                          const nextMode = !(child.macKeyboardMode !== false);
                          void save(
                            `/api/kid/parent/children/${child.id}`,
                            'PATCH',
                            { macKeyboardMode: nextMode },
                            `Mac Keys & Right Cmd Voice ${nextMode ? 'enabled' : 'disabled'} for ${child.displayName}.`
                          );
                        }}
                      >
                        <span className="pm-switch-knob" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Segment 2: Grade & Input (Age Tier, Subject Grades, Dictation, Gamepads) */
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Age Tier &amp; Desktop Density</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {AGE_THEMES.map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          data-testid={`parent-theme-${theme}`}
                          className={`xploreos-pill-btn ${child.theme === theme ? 'xploreos-pill-green' : ''}`}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/children/${child.id}`,
                              'PATCH',
                              { theme },
                              `${child.displayName} set to ${THEME_TOKENS[theme].label}.`
                            )
                          }
                        >
                          {THEME_TOKENS[theme].label} ({THEME_TOKENS[theme].ages})
                        </button>
                      ))}
                    </div>
                    <div
                      data-testid="parent-theme-preview"
                      style={{
                        ...themeCssVars(previewTheme, activeVisualTheme),
                        background: VISUAL_THEME_META[activeVisualTheme].previewPalette.window,
                        color: VISUAL_THEME_META[activeVisualTheme].previewPalette.ink,
                        border: `1px solid ${VISUAL_THEME_META[activeVisualTheme].previewPalette.border}`,
                        borderRadius: tokens.radius.card,
                        padding: tokens.space.pad,
                      }}
                    >
                      <strong style={{ fontSize: tokens.type.title }}>{tokens.label}</strong>
                      <div style={{ fontSize: tokens.type.body, color: VISUAL_THEME_META[activeVisualTheme].previewPalette.inkMuted, marginTop: 4 }}>
                        {tokens.blurb}
                      </div>
                    </div>
                  </div>

                  {/* Subject Grades */}
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Subject Grade Levels ({child.displayName})</div>
                    <div className="pm-box-grid-2">
                      {(['math', 'reading', 'writing', 'science'] as const).map((subj) => (
                        <label
                          key={subj}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            borderRadius: 10,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            fontSize: 13,
                            fontWeight: 700,
                            textTransform: 'capitalize',
                          }}
                        >
                          <span>{subj}</span>
                          <select
                            className="pm-input"
                            style={{ minHeight: 34, padding: '4px 10px' }}
                            value={typingSkills.grades[subj] ?? '1'}
                            onChange={(ev) => {
                              const nextGrades = { ...typingSkills.grades, [subj]: ev.target.value };
                              setTypingSkills((prev) => ({ ...prev, grades: nextGrades }));
                              void parentJson(token, `/api/kid/parent/learning/${child.id}`, 'PUT', { grades: nextGrades });
                              setStatusNote(`Set ${child.displayName}'s ${subj} level to Grade ${ev.target.value}.`);
                            }}
                          >
                            <option value="K">Kindergarten</option>
                            <option value="1">Grade 1</option>
                            <option value="2">Grade 2</option>
                            <option value="3">Grade 3</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Explorer Accounts (Remove Account) */}
                  <div className="pm-subcard" data-testid="pm-explorer-accounts">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Users size={15} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <div className="pm-section-kicker" style={{ margin: 0 }}>
                          Explorer Accounts ({overview?.children.length ?? 0})
                        </div>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        At least one explorer account must stay
                      </span>
                    </div>

                    <div style={{ display: 'grid', gap: 8 }}>
                      {(overview?.children ?? []).map((explorer) => {
                        const isSelected = explorer.id === child.id;
                        const canDelete = (overview?.children.length ?? 0) > 1;
                        const isConfirming = confirmRemoveChildId === explorer.id;
                        const isRemoving = removeChildBusyId === explorer.id;
                        return (
                          <div
                            key={explorer.id}
                            data-testid={`pm-account-row-${explorer.id}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '9px 12px',
                              borderRadius: 11,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <GuideSpriteAvatar
                                avatarUrl={explorer.avatarUrl}
                                size={32}
                                radius={9}
                                animation={isSelected ? 'wave' : 'idle'}
                                waveOnHover
                              />
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 750 }}>
                                  {explorer.displayName}
                                  {isSelected ? (
                                    <span style={{ marginLeft: 6, fontSize: 11, color: '#10B981' }}>· Selected</span>
                                  ) : null}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {ageTierShortLabel(explorer.theme)} · {explorer.balance ?? 0} Coins · {explorer.dailyLimitMinutes}m/day
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`pm-confirm-remove-${explorer.id}`}
                                    className="xploreos-pill-btn"
                                    style={{
                                      minHeight: 34,
                                      padding: '4px 10px',
                                      fontSize: 12,
                                      background: 'rgba(239, 68, 68, 0.2)',
                                      borderColor: 'rgba(239, 68, 68, 0.55)',
                                      color: '#FCA5A5',
                                      fontWeight: 750,
                                    }}
                                    disabled={isRemoving}
                                    onClick={() => void handleRemoveExplorerAccount(explorer.id, explorer.displayName)}
                                  >
                                    {isRemoving ? 'Removing…' : 'Confirm Remove'}
                                  </button>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn"
                                    style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                                    disabled={isRemoving}
                                    onClick={() => setConfirmRemoveChildId(null)}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`pm-remove-account-${explorer.id}`}
                                  className="xploreos-pill-btn"
                                  style={{
                                    minHeight: 34,
                                    padding: '4px 10px',
                                    fontSize: 12,
                                    color: canDelete ? '#FB7185' : 'var(--xplore-text-muted, #9CA3AF)',
                                    opacity: canDelete ? 1 : 0.5,
                                  }}
                                  disabled={!canDelete}
                                  title={
                                    canDelete
                                      ? `Remove ${explorer.displayName}'s account`
                                      : 'Add another explorer before removing the last account'
                                  }
                                  onClick={() => setConfirmRemoveChildId(explorer.id)}
                                >
                                  <Trash2 size={12} />
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Dictation & Bluetooth Gamepads */}
                  <div className="pm-bento-2">
                    <div className="pm-subcard">
                      <div className="pm-section-kicker">Voice Dictation (Moonshine STT)</div>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                        Hotkey: {overview?.policies.dictationHotkey ?? 'Right ⌘'} · Mode: {overview?.policies.dictationMode ?? 'Hold / Toggle'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Offline on-device speech-to-text for XplorePreview boxes, Xplore Docs, and Ask Compass.
                      </div>
                    </div>

                    <div className="pm-subcard">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="pm-section-kicker">Gamepads &amp; Bluetooth</div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={gamepadsBusy}
                            className="xploreos-pill-btn"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setGamepadsBusy(true);
                              void setBluetoothPower(!(gamepadsState?.bluetoothPowered ?? true)).then((res) => {
                                if (res.gamepads) setGamepadsState(res.gamepads);
                                setGamepadsBusy(false);
                              });
                            }}
                          >
                            <Bluetooth size={12} />
                            {gamepadsState?.bluetoothPowered === false ? 'BT OFF' : 'BT ON'}
                          </button>
                          <button
                            type="button"
                            disabled={gamepadsBusy}
                            className="xploreos-pill-btn xploreos-pill-blue"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setGamepadsBusy(true);
                              void scanBluetoothGamepads('start').then((res) => {
                                if (res.gamepads) setGamepadsState(res.gamepads);
                                setStatusNote('Scanning for Bluetooth gamepads…');
                                setGamepadsBusy(false);
                              });
                            }}
                          >
                            Scan
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {gamepadsState && gamepadsState.connectedCount > 0
                          ? `${gamepadsState.connectedCount} controller(s) connected.`
                          : 'Plug in USB controller or click Scan to pair a Bluetooth gamepad.'}
                      </div>
                    </div>
                  </div>
                </div>
              )
    }</>
  );
};
