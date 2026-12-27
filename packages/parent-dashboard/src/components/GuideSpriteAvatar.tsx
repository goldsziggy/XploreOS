import React, { useState } from 'react';
import {
  ANIMATED_GUIDE_META,
  guidePortraitUrl,
  guideSpriteSheetUrl,
  resolveAvatarGuideId,
  type AnimatedGuideId,
} from '@xploreos/shared';
import '../sprite-avatar.css';

export type SpriteAvatarAnimation = 'idle' | 'talk' | 'wave' | 'cheer' | 'think' | 'walk';

export interface GuideSpriteAvatarProps {
  guideId?: string | null;
  avatarUrl?: string | null;
  size?: number;
  animation?: SpriteAvatarAnimation;
  waveOnHover?: boolean;
  radius?: number | string;
  background?: string;
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
  title?: string;
}

export const GuideSpriteAvatar: React.FC<GuideSpriteAvatarProps> = React.memo(({
  guideId,
  avatarUrl,
  size = 44,
  animation = 'idle',
  waveOnHover = true,
  radius = 12,
  background,
  className = '',
  style,
  alt = '',
  title,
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
        data-guide-id={resolvedGuide}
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
      data-guide-id={resolvedGuide}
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
