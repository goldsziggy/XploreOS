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
  <div
    data-testid="profile-picker"
    style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 28,
      padding: 32,
      backgroundColor: '#0E1117',
      backgroundImage:
        'radial-gradient(ellipse 60% 50% at 62% 38%, rgba(196, 128, 62, 0.16) 0%, transparent 72%), radial-gradient(ellipse 56% 56% at 32% 58%, rgba(44, 108, 138, 0.16) 0%, transparent 74%)',
      color: '#F3F4F6',
    }}
  >
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.16em', color: '#9CA3AF', textTransform: 'uppercase' }}>
        XploreOS
      </div>
      <h1 style={{ margin: '8px 0 0', fontSize: 38, fontWeight: 700, letterSpacing: '-0.02em' }}>
        Who is exploring?
      </h1>
    </div>

    {showParentPin ? (
      <div
        className="xploreos-cc-tile"
        style={{
          background: 'var(--xplore-surface-elevated)',
          borderColor: 'var(--xplore-border-strong)',
          borderRadius: 20,
          padding: 26,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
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
            onClick={() => (profile.kind === 'parent' ? onPickParent() : onPickChild(profile))}
            style={{
              width: 196,
              padding: '20px 16px',
              borderRadius: 18,
              border: '1px solid rgba(255, 255, 255, 0.11)',
              background: 'rgba(20, 25, 34, 0.82)',
              backdropFilter: 'blur(16px)',
              cursor: 'pointer',
              color: '#F3F4F6',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              transition: 'transform 130ms ease, border-color 120ms ease, background 120ms ease',
            }}
          >
            <img
              src={profile.avatarUrl}
              alt=""
              style={{
                width: 112,
                height: 112,
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid rgba(255, 255, 255, 0.18)',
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
                  background: '#EF4444',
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
            <div style={{ fontSize: 13, fontWeight: 500, color: '#9CA3AF' }}>
              {profile.kind === 'parent' ? 'Parent Console' : 'Start session'}
            </div>
          </button>
        ))}
      </div>
    )}
  </div>
);
