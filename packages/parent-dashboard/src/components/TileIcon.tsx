import React from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import {
  Clock,
  Coins,
  Cpu,
  FolderOpen,
  Gamepad2,
  MailCheck,
  Palette,
  Terminal,
} from 'lucide-react';

export const TileIcon: React.FC<{ id: GatewayTileId; size?: number }> = ({ id, size = 18 }) => {
  switch (id) {
    case 'screen-time':
      return <Clock size={size} />;
    case 'piggy-bank':
      return <Coins size={size} />;
    case 'today-school':
      return <FolderOpen size={size} />;
    case 'ask-sparky':
      return <Terminal size={size} />;
    case 'games':
      return <Gamepad2 size={size} />;
    case 'clubhouse-mail':
      return <MailCheck size={size} />;
    case 'theme-keys':
      return <Palette size={size} />;
    case 'mac-tailscale':
      return <Cpu size={size} />;
  }
};
