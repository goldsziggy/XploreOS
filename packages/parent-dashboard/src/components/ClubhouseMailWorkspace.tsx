import React, { useEffect, useState } from 'react';
import type {
  ClubhouseMailSegment,
  MailContact,
  QuarantinedMailItem,
  SanitizedMailCard,
} from '@xploreos/shared';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Link2Off,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  createContact,
  deleteContact,
  moderateMailItem,
  simulateInboundEmail,
  updateContact,
  type DashboardChild,
} from '../api';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import type { ToastSender } from './PiggyBankCard';

export interface ClubhouseMailWorkspaceProps {
  activeSegment: ClubhouseMailSegment;
  quarantine: QuarantinedMailItem[];
  contacts: MailContact[];
  recentDeliveredMail?: SanitizedMailCard[];
  childrenProfiles: DashboardChild[];
  connected: boolean;
  onSelectSegment: (segment: ClubhouseMailSegment) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function shortSenderName(raw: string): string {
  const angle = raw.match(/^([^<]+)</);
  if (angle?.[1]?.trim()) return angle[1].trim().replace(/^"|"$/g, '');
  const local = raw.split('@')[0];
  if (local) {
    return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  }
  return raw;
}

function senderInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'FM';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

function hasHiddenLink(item: QuarantinedMailItem): boolean {
  return /\[(?:external )?link hidden/i.test(item.bodySanitizedPlain) || /url|link/i.test(item.reason);
}

function formatMailTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `Received Today · ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export const ClubhouseMailWorkspace: React.FC<ClubhouseMailWorkspaceProps> = ({
  activeSegment,
  quarantine,
  contacts,
  recentDeliveredMail = [],
  childrenProfiles,
  connected,
  onSelectSegment,
  onRefresh,
  onToast,
}) => {
  const [holdIdx, setHoldIdx] = useState(0);
  const [modBusyId, setModBusyId] = useState<string | null>(null);
  const [recipientChoice, setRecipientChoice] = useState<Record<string, string>>({});
  const [simBusy, setSimBusy] = useState(false);

  // Add Family Contact state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAutoApprove, setNewAutoApprove] = useState(true);
  const [newReviewOut, setNewReviewOut] = useState(false);
  const [newMaxOut, setNewMaxOut] = useState(3);
  const [contactBusy, setContactBusy] = useState(false);

  useEffect(() => {
    if (holdIdx >= quarantine.length && quarantine.length > 0) {
      setHoldIdx(quarantine.length - 1);
    } else if (quarantine.length === 0) {
      setHoldIdx(0);
    }
  }, [holdIdx, quarantine.length]);

  const currentHeld = quarantine[holdIdx] ?? null;

  const handleModerate = async (
    item: QuarantinedMailItem,
    action: 'approve_whitelist' | 'approve_once' | 'block'
  ) => {
    setModBusyId(item.id);
    try {
      const displayName = shortSenderName(item.rawSenderAddress);
      const profileId = item.profileId || recipientChoice[item.id] || childrenProfiles[0]?.id;
      await moderateMailItem(item.id, {
        action,
        displayName: action === 'approve_whitelist' ? displayName : undefined,
        profileId: item.profileId ? undefined : profileId,
      });
      await onRefresh();
      const msg =
        action === 'approve_whitelist'
          ? `Approved & trusted ${displayName}.`
          : action === 'approve_once'
            ? `Delivered once: ${item.subjectPlain}`
            : `Blocked sender ${displayName}.`;
      onToast('success', msg);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Moderation failed');
    } finally {
      setModBusyId(null);
    }
  };

  const handleSimulateInbound = async () => {
    setSimBusy(true);
    try {
      await simulateInboundEmail({});
      await onRefresh();
      onToast('success', 'Simulated inbound email routed through 5-stage CDR into Hold Queue.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CDR simulation failed');
    } finally {
      setSimBusy(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.includes('@')) {
      onToast('error', 'Enter a family name and valid email address.');
      return;
    }
    setContactBusy(true);
    try {
      await createContact({
        displayName: newName.trim(),
        emailAddress: newEmail.trim().toLowerCase(),
        avatarUrl: '/games/guides/wren/sheet.png',
        alwaysReviewInbound: !newAutoApprove,
        alwaysReviewOutbound: newReviewOut,
        maxOutboundPerHour: Math.max(1, newMaxOut),
      });
      setNewName('');
      setNewEmail('');
      setShowAddForm(false);
      await onRefresh();
      onToast('success', `Added ${newName.trim()} to Family Contacts.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not add contact');
    } finally {
      setContactBusy(false);
    }
  };

  const handleToggleContactRule = async (
    contact: MailContact,
    field: 'alwaysReviewInbound' | 'alwaysReviewOutbound'
  ) => {
    try {
      await updateContact(contact.id, { [field]: !contact[field] });
      await onRefresh();
      onToast('info', `Updated mail rule for ${contact.displayName}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update contact');
    }
  };

  const handleRateChange = async (contact: MailContact, rate: number) => {
    try {
      await updateContact(contact.id, { maxOutboundPerHour: rate });
      await onRefresh();
      onToast('info', `Outbound limit for ${contact.displayName} set to ${rate}/hr.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update rate limit');
    }
  };

  const handleDeleteContact = async (contact: MailContact) => {
    try {
      await deleteContact(contact.id);
      await onRefresh();
      onToast('info', `Removed ${contact.displayName} from Family Contacts.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove contact');
    }
  };

  if (activeSegment === 'family_contacts') {
    return (
      <div className="gw-v09-stack" data-testid="mail-family-contacts">
        <div className="gw-v09-section-head">
          <h2 className="gw-v09-section-label">FAMILY CONTACTS ({contacts.length})</h2>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            style={{ minHeight: 40 }}
            data-testid="mail-add-contact-toggle"
            onClick={() => setShowAddForm((v) => !v)}
          >
            <UserPlus size={14} />
            {showAddForm ? 'Cancel' : 'Add Family Contact'}
          </button>
        </div>

        {showAddForm && (
          <form
            className="gw-v09-card stack-col"
            onSubmit={(e) => void handleAddContact(e)}
            data-testid="mail-add-contact-form"
          >
            <div className="field-grid">
              <label className="field-label">
                Family Member Name
                <input
                  type="text"
                  className="field-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Aunt Sarah"
                  required
                />
              </label>
              <label className="field-label">
                Email Address
                <input
                  type="email"
                  className="field-input"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="sarah@family.example"
                  required
                />
              </label>
            </div>
            <div className="gw-v09-inline-actions" style={{ flexWrap: 'wrap' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={newAutoApprove}
                  onChange={(e) => setNewAutoApprove(e.target.checked)}
                />
                Auto-Approve Inbound
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={newReviewOut}
                  onChange={(e) => setNewReviewOut(e.target.checked)}
                />
                Review Outbound
              </label>
              <label className="inline-select-label" style={{ marginLeft: 'auto' }}>
                Max/hr
                <input
                  type="number"
                  min={1}
                  max={24}
                  className="field-input field-input-sm"
                  style={{ width: 62 }}
                  value={newMaxOut}
                  onChange={(e) => setNewMaxOut(Number(e.target.value) || 3)}
                />
              </label>
            </div>
            <button
              type="submit"
              className="gw-v09-cta-emerald"
              disabled={!connected || contactBusy}
            >
              <UserPlus size={15} />
              {contactBusy ? 'Saving Contact…' : 'Save Family Contact'}
            </button>
          </form>
        )}

        {contacts.length === 0 ? (
          <div className="empty-state">
            No trusted family contacts yet. Add grandparents, aunts, or uncles above.
          </div>
        ) : (
          <div className="gw-v09-stack">
            {contacts.map((contact) => {
              const autoApprove = !contact.alwaysReviewInbound;
              return (
                <article
                  key={contact.id}
                  className="gw-v09-card gw-v09-contact-card"
                  data-testid={`mail-contact-${contact.id}`}
                >
                  <div className="gw-v09-contact-head">
                    <GuideSpriteAvatar
                      avatarUrl={contact.avatarUrl}
                      size={40}
                      radius="50%"
                      animation="idle"
                      alt={contact.displayName}
                    />
                    <div className="gw-v09-contact-copy">
                      <div className="gw-v09-list-title">{contact.displayName}</div>
                      <div className="gw-v09-sub-meta">{contact.emailAddress}</div>
                    </div>
                    <button
                      type="button"
                      className="icon-action-btn danger"
                      aria-label={`Remove ${contact.displayName}`}
                      onClick={() => void handleDeleteContact(contact)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {/* Folded Inline Per-Sender Rules (Mock 34 Left bottom) */}
                  <div className="gw-v09-contact-rules">
                    <div className="gw-v09-rule-pill-col">
                      <span className="gw-v09-rule-pill-k">Allow Links:</span>
                      <span className="gw-v09-mini-status tone-neutral">NO (CDR)</span>
                    </div>
                    <div className="gw-v09-rule-pill-col">
                      <span className="gw-v09-rule-pill-k">Allow Media:</span>
                      <span className="gw-v09-mini-status tone-ok">YES</span>
                    </div>
                    <button
                      type="button"
                      className="gw-v09-rule-pill-btn"
                      aria-pressed={autoApprove}
                      onClick={() => void handleToggleContactRule(contact, 'alwaysReviewInbound')}
                    >
                      <span className="gw-v09-rule-pill-k">Auto-Approve:</span>
                      <span className={`gw-v09-mini-status ${autoApprove ? 'tone-ok' : 'tone-neutral'}`}>
                        {autoApprove ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>

                  <div className="gw-v09-contact-foot">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => void handleToggleContactRule(contact, 'alwaysReviewOutbound')}
                    >
                      Review Outbound: {contact.alwaysReviewOutbound ? 'ON' : 'OFF'}
                    </button>
                    <label className="inline-select-label">
                      Max/hr
                      <select
                        className="field-select field-select-sm"
                        style={{ width: 60 }}
                        value={contact.maxOutboundPerHour}
                        onChange={(e) => void handleRateChange(contact, Number(e.target.value))}
                        aria-label={`Max outbound per hour for ${contact.displayName}`}
                      >
                        {[1, 2, 3, 5, 8, 12, 20].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Segment: Hold Queue (Mock 34 Left)
  const previewContact = contacts[0] ?? null;

  return (
    <div className="gw-v09-stack" data-testid="mail-hold-queue">
      {currentHeld ? (
        <article className="gw-v09-hold-card" data-testid="mail-hold-active-card">
          {/* Amber-framed header bar matching Mock 34 Left */}
          <div className="gw-v09-hold-banner">
            <span className="gw-v09-hold-banner-text">
              {holdIdx + 1} of {quarantine.length} Held · From{' '}
              {shortSenderName(currentHeld.rawSenderAddress)}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {quarantine.length > 1 && (
                <>
                  <button
                    type="button"
                    className="gw-v09-hold-nav-btn"
                    aria-label="Previous held message"
                    disabled={holdIdx === 0}
                    onClick={() => setHoldIdx((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="gw-v09-hold-nav-btn"
                    aria-label="Next held message"
                    disabled={holdIdx >= quarantine.length - 1}
                    onClick={() => setHoldIdx((i) => Math.min(quarantine.length - 1, i + 1))}
                  >
                    <ChevronRight size={14} />
                  </button>
                </>
              )}
              <AlertTriangle size={16} className="text-amber" />
            </div>
          </div>

          <div className="gw-v09-hold-body">
            {/* Sender Header */}
            <div className="gw-v09-hold-sender-row">
              <span className="gw-v09-initials-avatar" aria-hidden="true">
                {senderInitials(shortSenderName(currentHeld.rawSenderAddress))}
              </span>
              <div className="gw-v09-contact-copy">
                <div className="gw-v09-list-title">
                  {shortSenderName(currentHeld.rawSenderAddress)}
                </div>
                <div className="gw-v09-sub-meta">
                  {formatMailTime(currentHeld.createdAt)} · {currentHeld.rawSenderAddress}
                </div>
              </div>
            </div>

            {/* Child recipient selector when unassigned */}
            {!currentHeld.profileId && childrenProfiles.length > 1 && (
              <label className="inline-select-label" style={{ marginBottom: 4 }}>
                Deliver to
                <select
                  className="field-select field-select-sm"
                  value={recipientChoice[currentHeld.id] ?? childrenProfiles[0]?.id ?? ''}
                  onChange={(e) =>
                    setRecipientChoice((prev) => ({ ...prev, [currentHeld.id]: e.target.value }))
                  }
                >
                  {childrenProfiles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Disarmed Plain-Text Body Box */}
            <div className="gw-v09-hold-message-box">
              {currentHeld.subjectPlain && (
                <div className="gw-v09-hold-subject">{currentHeld.subjectPlain}</div>
              )}
              <div className="gw-v09-hold-text">
                {currentHeld.bodySanitizedPlain || '(No message body)'}
              </div>
              {hasHiddenLink(currentHeld) && (
                <div className="gw-v09-hidden-link-pill" data-testid="mail-external-link-hidden">
                  <Link2Off size={12} />
                  <span>external link hidden</span>
                </div>
              )}
            </div>

            {currentHeld.attachments.length > 0 && (
              <div className="attachment-strip">
                {currentHeld.attachments.map((att) =>
                  att.type === 'image' ? (
                    <a
                      key={att.filename}
                      href={att.localUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="attachment-thumb-wrap"
                    >
                      <img src={att.localUrl} alt={att.filename} className="attachment-thumb" />
                      <span className="attachment-name">{att.filename}</span>
                    </a>
                  ) : (
                    <div key={att.filename} className="attachment-thumb-wrap">
                      <audio controls src={att.localUrl} style={{ height: 28, maxWidth: 200 }} />
                      <span className="attachment-name">{att.filename}</span>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Stacked Tactile Action Buttons matching Mock 34 Left */}
            <div className="gw-v09-hold-actions">
              <button
                type="button"
                className="gw-v09-cta-emerald"
                disabled={!connected || modBusyId === currentHeld.id}
                data-testid="mail-approve-trust-btn"
                onClick={() => void handleModerate(currentHeld, 'approve_whitelist')}
              >
                <Check size={16} />
                <span>Approve &amp; Trust Sender</span>
              </button>

              <button
                type="button"
                className="gw-v09-btn-neutral"
                disabled={!connected || modBusyId === currentHeld.id}
                data-testid="mail-approve-once-btn"
                onClick={() => void handleModerate(currentHeld, 'approve_once')}
              >
                Approve Once
              </button>

              <button
                type="button"
                className="gw-v09-btn-soft-crimson"
                disabled={!connected || modBusyId === currentHeld.id}
                data-testid="mail-block-btn"
                onClick={() => void handleModerate(currentHeld, 'block')}
              >
                Block
              </button>
            </div>
          </div>
        </article>
      ) : (
        <section className="gw-v09-card gw-v09-hold-clear" data-testid="mail-hold-clear">
          <div className="gw-v09-banner-row">
            <CheckCircle2 size={20} className="text-emerald" />
            <strong className="gw-v09-banner-title">Hold Queue Clear</strong>
          </div>
          <p className="gw-v09-sub-meta" style={{ margin: '4px 0 10px' }}>
            5-stage CDR is stripping external links, HTML trackers, and EXIF metadata automatically.
          </p>

          {recentDeliveredMail.length > 0 && (
            <div className="gw-v09-ledger-card" style={{ marginBottom: 10 }}>
              {recentDeliveredMail.slice(0, 4).map((m) => (
                <div key={m.id} className="gw-v09-ledger-row">
                  <span className="pill-badge pill-emerald">Delivered</span>
                  <span className="gw-v09-ledger-note">
                    <strong>{m.senderName}:</strong> {m.subjectPlain}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 40 }}
            disabled={!connected || simBusy}
            onClick={() => void handleSimulateInbound()}
            data-testid="mail-simulate-cdr-btn"
          >
            <FlaskConical size={14} />
            {simBusy ? 'Simulating CDR…' : 'Simulate Inbound CDR Email'}
          </button>
        </section>
      )}

      {/* CONTACT RULES & SETTINGS Preview Card (Mock 34 Left bottom) */}
      <section className="gw-v09-section" aria-label="Contact Rules and Settings">
        <div className="gw-v09-section-head">
          <h2 className="gw-v09-section-label">CONTACT RULES &amp; SETTINGS</h2>
          <button
            type="button"
            className="link-btn"
            onClick={() => onSelectSegment('family_contacts')}
          >
            Manage All ({contacts.length})
          </button>
        </div>

        <div className="gw-v09-card gw-v09-contact-card">
          {previewContact ? (
            <>
              <div className="gw-v09-contact-head">
                <span className="gw-v09-initials-avatar" aria-hidden="true">
                  {senderInitials(previewContact.displayName)}
                </span>
                <div className="gw-v09-contact-copy">
                  <div className="gw-v09-list-title">{previewContact.displayName}</div>
                  <div className="gw-v09-sub-meta">Verified Family Circle · {previewContact.emailAddress}</div>
                </div>
              </div>
              <div className="gw-v09-contact-rules">
                <div className="gw-v09-rule-pill-col">
                  <span className="gw-v09-rule-pill-k">Allow Links:</span>
                  <span className="gw-v09-mini-status tone-neutral">NO</span>
                </div>
                <div className="gw-v09-rule-pill-col">
                  <span className="gw-v09-rule-pill-k">Allow Media:</span>
                  <span className="gw-v09-mini-status tone-ok">YES</span>
                </div>
                <button
                  type="button"
                  className="gw-v09-rule-pill-btn"
                  onClick={() => void handleToggleContactRule(previewContact, 'alwaysReviewInbound')}
                >
                  <span className="gw-v09-rule-pill-k">Auto-Approve:</span>
                  <span
                    className={`gw-v09-mini-status ${
                      !previewContact.alwaysReviewInbound ? 'tone-ok' : 'tone-neutral'
                    }`}
                  >
                    {!previewContact.alwaysReviewInbound ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
              <div className="gw-v09-cdr-foot">
                <ShieldCheck size={13} />
                <span>Rule: Hold external URLs &amp; scrub image EXIF</span>
              </div>
            </>
          ) : (
            <div className="gw-v09-cdr-foot">
              <ShieldCheck size={14} />
              <span>All unknown senders are held for approval before reaching Clubhouse Mail.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
