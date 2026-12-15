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
      gap: 22,
      padding: 28,
      background:
        'radial-gradient(circle at 50% 0%, #F8E7B8 0%, #E7C27A 42%, #8C5A2B 100%)',
      color: '#3B2412',
    }}
  >
    <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 1 }}>XploreOS</div>
    <h1 style={{ margin: 0, fontSize: 48, textAlign: 'center' }}>Who is exploring?</h1>
    {showParentPin ? (
      <div
        style={{
          background: '#FFF8E8',
          borderRadius: 28,
          padding: 24,
          border: '4px solid #C4842A',
        }}
      >
        {mustChangePin ? (
          <NewPinForm error={pinError} onSubmit={onSubmitNewPin} />
        ) : (
          <PinPad
            title="Parent PIN"
            detail="One PIN for the grown-up profile."
            error={pinError}
            onSubmit={onSubmitPin}
            onCancel={onCancelParent}
          />
        )}
      </div>
    ) : (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, justifyContent: 'center', maxWidth: 980 }}>
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            data-testid={`profile-${profile.id}`}
            onClick={() => (profile.kind === 'parent' ? onPickParent() : onPickChild(profile))}
            style={{
              width: 210,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: '#3B2412',
              position: 'relative',
            }}
          >
            <img
              src={profile.avatarUrl}
              alt=""
              style={{ width: 150, height: 150, borderRadius: '50%', objectFit: 'cover', background: '#fff' }}
            />
            {profile.kind === 'child' && (unreadByChild[profile.id] ?? 0) > 0 ? (
              <span
                data-testid={`profile-unread-${profile.id}`}
                style={{
                  position: 'absolute',
                  top: 8,
                  right: 28,
                  minWidth: 28,
                  height: 28,
                  padding: '0 6px',
                  borderRadius: 999,
                  background: '#DC3F37',
                  color: '#fff',
                  fontWeight: 900,
                  fontSize: 16,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {unreadByChild[profile.id]}
              </span>
            ) : null}
            <div style={{ marginTop: 8, fontSize: 24, fontWeight: 900 }}>{profile.displayName}</div>
            <div style={{ fontSize: 16, fontWeight: 800, opacity: 0.75 }}>
              {profile.kind === 'parent' ? 'Grown-up' : 'Tap to start'}
            </div>
          </button>
        ))}
      </div>
    )}
  </div>
);
