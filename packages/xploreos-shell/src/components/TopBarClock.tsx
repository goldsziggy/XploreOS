import React, { useEffect, useState } from 'react';

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export const TopBarClock: React.FC = React.memo(() => {
  const [clockText, setClockText] = useState<string>(() => formatClock(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = formatClock(new Date());
      setClockText((prev) => (prev === next ? prev : next));
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return <span className="xploreos-topbar-clock">{clockText}</span>;
});

TopBarClock.displayName = 'TopBarClock';
