import React from 'react';
import {
  AGE_THEMES,
  DEFAULT_VISUAL_THEME,
  THEME_TOKENS,
  resolveAvatarGuideId,
  type AgeTheme,
  type PickerProfile,
  type VisualTheme,
} from '@xploreos/shared';
import { Coins, Compass, Lock, Mail, Rocket, ShieldCheck, Sparkles } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import { NewPinForm, PinPad } from './PinPad';
import { XploreLogo } from './XploreLogo';
import '../styles/gates-grid.css';

function resolveAgeTheme(theme?: string): AgeTheme {
  return AGE_THEMES.includes(theme as AgeTheme) ? (theme as AgeTheme) : 'explorers';
}

function formatAgeTierLabel(theme?: string): string {
  const resolved = resolveAgeTheme(theme);
  const tokens = THEME_TOKENS[resolved];
  const shortLabel = resolved === 'little' ? 'Little' : tokens.label;
  return `${shortLabel} · ${tokens.ages}`;
}

function accentForTheme(theme: AgeTheme): 'amber' | 'emerald' | 'sky' {
  if (theme === 'little') return 'amber';
  if (theme === 'adventurers') return 'sky';
  return 'emerald';
}

const GuidePortraitBadge: React.FC<{ guideId: string }> = ({ guideId }) => {
  return (
    <span className="xg-profile-guide-badge" title={`Guide: ${guideId}`} aria-hidden="true">
      <GuideSpriteAvatar
        guideId={guideId}
        size={24}
        radius={7}
        animation="idle"
        waveOnHover={false}
        className="xg-profile-guide-img"
      />
    </span>
  );
};

export interface ProfilePickerProps {
  profiles: PickerProfile[];
  visualTheme?: VisualTheme;
  unreadByChild?: Record<string, number>;
  mustChangePin: boolean;
  pinError: string | null;
  pinBusy?: boolean;
  showParentPin: boolean;
  onPickChild: (profile: PickerProfile) => void;
  onPickParent: () => void;
  onCancelParent: () => void;
  onSubmitPin: (pin: string) => void;
  onSubmitNewPin: (pin: string) => void;
}

export const ProfilePicker: React.FC<ProfilePickerProps> = ({
  profiles,
  visualTheme = DEFAULT_VISUAL_THEME,
  unreadByChild = {},
  mustChangePin,
  pinError,
  pinBusy = false,
  showParentPin,
  onPickChild,
  onPickParent,
  onCancelParent,
  onSubmitPin,
  onSubmitNewPin,
}) => {
  const useThreeCols = profiles.length >= 3;

  return (
    <div data-testid="profile-picker" className="xploreos-profile-picker xg-profile-picker">
      <div className="xg-picker-header">
        <XploreLogo
          variant="lockup"
          visualTheme={visualTheme}
          width={216}
          style={{ marginBottom: 4 }}
        />
        <h1 className="xg-picker-title">Who is exploring?</h1>
      </div>

      {showParentPin ? (
        <div className="xploreos-picker-pin-card xg-picker-pin-card">
          {mustChangePin ? (
            <NewPinForm error={pinError} busy={pinBusy} onSubmit={onSubmitNewPin} onCancel={onCancelParent} />
          ) : (
            <PinPad
              title="Parent PIN"
              detail="Enter PIN for Parent Mode."
              error={pinError}
              busy={pinBusy}
              onSubmit={onSubmitPin}
              onCancel={onCancelParent}
            />
          )}
        </div>
      ) : (
        <div className={`xg-profile-grid${useThreeCols ? ' xg-profile-grid--cols-3' : ''}`}>
          {profiles.map((profile) => {
            const isParent = profile.kind === 'parent';
            const unread = !isParent ? (unreadByChild[profile.id] ?? 0) : 0;
            const ageTheme = resolveAgeTheme(profile.theme);
            const hasCoins = !isParent && typeof profile.coins === 'number';
            const hasToday = !isParent && typeof profile.todayTotal === 'number' && profile.todayTotal > 0;
            const todayDone = profile.todayDone ?? 0;
            const todayTotal = profile.todayTotal ?? 0;
            const todayAllDone = hasToday && todayDone >= todayTotal;

            return (
              <button
                key={profile.id}
                type="button"
                data-testid={`profile-${profile.id}`}
                className="xg-profile-box"
                onClick={() => {
                  uiSfx.clickThunk();
                  if (isParent) onPickParent();
                  else onPickChild(profile);
                }}
              >
                <div className="xg-profile-top">
                  <div className="xg-profile-avatar-cluster">
                    <GuideSpriteAvatar
                      avatarUrl={profile.avatarUrl}
                      guideId={!isParent ? profile.guideId : undefined}
                      size={62}
                      radius={18}
                      animation="idle"
                      waveOnHover
                      className="xg-profile-avatar"
                      alt={`${profile.displayName} avatar`}
                      data-testid={`profile-avatar-${profile.id}`}
                    />
                    {!isParent &&
                    profile.guideId &&
                    resolveAvatarGuideId(profile.avatarUrl, profile.guideId) !== profile.guideId ? (
                      <GuidePortraitBadge guideId={profile.guideId} />
                    ) : null}
                  </div>
                  {unread > 0 ? (
                    <span
                      data-testid={`profile-unread-${profile.id}`}
                      className="xg-profile-unread"
                      aria-label={`${unread} unread mail`}
                    >
                      <Mail size={12} />
                      {unread}
                    </span>
                  ) : null}
                </div>

                <div className="xg-profile-identity">
                  <div className="xg-profile-name">{profile.displayName}</div>
                  <div className="xg-profile-tier">
                    {isParent ? 'Parent Console' : formatAgeTierLabel(profile.theme)}
                  </div>
                </div>

                <div className="xg-profile-bottom">
                  <span
                    className={`xg-icon-squircle ${
                      isParent ? 'accent-blue' : `accent-${accentForTheme(ageTheme)}`
                    }`}
                  >
                    {isParent ? (
                      <ShieldCheck size={17} />
                    ) : ageTheme === 'little' ? (
                      <Sparkles size={17} />
                    ) : ageTheme === 'adventurers' ? (
                      <Rocket size={17} />
                    ) : (
                      <Compass size={17} />
                    )}
                  </span>

                  <div className="xg-profile-pills">
                    {isParent ? (
                      <span className="xg-status-pill tone-neutral">
                        <Lock size={11} />
                        PIN Protected
                      </span>
                    ) : (
                      <>
                        {hasCoins ? (
                          <span className="xg-status-pill tone-warn">
                            <Coins size={11} />
                            {profile.coins} Coins
                          </span>
                        ) : null}
                        {hasToday ? (
                          <span className={`xg-status-pill ${todayAllDone ? 'tone-ok' : 'tone-neutral'}`}>
                            Today {todayDone}/{todayTotal}
                          </span>
                        ) : null}
                        {!hasCoins && !hasToday ? (
                          <span className="xg-status-pill tone-neutral">Start Session</span>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
