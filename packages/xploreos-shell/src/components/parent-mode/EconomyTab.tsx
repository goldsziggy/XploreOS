import React from 'react';
import { useParentMode } from './ParentModeContext';
import { EconomyLedgerPanel } from './EconomyLedgerPanel';
import { EconomyStorePanel } from './EconomyStorePanel';
import { EconomyQuestsPanel } from './EconomyQuestsPanel';

export const EconomyTab: React.FC = () => {
  const { child, currentSegment } = useParentMode();
  if (!child) {
    return <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>;
  }
  if (currentSegment === 'coins_ledger') return <EconomyLedgerPanel />;
  if (currentSegment === 'reward_store') return <EconomyStorePanel />;
  return <EconomyQuestsPanel />;
};
