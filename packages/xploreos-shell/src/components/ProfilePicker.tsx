import React from 'react';
import type { PickerProfile } from '@xploreos/shared';
import { NewPinForm, PinPad } from './PinPad';

export const ProfilePicker: React.FC<{
  profiles: PickerProfile[];
  unreadByChild?: Record<string, number>;
  mustChangePin: boolean;
  pinError: string | null;
  showParentPin: boolean;
  onPickChild: (profile: PickerProfile) => void;
  onPickParent: () => void;
  onCancelParent: () => void;
  onSubmitPin: (pin: string) => void;
  onSubmitNewPin: (pin: string) => void;
}> = ({
  profiles,
  unreadByChild = {},
  mustChangePin,
  pinError,
  showParentPin,
  onPickChild,
  onPickParent,
  onCancelParent,
  onSubmitPin,
  onSubmitNewPin,
}) => (
  <div data-testid="profile-picker" className="xploreos-profile-picker">
    <div style={{ textAlign: 'center' }}>
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: '0.16em',
          color: 'var(--xplore-text-muted)',
          textTransform: 'uppercase',
        }}
      >
        XploreOS
      </div>
      <h1 style={{ margin: '8px 0 0', fontSize: 38, fontWeight: 700, letterSpacing: '-0.02em' }}>
        Who is exploring?
      </h1>
    </div>

    {showParentPin ? (
      <div
        className="xploreos-cc-tile xploreos-picker-pin-card"
        style={{
          background: 'var(--xplore-surface-elevated)',
          borderColor: 'var(--xplore-border-strong)',
          borderRadius: 20,
          padding: 26,
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.42)',
        }}
      >
        {mustChangePin ? (
          <NewPinForm error={pinError} onSubmit={onSubmitNewPin} />
        ) : (
          <PinPad
            title="Parent PIN"
            detail="Enter PIN for Parent Mode."
            error={pinError}
            onSubmit={onSubmitPin}
            onCancel={onCancelParent}
          />
        )}
      </div>
    ) : (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, justifyContent: 'center', maxWidth: 960 }}>
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            data-testid={`profile-${profile.id}`}
            className="xploreos-profile-card"
            onClick={() => (profile.kind === 'parent' ? onPickParent() : onPickChild(profile))}
          >
            <img
              src={profile.avatarUrl}
              alt=""
              style={{
                width: 112,
                height: 112,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid var(--xplore-border-strong)',
              }}
            />
            {profile.kind === 'child' && (unreadByChild[profile.id] ?? 0) > 0 ? (
              <span
                data-testid={`profile-unread-${profile.id}`}
                style={{
                  position: 'absolute',
                  top: 14,
                  right: 26,
                  minWidth: 24,
                  height: 24,
                  padding: '0 6px',
                  borderRadius: 999,
                  background: 'var(--xplore-semantic-stop)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 13,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {unreadByChild[profile.id]}
              </span>
            ) : null}
            <div style={{ fontSize: 20, fontWeight: 700 }}>{profile.displayName}</div>
            <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--xplore-text-muted)' }}>
              {profile.kind === 'parent' ? 'Parent Console' : 'Start session'}
            </div>
          </button>
        ))}
      </div>
    )}
  </div>
);
