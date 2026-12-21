import React from 'react';
import { Composition } from 'remotion';
import { DevlogComposition } from './DevlogComposition';
import { FPS, TOTAL_FRAMES } from './timeline';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Devlog16x9"
        component={DevlogComposition}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={1920}
        height={1080}
        defaultProps={{ layout: '16x9' as const }}
      />
      <Composition
        id="Devlog4x5"
        component={DevlogComposition}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={1080}
        height={1350}
        defaultProps={{ layout: '4x5' as const }}
      />
    </>
  );
};
