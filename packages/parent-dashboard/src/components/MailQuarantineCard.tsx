import React, { useState } from 'react';
import type { MailContact, QuarantinedMailItem, SanitizedMailCard } from '@xploreos/shared';
import type { DashboardChild } from '../api';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Link2Off,
  Mail,
  MailWarning,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  createContact,
  deleteContact,
  moderateMailItem,
  simulateInboundEmail,
  updateContact,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface MailQuarantineCardProps {
  quarantine: QuarantinedMailItem[];
  contacts: MailContact[];
  recentDeliveredMail?: SanitizedMailCard[];
  childrenProfiles?: DashboardChild[];
  compact?: boolean;
  section?: 'all' | 'quarantine' | 'contacts';
  onOpenFullMail?: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function renderSanitizedBody(text: string): React.ReactNode {
  const parts = text.split(/(\[link hidden(?: by Parent)?\])/gi);
  return parts.map((part, idx) =>
    /^\[link hidden/i.test(part) ? (
      <span className="link-hidden-badge" key={idx}>
        [link hidden]
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function hasHiddenLink(item: QuarantinedMailItem): boolean {
  return (
    /\[link hidden/i.test(item.bodySanitizedPlain) ||
    /url|link/i.test(item.reason)
  );
}

function shortSenderName(raw: string): string {
  const angle = raw.match(/^([^<]+)</);
  if (angle?.[1]?.trim()) return angle[1].trim().replace(/^"|"$/g, '');
  const local = raw.split('@')[0];
  if (local) {
    return local
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (m) => m.toUpperCase());
  }
  return raw;
}

const AvatarBadge: React.FC<{ name: string; src: string }> = ({ name, src }) => {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  if (!src || broken) {
    return (
      <div className="contact-avatar" aria-hidden="true">
        {initials || '?'}
      </div>
    );
  }
  return (
    <img src={src} alt={name} className="contact-avatar" onError={() => setBroken(true)} />
  );
};

export const MailQuarantineCard: React.FC<MailQuarantineCardProps> = ({
  quarantine,
  contacts,
  recentDeliveredMail = [],
  childrenProfiles = [],
  compact = false,
  section = 'all',
  onOpenFullMail,
  onRefresh,
  onToast,
}) => {
  const [simBusy, setSimBusy] = useState(false);
  const [showCustomSim, setShowCustomSim] = useState(false);
  const [simFrom, setSimFrom] = useState('Cousin Alex <cousin.alex@outside-world.example>');
  const [simSubject, setSimSubject] = useState('Look at this silly dinosaur drawing!');
  const [simUrl, setSimUrl] = useState('https://untrusted-promo-site.example/free-prizes?id=42');
  const [simHtml, setSimHtml] = useState('');
  const [simAttachImage, setSimAttachImage] = useState(true);

  const [modBusyId, setModBusyId] = useState<string | null>(null);
  const [whitelistNames, setWhitelistNames] = useState<Record<string, string>>({});
  const [recipientChoice, setRecipientChoice] = useState<Record<string, string>>({});

  const [showAddContact, setShowAddContact] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAvatar, setNewAvatar] = useState('/assets/avatar-grandma.jpg');
  const [newReviewIn, setNewReviewIn] = useState(false);
  const [newReviewOut, setNewReviewOut] = useState(false);
  const [newMaxOut, setNewMaxOut] = useState(3);
  const [contactBusy, setContactBusy] = useState(false);

  const handleSimulateInbound = async () => {
    setSimBusy(true);
    try {
      if (!showCustomSim) {
        await simulateInboundEmail({});
      } else {
        const cleanUrl = simUrl.trim() || undefined;
        let cleanHtml = simHtml.trim() || undefined;
        if (cleanHtml && cleanUrl && !cleanHtml.includes(cleanUrl)) {
          cleanHtml = `${cleanHtml}\n<p>Visit <a href="${cleanUrl}">${cleanUrl}</a></p>`;
        }
        await simulateInboundEmail({
          from: simFrom.trim() || undefined,
          subject: simSubject.trim() || undefined,
          url: cleanUrl,
          htmlBody: cleanHtml,
          attachImage: simAttachImage,
        });
      }
      await onRefresh();
      onToast('success', 'Simulated RFC-822 email passed through 5-stage CDR into Quarantine.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimBusy(false);
    }
  };

  const handleModerate = async (
    item: QuarantinedMailItem,
    action: 'approve_whitelist' | 'approve_once' | 'block'
  ) => {
    setModBusyId(item.id);
    try {
      const suggestedName =
        whitelistNames[item.id]?.trim() ||
        item.rawSenderAddress.split('@')[0]?.replace(/[._-]+/g, ' ') ||
        'Family Friend';
      const profileId = item.profileId || recipientChoice[item.id] || childrenProfiles[0]?.id;
      if (action !== 'block' && !item.profileId && childrenProfiles.length > 1 && !profileId) {
        onToast('error', 'Choose which explorer receives this postcard.');
        return;
      }
      await moderateMailItem(item.id, {
        action,
        displayName: action === 'approve_whitelist' ? suggestedName : undefined,
        profileId: item.profileId ? undefined : profileId,
      });
      await onRefresh();
      const label =
        action === 'approve_whitelist'
          ? 'Approved & sender whitelisted'
          : action === 'approve_once'
            ? 'Approved once & delivered'
            : 'Blocked permanently';
      onToast('success', `${label}: ${item.subjectPlain}`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Moderation failed');
    } finally {
      setModBusyId(null);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.includes('@')) {
      onToast('error', 'Enter a display name and valid email address.');
      return;
    }
    setContactBusy(true);
    try {
      await createContact({
        displayName: newName.trim(),
        emailAddress: newEmail.trim().toLowerCase(),
        avatarUrl: newAvatar.trim() || '/assets/avatar-grandma.jpg',
        alwaysReviewInbound: newReviewIn,
        alwaysReviewOutbound: newReviewOut,
        maxOutboundPerHour: Math.max(1, newMaxOut),
      });
      setNewName('');
      setNewEmail('');
      setShowAddContact(false);
      await onRefresh();
      onToast('success', `Added ${newName.trim()} to Family Allowlist.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not add contact');
    } finally {
      setContactBusy(false);
    }
  };

  const handleToggleContactFlag = async (
    contact: MailContact,
    field: 'alwaysReviewInbound' | 'alwaysReviewOutbound'
  ) => {
    try {
      await updateContact(contact.id, { [field]: !contact[field] });
      await onRefresh();
      onToast('info', `Updated review rule for ${contact.displayName}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update contact');
    }
  };

  const handleContactRateChange = async (contact: MailContact, maxOutboundPerHour: number) => {
    const safeVal = Math.max(1, Math.min(24, maxOutboundPerHour));
    try {
      await updateContact(contact.id, { maxOutboundPerHour: safeVal });
      await onRefresh();
      onToast('info', `Max outbound for ${contact.displayName} set to ${safeVal}/hr.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Rate limit update failed');
    }
  };

  const handleDeleteContact = async (contact: MailContact) => {
    try {
      await deleteContact(contact.id);
      await onRefresh();
      onToast('info', `Removed ${contact.displayName} from Family Allowlist.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove contact');
    }
  };

  // COMPACT MODE (Dashboard Bento Card — Matches Mock 17)
  if (compact) {
    const topHeld = quarantine.slice(0, 2);
    const latestDelivered = recentDeliveredMail[0];
    const verifiedContact = contacts[0];

    return (
      <section className="panel-card bento-card" aria-label="Mail Quarantine CDR">
        <div className="panel-head compact-head">
          <div className="panel-title-group">
            <Mail size={16} className="panel-icon" />
            <h2 className="panel-title">Mail Quarantine · CDR</h2>
          </div>
          {quarantine.length > 0 ? (
            <span className="pill-badge pill-amber">{quarantine.length} Held</span>
          ) : (
            <span className="pill-badge pill-emerald">Clear</span>
          )}
        </div>

        <div className="mail-compact-list">
          {topHeld.map((item) => (
            <article className="mail-compact-item" key={item.id}>
              <div className="mail-compact-top">
                <strong className="mail-compact-sender" title={item.rawSenderAddress}>
                  From: {shortSenderName(item.rawSenderAddress)}
                </strong>
                {hasHiddenLink(item) && (
                  <span className="link-hidden-badge">
                    <Link2Off size={10} /> [link hidden]
                  </span>
                )}
              </div>

              <div className="mail-compact-body">
                {item.bodySanitizedPlain
                  ? renderSanitizedBody(item.bodySanitizedPlain)
                  : item.subjectPlain}
              </div>

              <div className="mail-compact-actions">
                <button
                  type="button"
                  className="btn btn-emerald-ghost btn-xs"
                  disabled={modBusyId === item.id}
                  onClick={() => void handleModerate(item, 'approve_once')}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-crimson-ghost btn-xs"
                  disabled={modBusyId === item.id}
                  onClick={() => void handleModerate(item, 'block')}
                >
                  Block
                </button>
              </div>
            </article>
          ))}

          {topHeld.length === 0 && (
            <div className="mail-compact-empty">
              No quarantined messages waiting. 5-stage CDR is protecting Clubhouse Mail.
            </div>
          )}

          {/* Delivered / Verified Footer Row Matching Mock 17 */}
          {latestDelivered ? (
            <div className="mail-compact-delivered">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="mail-compact-sender">From: {latestDelivered.senderName} (Verified)</div>
                <div className="mail-compact-body">{latestDelivered.subjectPlain}</div>
              </div>
              <span className="pill-badge pill-emerald">Delivered</span>
            </div>
          ) : verifiedContact ? (
            <div className="mail-compact-delivered">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="mail-compact-sender">
                  From: {verifiedContact.displayName} (Verified)
                </div>
                <div className="mail-compact-body">
                  {contacts.length} trusted family contact{contacts.length === 1 ? '' : 's'} on allowlist
                </div>
              </div>
              <span className="pill-badge pill-emerald">Delivered</span>
            </div>
          ) : null}
        </div>

        <div className="mail-compact-footer">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={simBusy}
            onClick={() => void handleSimulateInbound()}
          >
            <FlaskConical size={12} />
            {simBusy ? 'Simulating...' : 'Simulate CDR'}
          </button>
          {onOpenFullMail && (
            <button type="button" className="link-btn" onClick={onOpenFullMail}>
              Full Queue &amp; Contacts <ArrowRight size={12} />
            </button>
          )}
        </div>
      </section>
    );
  }

  // FULL MODE (Mail Quarantine Tab)
  return (
    <section className="panel-card" aria-label="Clubhouse Mail Quarantine and Family Contacts">
      <div className="panel-head">
        <div className="panel-title-group">
          <Mail size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Mail Quarantine · 5-Stage CDR Moderator</h2>
            <p className="panel-subtitle">
              HTML destruction, external URL scrubbing, EXIF-stripped image reconstruction &amp; family allowlist
            </p>
          </div>
        </div>
        <span className={`pill-badge ${quarantine.length > 0 ? 'pill-amber' : 'pill-emerald'}`}>
          {quarantine.length > 0 ? `${quarantine.length} Held` : 'All Clear'}
        </span>
      </div>

      <div className={section === 'all' ? 'bento-two-col' : 'stack-col'}>
        {/* LEFT: Held Mail Queue + CDR Simulator */}
        {(section === 'all' || section === 'quarantine') && (
        <div className="stack-col">
          {/* CDR Simulator */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <FlaskConical size={14} /> Inbound Email CDR Simulator
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setShowCustomSim((v) => !v)}
              >
                {showCustomSim ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                Custom Payload
              </button>
            </div>

            <button
              type="button"
              className="btn btn-amber-solid btn-sm btn-block"
              disabled={simBusy}
              onClick={() => void handleSimulateInbound()}
            >
              <MailWarning size={14} />
              {simBusy ? 'Running 5-Stage CDR Pipeline...' : 'Simulate Inbound Email'}
            </button>

            {showCustomSim && (
              <div className="stack-col" style={{ marginTop: 10 }}>
                <label className="field-label">
                  Untrusted Sender Address
                  <input
                    type="email"
                    className="field-input"
                    value={simFrom}
                    onChange={(e) => setSimFrom(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Subject
                  <input
                    type="text"
                    className="field-input"
                    value={simSubject}
                    onChange={(e) => setSimSubject(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Embedded External URL (scrubbed by CDR)
                  <input
                    type="url"
                    className="field-input"
                    value={simUrl}
                    onChange={(e) => setSimUrl(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Raw HTML Payload (optional)
                  <textarea
                    className="field-textarea"
                    value={simHtml}
                    onChange={(e) => setSimHtml(e.target.value)}
                    placeholder="Leave blank to auto-generate HTML with the URL above and <script> tag"
                  />
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={simAttachImage}
                    onChange={(e) => setSimAttachImage(e.target.checked)}
                  />
                  Attach PNG test image (re-encoded to EXIF-stripped .webp)
                </label>
              </div>
            )}
          </div>

          {/* Held Mail Queue */}
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <ShieldAlert size={14} /> Held Mail Queue
              </h3>
              <span className={`pill-badge ${quarantine.length > 0 ? 'pill-amber' : 'pill-emerald'}`}>
                {quarantine.length > 0 ? `${quarantine.length} HELD` : 'ALL CLEAR'}
              </span>
            </div>

            {quarantine.length === 0 ? (
              <div className="empty-state">
                No quarantined or pending-review messages. Use <strong>Simulate Inbound Email</strong>{' '}
                above to test HTML destruction, URL scrubbing, and WebP reconstruction.
              </div>
            ) : (
              <div className="stack-col">
                {quarantine.map((item) => (
                  <article className="quarantine-item-card" key={item.id}>
                    <div className="quarantine-item-top">
                      <span className="row-primary-text" title="Raw sender address">
                        {item.rawSenderAddress}
                      </span>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="pill-badge pill-slate">{item.direction.toUpperCase()}</span>
                        <span className="pill-badge pill-amber">
                          {item.status === 'pending_parent_review' ? 'Pending Review' : 'Quarantined'}
                        </span>
                      </div>
                    </div>

                    <div className="row-secondary-text">{item.reason}</div>

                    {item.childName || item.profileId ? (
                      <div className="pill-badge pill-slate" style={{ alignSelf: 'flex-start' }}>
                        Recipient: {item.childName || item.profileId}
                      </div>
                    ) : childrenProfiles.length > 0 ? (
                      <label className="inline-select-label">
                        Deliver to
                        <select
                          className="field-select field-select-sm"
                          value={recipientChoice[item.id] ?? childrenProfiles[0]?.id ?? ''}
                          onChange={(event) =>
                            setRecipientChoice((prev) => ({ ...prev, [item.id]: event.target.value }))
                          }
                        >
                          {childrenProfiles.map((child) => (
                            <option key={child.id} value={child.id}>
                              {child.displayName}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}

                    <div className="mail-body-box">
                      <div className="mail-subject-line">{item.subjectPlain || '(No Subject)'}</div>
                      <div className="mail-body-text">
                        {renderSanitizedBody(item.bodySanitizedPlain || '(Empty message body)')}
                      </div>
                    </div>

                    {item.attachments.length > 0 && (
                      <div className="attachment-strip">
                        {item.attachments.map((att) =>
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

                    {item.direction === 'inbound' && (
                      <input
                        type="text"
                        className="field-input field-input-sm"
                        value={whitelistNames[item.id] ?? ''}
                        onChange={(e) =>
                          setWhitelistNames((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Display name if approving & whitelisting (e.g. Aunt Sarah)"
                      />
                    )}

                    <div className="panel-actions-row">
                      <button
                        type="button"
                        className="btn btn-emerald btn-xs"
                        disabled={modBusyId === item.id}
                        onClick={() => void handleModerate(item, 'approve_whitelist')}
                      >
                        <CheckCircle2 size={12} /> Approve &amp; Whitelist
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        disabled={modBusyId === item.id}
                        onClick={() => void handleModerate(item, 'approve_once')}
                      >
                        Approve Once
                      </button>
                      <button
                        type="button"
                        className="btn btn-crimson-ghost btn-xs"
                        disabled={modBusyId === item.id}
                        onClick={() => void handleModerate(item, 'block')}
                      >
                        <XCircle size={12} /> Block
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
        )}

        {/* RIGHT: Family Contact Allowlist CRUD */}
        {(section === 'all' || section === 'contacts') && (
        <div className="sub-panel">
          <div className="sub-panel-header">
            <h3 className="sub-panel-title">
              <Users size={14} /> Family Contact Allowlist ({contacts.length})
            </h3>
            <button
              type="button"
              className="btn btn-emerald btn-xs"
              onClick={() => setShowAddContact((v) => !v)}
            >
              <UserPlus size={12} />
              {showAddContact ? 'Cancel' : 'Add Contact'}
            </button>
          </div>

          {showAddContact && (
            <form onSubmit={handleAddContact} className="inset-form-card">
              <div className="field-grid">
                <label className="field-label">
                  Display Name
                  <input
                    type="text"
                    className="field-input"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Uncle Leo"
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
                    placeholder="leo@family.example"
                    required
                  />
                </label>
              </div>
              <div className="field-grid">
                <label className="field-label">
                  Avatar Path / URL
                  <input
                    type="text"
                    className="field-input"
                    value={newAvatar}
                    onChange={(e) => setNewAvatar(e.target.value)}
                    placeholder="/assets/avatar-dad.jpg"
                  />
                </label>
                <label className="field-label">
                  Max Outbound / Hour
                  <input
                    type="number"
                    min={1}
                    max={24}
                    className="field-input"
                    value={newMaxOut}
                    onChange={(e) => setNewMaxOut(Number(e.target.value) || 3)}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={newReviewIn}
                    onChange={(e) => setNewReviewIn(e.target.checked)}
                  />
                  Review Inbound
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={newReviewOut}
                    onChange={(e) => setNewReviewOut(e.target.checked)}
                  />
                  Review Outbound
                </label>
              </div>
              <button type="submit" className="btn btn-emerald btn-sm btn-block" disabled={contactBusy}>
                <UserPlus size={13} />
                {contactBusy ? 'Adding...' : 'Save Family Contact'}
              </button>
            </form>
          )}

          {contacts.length === 0 ? (
            <div className="empty-state">No family contacts configured yet.</div>
          ) : (
            <div className="compact-list">
              {contacts.map((contact) => (
                <div className="contact-item-card" key={contact.id}>
                  <div className="contact-item-top">
                    <AvatarBadge name={contact.displayName} src={contact.avatarUrl} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-primary-text">{contact.displayName}</div>
                      <div className="row-secondary-text" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {contact.emailAddress}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-action-btn danger"
                      onClick={() => void handleDeleteContact(contact)}
                      title={`Remove ${contact.displayName}`}
                      aria-label={`Remove ${contact.displayName}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="contact-item-controls">
                    <label className="checkbox-row" style={{ fontSize: '0.74rem' }}>
                      <input
                        type="checkbox"
                        checked={contact.alwaysReviewInbound}
                        onChange={() => void handleToggleContactFlag(contact, 'alwaysReviewInbound')}
                      />
                      Review In
                    </label>
                    <label className="checkbox-row" style={{ fontSize: '0.74rem' }}>
                      <input
                        type="checkbox"
                        checked={contact.alwaysReviewOutbound}
                        onChange={() => void handleToggleContactFlag(contact, 'alwaysReviewOutbound')}
                      />
                      Review Out
                    </label>
                    <label className="inline-select-label" style={{ marginLeft: 'auto' }}>
                      Max/hr
                      <select
                        className="field-select field-select-sm"
                        style={{ width: 58 }}
                        value={contact.maxOutboundPerHour}
                        onChange={(e) => void handleContactRateChange(contact, Number(e.target.value))}
                        aria-label={`Max outbound messages per hour for ${contact.displayName}`}
                      >
                        {[1, 2, 3, 5, 8, 12, 20].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
};
