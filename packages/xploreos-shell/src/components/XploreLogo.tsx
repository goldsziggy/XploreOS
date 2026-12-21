import React from 'react';
import type { VisualTheme } from '@xploreos/shared';

export type XploreLogoVariant = 'mark' | 'lockup' | 'compass';

export interface XploreLogoProps {
  variant: XploreLogoVariant;
  visualTheme?: VisualTheme;
  size?: number;
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
}

const LOCKUP_ASPECT_RATIO = 440 / 560;

export function resolveXploreLogoSrc(variant: XploreLogoVariant, visualTheme?: VisualTheme): string {
  if (variant === 'mark') return '/assets/branding/xploreos-mark.svg';
  if (variant === 'compass') return '/assets/branding/xploreos-compass-ring.svg';
  if (visualTheme === 'toybox' || visualTheme === 'fieldcraft' || visualTheme === 'maker') {
    return '/assets/branding/xploreos-lockup-light.svg';
  }
  return '/assets/branding/xploreos-lockup-dark.svg';
}

export const XploreLogo: React.FC<XploreLogoProps> = React.memo(
  ({ variant, visualTheme, size, width, height, className, style, alt }) => {
    const src = resolveXploreLogoSrc(variant, visualTheme);
    const defaultAlt =
      variant === 'lockup'
        ? 'XploreOS — EXPLORE · EXPERIENCE · ENJOY'
        : variant === 'compass'
          ? 'Compass'
          : 'XploreOS';

    let resolvedWidth: number | undefined;
    let resolvedHeight: number | undefined;

    if (variant === 'lockup') {
      resolvedWidth = width ?? size ?? (height ? Math.round(height / LOCKUP_ASPECT_RATIO) : 200);
      resolvedHeight = height ?? Math.round(resolvedWidth * LOCKUP_ASPECT_RATIO);
    } else {
      const square = size ?? width ?? height ?? 24;
      resolvedWidth = width ?? square;
      resolvedHeight = height ?? square;
    }

    return (
      <img
        src={src}
        alt={alt ?? defaultAlt}
        width={resolvedWidth}
        height={resolvedHeight}
        decoding="async"
        draggable={false}
        className={className}
        data-xplore-logo={variant}
        style={{
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
          userSelect: 'none',
          ...style,
        }}
      />
    );
  }
);

XploreLogo.displayName = 'XploreLogo';
