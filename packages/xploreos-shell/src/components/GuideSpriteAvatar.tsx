import React, { useState } from 'react';
import {
  ANIMATED_GUIDE_META,
  guidePortraitUrl,
  guideSpriteSheetUrl,
  resolveAvatarGuideId,
  type AnimatedGuideId,
} from '@xploreos/shared';
import '../styles/sprite-avatar.css';

export type SpriteAvatarAnimation = 'idle' | 'talk' | 'wave' | 'cheer' | 'think' | 'walk';

export interface GuideSpriteAvatarProps {
  /** Direct guide ID ('tumble' | 'wren' | 'juniper' | 'bramble' | 'pebble'). */
  guideId?: string | null;
  /** Profile or contact avatar URL (legacy /assets/avatar-* or /games/guides/*). */
  avatarUrl?: string | null;
  /** Render size in CSS pixels (width and height). */
  size?: number;
  /** Sprite animation row to play. Defaults to 'idle'. */
  animation?: SpriteAvatarAnimation;
  /** Wave cheerfully when hovered (or when an ancestor button is hovered). */
  waveOnHover?: boolean;
  /** Border radius (px or CSS string like '50%'). Defaults to 14. */
  radius?: number | string;
  /** Optional subtle tinted frame background. Defaults to guide accent tint. */
  background?: string;
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
  title?: string;
  'data-testid'?: string;
}

export const GuideSpriteAvatar: React.FC<GuideSpriteAvatarProps> = React.memo(({
  guideId,
  avatarUrl,
  size = 56,
  animation = 'idle',
  waveOnHover = true,
  radius = 14,
  background,
  className = '',
  style,
  alt = '',
  title,
  'data-testid': testId,
}) => {
  const resolvedGuide: AnimatedGuideId = resolveAvatarGuideId(avatarUrl, guideId);
  const meta = ANIMATED_GUIDE_META[resolvedGuide];
  const [sheetFailed, setSheetFailed] = useState(false);

  const containerStyle: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius,
    background: background ?? meta.accentBg,
    ...style,
  };

  if (sheetFailed || (size <= 32 && animation === 'idle')) {
    return (
      <span
        className={`xplore-sprite-avatar ${className}`.trim()}
        style={containerStyle}
        title={title}
        data-testid={testId}
        data-guide-id={resolvedGuide}
        data-sprite-animation={animation}
      >
        <img
          src={guidePortraitUrl(resolvedGuide)}
          alt={alt}
          width={size}
          height={size}
          decoding="async"
          draggable={false}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      </span>
    );
  }

  return (
    <span
      className={`xplore-sprite-avatar xplore-sprite-avatar--${animation}${waveOnHover ? ' xplore-sprite-avatar--wave-hover' : ''} ${className}`.trim()}
      style={containerStyle}
      title={title}
      data-testid={testId}
      data-guide-id={resolvedGuide}
      data-sprite-animation={animation}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <img
        src={guideSpriteSheetUrl(resolvedGuide)}
        alt=""
        className="xplore-sprite-avatar-sheet"
        decoding="async"
        draggable={false}
        onError={() => setSheetFailed(true)}
      />
    </span>
  );
});

GuideSpriteAvatar.displayName = 'GuideSpriteAvatar';
