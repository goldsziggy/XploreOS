import React from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
} from '@xploreos/shared';
import {
  Check,
  Compass,
  Mic,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  speakText,
} from '../utils/api';
import {
  uiSfx,
} from '../utils/sound-fx';
import { useShell } from '../context/ShellContext';

export const MenuBarEducationMenus: React.FC = () => {
  const {
    aiDisplayName,
    setShowSystemMenu,
    setShowFileMenu,
    activeEducationMenu,
    setActiveEducationMenu,
    setEducationCenterMenuCommand,
    educationCenterNavState,
    showToast,
    openOrFocus,
  } = useShell();

  return (
    <>
            {/* Grade Dropdown (ONLY Parent-Enabled Grades) */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-grade-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'grade' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'grade' ? null : 'grade'));
                }}
              >
                Grade
              </button>
              {activeEducationMenu === 'grade' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-grade-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 214 }}
                >
                  {educationCenterNavState.activeGrades.length === 0 ? (
                    <div className="xploreos-context-item" style={{ opacity: 0.65, cursor: 'default' }}>
                      Loading grades…
                    </div>
                  ) : (
                    educationCenterNavState.activeGrades.map((grade, idx) => {
                      const active = educationCenterNavState.selectedGrade === grade.gradeBand;
                      const label = EDUCATION_GRADE_LABELS[grade.gradeBand] ?? `Grade ${grade.gradeBand}`;
                      return (
                        <button
                          key={grade.gradeBand}
                          type="button"
                          role="menuitem"
                          data-testid={`menubar-edu-grade-${grade.gradeBand}`}
                          className="xploreos-context-item"
                          onClick={() => {
                            uiSfx.clickThunk();
                            setActiveEducationMenu(null);
                            setEducationCenterMenuCommand({
                              action: 'select-grade',
                              gradeBand: grade.gradeBand,
                              nonce: Date.now(),
                            });
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 14, display: 'inline-grid', placeItems: 'center' }}>
                              {active ? <Check size={13} color="var(--xplore-semantic-ok)" /> : null}
                            </span>
                            <span>
                              {label}
                              {grade.labelTag && grade.labelTag !== 'Core' ? ` · ${grade.labelTag}` : ''}
                            </span>
                          </span>
                          <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>
                            ⌘{idx + 1}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Subject Dropdown (Enabled Subjects in Selected Grade) */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-subject-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'subject' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'subject' ? null : 'subject'));
                }}
              >
                Subject
              </button>
              {activeEducationMenu === 'subject' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-subject-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 224 }}
                >
                  {educationCenterNavState.enabledSubjects.map((slug) => {
                    const active = educationCenterNavState.selectedSubject === slug;
                    return (
                      <button
                        key={slug}
                        type="button"
                        role="menuitem"
                        data-testid={`menubar-edu-subject-${slug}`}
                        className="xploreos-context-item"
                        onClick={() => {
                          uiSfx.clickThunk();
                          setActiveEducationMenu(null);
                          setEducationCenterMenuCommand({
                            action: 'select-subject',
                            subject: slug,
                            nonce: Date.now(),
                          });
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 14, display: 'inline-grid', placeItems: 'center' }}>
                            {active ? <Check size={13} color="var(--xplore-semantic-ok)" /> : null}
                          </span>
                          <span>{EDUCATION_SUBJECT_META[slug].kidLabel}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Practice Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-practice-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'practice' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'practice' ? null : 'practice'));
                }}
              >
                Practice
              </button>
              {activeEducationMenu === 'practice' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-practice-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      setEducationCenterMenuCommand({ action: 'focus-practice', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Compass size={14} color="var(--xplore-accent-cyan)" /> Build Practice with {aiDisplayName}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      setEducationCenterMenuCommand({ action: 'refresh', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <RefreshCw size={14} /> Refresh Schoolwork
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Read Aloud */}
            <button
              type="button"
              data-testid="menubar-edu-read-aloud"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActiveEducationMenu(null);
                setEducationCenterMenuCommand({ action: 'read-aloud', nonce: Date.now() });
              }}
            >
              Read Aloud
            </button>

            {/* Help Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-help-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'help' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'help' ? null : 'help'));
                }}
              >
                Help
              </button>
              {activeEducationMenu === 'help' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-help-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 252 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      const msg =
                        'Tip: Pick a skill, hold Right Command to speak a fun twist, and click Make My Practice!';
                      showToast(msg, 4000);
                      void speakText(msg);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Mic size={14} color="var(--xplore-accent-cyan)" /> Voice Twist Guide (Right ⌘)
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      openOrFocus('grokbot');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Sparkles size={14} color="var(--xplore-semantic-warn)" /> Open Ask {aiDisplayName}
                    </span>
                  </button>
                </div>
              )}
            </div>
    </>
  );
};
