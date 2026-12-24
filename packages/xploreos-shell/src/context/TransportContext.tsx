import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  getActiveTransport,
  onActiveTransportChange,
  setActiveTransport,
  type RuntimeCapabilities,
  type XploreTransport,
} from '@xploreos/shared';

const TransportContext = createContext<XploreTransport | null>(null);

export interface TransportProviderProps {
  transport?: XploreTransport;
  children: React.ReactNode;
}

export const TransportProvider: React.FC<TransportProviderProps> = ({ transport, children }) => {
  if (transport && getActiveTransport() !== transport) {
    setActiveTransport(transport);
  }

  const [active, setActive] = useState<XploreTransport>(() => transport ?? getActiveTransport());

  useEffect(() => {
    if (transport && getActiveTransport() !== transport) {
      setActiveTransport(transport);
      setActive(transport);
    }
  }, [transport]);

  useEffect(() => {
    return onActiveTransportChange((next) => {
      setActive(next);
    });
  }, []);

  return <TransportContext.Provider value={active}>{children}</TransportContext.Provider>;
};

export function useTransport(): XploreTransport {
  const ctx = useContext(TransportContext);
  return ctx ?? getActiveTransport();
}

export function useCapabilities(): RuntimeCapabilities {
  return useTransport().capabilities;
}
