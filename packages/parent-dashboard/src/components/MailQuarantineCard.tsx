import React, { useState } from 'react';
import type { MailContact, QuarantinedMailItem } from '@xploreos/shared';
import type { DashboardChild } from '../api';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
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
  childrenProfiles?: DashboardChild[];
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function renderSanitizedBody(text: string): React.ReactNode {
  const parts = text.split(/(\[link hidden by Parent\])/gi);
  return parts.map((part, idx) =>
    part.toLowerCase() === '[link hidden by parent]' ? (
      <span className="link-hidden-badge" key={idx}>
        [link hidden by Parent]
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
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
    <img
      src={src}
      alt={name}
      className="contact-avatar"
      onError={() => setBroken(true)}
    />
  );
};

export const MailQuarantineCard: React.FC<MailQuarantineCardProps> = ({
  quarantine,
  contacts,
  childrenProfiles = [],
  onRefresh,
  onToast,
}) => {
  // Simulate Inbound Email state
  const [simBusy, setSimBusy] = useState(false);
  const [showCustomSim, setShowCustomSim] = useState(false);
  const [simFrom, setSimFrom] = useState('Cousin Alex <cousin.alex@outside-world.example>');
  const [simSubject, setSimSubject] = useState('Look at this silly dinosaur drawing!');
  const [simUrl, setSimUrl] = useState('https://untrusted-promo-site.example/free-prizes?id=42');
  const [simHtml, setSimHtml] = useState('');
  const [simAttachImage, setSimAttachImage] = useState(true);

  // Moderation state
  const [modBusyId, setModBusyId] = useState<string | null>(null);
  const [whitelistNames, setWhitelistNames] = useState<Record<string, string>>({});
  const [recipientChoice, setRecipientChoice] = useState<Record<string, string>>({});

  // Contact CRUD state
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
      onToast(
        'success',
        'Simulated RFC-822 email passed through 5-stage CDR into Quarantine!'
      );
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

  return (
    <section className="control-card" aria-label="Clubhouse Mail Quarantine and Family Contacts">
      <div className="card-plaque">
        <h2>CLUBHOUSE MAIL QUARANTINE</h2>
      </div>

      {/* Simulate Inbound Email CDR Test Panel */}
      <div className="sub-panel">
        <div className="sub-panel-header" style={{ marginBottom: 8 }}>
          <h3 className="sub-panel-title">
            <FlaskConical size={15} /> 5-Stage CDR Test
          </h3>
          <button
            type="button"
            className="btn btn-cream btn-sm"
            onClick={() => setShowCustomSim((v) => !v)}
          >
            {showCustomSim ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            Custom Fields
          </button>
        </div>

        <button
          type="button"
          className="btn btn-gold btn-block"
          disabled={simBusy}
          onClick={handleSimulateInbound}
        >
          <MailWarning size={15} />
          {simBusy ? 'Running 5-Stage CDR Pipeline...' : 'Simulate Inbound Email'}
        </button>

        {showCustomSim && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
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
                placeholder="Leave blank to auto-generate HTML with the URL above, <script> tag, and quoted reply chain"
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

      {/* Quarantined / Pending Parent Review Queue */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <ShieldAlert size={15} /> Held Mail Queue
          </h3>
          <span
            className={
              quarantine.length > 0 ? 'status-pill status-quarantined' : 'tier-pill tier-learn'
            }
          >
            {quarantine.length > 0 ? `${quarantine.length} HELD` : 'ALL CLEAR'}
          </span>
        </div>

        {quarantine.length === 0 ? (
          <div className="empty-state">
            No quarantined or pending-review messages. Click &ldquo;Simulate Inbound Email&rdquo; above
            to verify HTML destruction, URL scrubbing, and WebP reconstruction.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {quarantine.map((item) => (
              <article className="quarantine-card" key={item.id}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <span className="quarantine-sender" title="Raw sender address">
                    {item.rawSenderAddress}
                  </span>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    <span className="runner-badge">{item.direction.toUpperCase()}</span>
                    <span className={`status-pill status-${item.status}`}>
                      {item.status === 'pending_parent_review'
                        ? 'pending_parent_review'
                        : 'quarantined'}
                    </span>
                  </div>
                </div>

                <div className="quarantine-reason">{item.reason}</div>
                {item.childName || item.profileId ? (
                  <div>For {item.childName || item.profileId}</div>
                ) : childrenProfiles.length > 0 ? (
                  <label>
                    Deliver to{' '}
                    <select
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

                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, marginBottom: 4 }}>
                    {item.subjectPlain || '(No Subject)'}
                  </div>
                  <div className="mail-body-preview">
                    {renderSanitizedBody(item.bodySanitizedPlain || '(Empty message body)')}
                  </div>
                </div>

                {/* Reconstructed .webp / .ogg attachments */}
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
                          title={`CDR-reconstructed image: ${att.filename}`}
                        >
                          <img
                            src={att.localUrl}
                            alt={att.filename}
                            className="attachment-thumb"
                          />
                          <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--ink-secondary)' }}>
                            {att.filename}
                          </span>
                        </a>
                      ) : (
                        <div key={att.filename} className="attachment-thumb-wrap">
                          <audio controls src={att.localUrl} style={{ height: 32, maxWidth: 220 }} />
                          <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--ink-secondary)' }}>
                            {att.filename}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}

                {item.direction === 'inbound' && (
                  <input
                    type="text"
                    className="field-input"
                    style={{ fontSize: '0.75rem', padding: '5px 8px' }}
                    value={whitelistNames[item.id] ?? ''}
                    onChange={(e) =>
                      setWhitelistNames((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="Display name if approving & whitelisting (e.g. Aunt Sarah)"
                  />
                )}

                <div className="moderate-actions">
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    disabled={modBusyId === item.id}
                    onClick={() => handleModerate(item, 'approve_whitelist')}
                  >
                    <CheckCircle2 size={13} />
                    Approve &amp; Whitelist
                  </button>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    disabled={modBusyId === item.id}
                    onClick={() => handleModerate(item, 'approve_once')}
                  >
                    Approve Once
                  </button>
                  <button
                    type="button"
                    className="btn btn-crimson btn-sm"
                    disabled={modBusyId === item.id}
                    onClick={() => handleModerate(item, 'block')}
                  >
                    <XCircle size={13} />
                    Block
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Family Contact Allowlist CRUD */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Users size={15} /> Family Contact Allowlist ({contacts.length})
          </h3>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() => setShowAddContact((v) => !v)}
          >
            <UserPlus size={13} />
            {showAddContact ? 'Cancel' : 'Add Contact'}
          </button>
        </div>

        {showAddContact && (
          <form
            onSubmit={handleAddContact}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: 10,
              marginBottom: 10,
              borderRadius: 12,
              background: '#f8ecd0',
              border: '1.5px solid #d9b56e',
            }}
          >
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
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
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
            <button type="submit" className="btn btn-emerald btn-sm" disabled={contactBusy}>
              <UserPlus size={14} />
              {contactBusy ? 'Adding...' : 'Save Family Contact'}
            </button>
          </form>
        )}

        {contacts.length === 0 ? (
          <div className="empty-state">No family contacts configured yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {contacts.map((contact) => (
              <div className="contact-row" key={contact.id}>
                <div className="contact-top">
                  <AvatarBadge name={contact.displayName} src={contact.avatarUrl} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 900 }}>
                      {contact.displayName}
                    </div>
                    <div
                      style={{
                        fontSize: '0.73rem',
                        color: 'var(--ink-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {contact.emailAddress}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-cream btn-sm"
                    onClick={() => handleDeleteContact(contact)}
                    title={`Remove ${contact.displayName}`}
                    aria-label={`Remove ${contact.displayName}`}
                  >
                    <Trash2 size={13} color="#a62a1f" />
                  </button>
                </div>

                <div className="contact-controls">
                  <label className="checkbox-row" style={{ fontSize: '0.72rem' }}>
                    <input
                      type="checkbox"
                      checked={contact.alwaysReviewInbound}
                      onChange={() => handleToggleContactFlag(contact, 'alwaysReviewInbound')}
                    />
                    Review In
                  </label>
                  <label className="checkbox-row" style={{ fontSize: '0.72rem' }}>
                    <input
                      type="checkbox"
                      checked={contact.alwaysReviewOutbound}
                      onChange={() => handleToggleContactFlag(contact, 'alwaysReviewOutbound')}
                    />
                    Review Out
                  </label>
                  <label
                    style={{
                      marginLeft: 'auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontWeight: 800,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    Max/hr:
                    <select
                      className="field-select"
                      style={{ width: 58, padding: '2px 5px', fontSize: '0.74rem' }}
                      value={contact.maxOutboundPerHour}
                      onChange={(e) => handleContactRateChange(contact, Number(e.target.value))}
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
    </section>
  );
};
