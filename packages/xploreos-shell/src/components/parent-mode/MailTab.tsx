import React from 'react';
import {
  type MailContact,
} from '@xploreos/shared';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  UserPlus,
} from 'lucide-react';
import { ContactRuleState, tonePillStyle } from './helpers';

import { useParentMode } from './ParentModeContext';

export const MailTab: React.FC = () => {
  const {
    overview,
    setError,
    setStatusNote,
    mailChild,
    setMailChild,
    setHoldIndex,
    familyContacts,
    setFamilyContacts,
    contactRules,
    setContactRules,
    showAddContact,
    setShowAddContact,
    newContactName,
    setNewContactName,
    newContactEmail,
    setNewContactEmail,
    save,
    currentSegment,
    quarantinedList,
    safeHoldIdx,
    activeHeldMail,
  } = useParentMode();

  return (
    <>{
              currentSegment === 'hold_queue' ? (
                <div data-testid="pm-mail-hold-queue" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {!activeHeldMail ? (
                    <div className="pm-subcard" style={{ alignItems: 'center', padding: 26, textAlign: 'center' }}>
                      <CheckCircle2 size={28} color="#10B981" />
                      <strong style={{ fontSize: 15 }}>Hold Queue Clear</strong>
                      <span style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No held mail is waiting for parent review.
                      </span>
                    </div>
                  ) : (
                    <div className="pm-subcard" style={{ borderColor: 'rgba(245, 158, 11, 0.5)', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 750, color: '#F59E0B' }}>
                          {safeHoldIdx + 1} of {quarantinedList.length} Held
                        </span>
                        {quarantinedList.length > 1 ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="pm-icon-btn"
                              aria-label="Previous held message"
                              onClick={() => setHoldIndex((i) => (i - 1 + quarantinedList.length) % quarantinedList.length)}
                            >
                              <ChevronLeft size={14} />
                            </button>
                            <button
                              type="button"
                              className="pm-icon-btn"
                              aria-label="Next held message"
                              onClick={() => setHoldIndex((i) => (i + 1) % quarantinedList.length)}
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <div style={{ fontSize: 15.5, fontWeight: 750 }}>
                          {activeHeldMail.childName ? `${activeHeldMail.childName}: ` : ''}
                          {activeHeldMail.subjectPlain}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 3 }}>
                          {activeHeldMail.reason}
                        </div>
                      </div>

                      {!activeHeldMail.profileId && (overview?.children.length ?? 0) > 1 ? (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                          <span>Deliver to</span>
                          <select
                            className="pm-input"
                            value={mailChild[activeHeldMail.id] ?? overview?.children[0]?.id ?? ''}
                            onChange={(event) =>
                              setMailChild((prev) => ({ ...prev, [activeHeldMail.id]: event.target.value }))
                            }
                          >
                            {overview?.children.map((explorer) => (
                              <option key={explorer.id} value={explorer.id}>
                                {explorer.displayName}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}

                      {/* 3 Stacked Walkthrough Actions (Mock 34 left) */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ justifyContent: 'center', fontWeight: 750 }}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/mail/${activeHeldMail.id}`,
                              'POST',
                              {
                                action: 'approve_whitelist',
                                profileId: activeHeldMail.profileId || mailChild[activeHeldMail.id] || overview?.children[0]?.id,
                              },
                              'Approved and trusted sender.'
                            )
                          }
                        >
                          <Check size={15} />
                          Approve &amp; Trust Sender
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center' }}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/mail/${activeHeldMail.id}`,
                              'POST',
                              {
                                action: 'approve_once',
                                profileId: activeHeldMail.profileId || mailChild[activeHeldMail.id] || overview?.children[0]?.id,
                              },
                              'Approved mail once.'
                            )
                          }
                        >
                          Approve Once
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-danger"
                          style={{ justifyContent: 'center' }}
                          onClick={() =>
                            void save(`/api/kid/parent/mail/${activeHeldMail.id}`, 'POST', { action: 'block' }, 'Blocked mail.')
                          }
                        >
                          Block
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Segment 2: Family Contacts with inline Allow Links / Allow Media / Auto-Approve toggles */
                <div data-testid="pm-mail-family-contacts" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="pm-section-kicker">Contact Rules &amp; Settings ({familyContacts.length})</span>
                    <button
                      type="button"
                      className="xploreos-pill-btn"
                      style={{ minHeight: 34, padding: '5px 11px', fontSize: 12 }}
                      onClick={() => setShowAddContact((v) => !v)}
                    >
                      <UserPlus size={13} /> Add Contact
                    </button>
                  </div>

                  {showAddContact ? (
                    <form
                      className="pm-subcard"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const name = newContactName.trim();
                        const email = newContactEmail.trim();
                        if (!name || !email.includes('@')) {
                          setError('Enter a contact name and valid email address.');
                          return;
                        }
                        const created: MailContact = {
                          id: `contact-${Date.now()}`,
                          displayName: name,
                          emailAddress: email,
                          avatarUrl: '/assets/avatar-grandma.jpg',
                          alwaysReviewInbound: false,
                          alwaysReviewOutbound: false,
                          maxOutboundPerHour: 3,
                        };
                        setFamilyContacts((prev) => [...prev, created]);
                        setNewContactName('');
                        setNewContactEmail('');
                        setShowAddContact(false);
                        setStatusNote(`Added ${name} to Family Contacts.`);
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          className="pm-input"
                          placeholder="Display name (e.g., Aunt Sarah)"
                          value={newContactName}
                          onChange={(ev) => setNewContactName(ev.target.value)}
                          style={{ flex: 1, minWidth: 160 }}
                        />
                        <input
                          className="pm-input"
                          placeholder="Email address"
                          value={newContactEmail}
                          onChange={(ev) => setNewContactEmail(ev.target.value)}
                          style={{ flex: 1, minWidth: 180 }}
                        />
                        <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                          Save Contact
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <div style={{ display: 'grid', gap: 10 }}>
                    {familyContacts.map((contact) => {
                      const rule: ContactRuleState = contactRules[contact.id] ?? {
                        allowLinks: false,
                        allowMedia: true,
                        autoApprove: !contact.alwaysReviewInbound,
                      };
                      const toggleRule = (field: keyof ContactRuleState) => {
                        const next = { ...rule, [field]: !rule[field] };
                        setContactRules((prev) => ({ ...prev, [contact.id]: next }));
                        setStatusNote(`Updated ${contact.displayName}'s mail rules.`);
                      };
                      return (
                        <div key={contact.id} className="pm-subcard" style={{ gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <div>
                              <div style={{ fontSize: 14.5, fontWeight: 750 }}>{contact.displayName}</div>
                              <div className="pm-mono" style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                {contact.emailAddress}
                              </div>
                            </div>
                            <span style={{ ...tonePillStyle('ok'), fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999 }}>
                              Family Circle
                            </span>
                          </div>

                          <div className="pm-bento-3">
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('allowLinks')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Allow Links</span>
                              <span style={{ ...tonePillStyle(rule.allowLinks ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.allowLinks ? 'YES' : 'NO'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('allowMedia')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Allow Media</span>
                              <span style={{ ...tonePillStyle(rule.allowMedia ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.allowMedia ? 'YES' : 'NO'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('autoApprove')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Auto-Approve</span>
                              <span style={{ ...tonePillStyle(rule.autoApprove ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.autoApprove ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
    }</>
  );
};
