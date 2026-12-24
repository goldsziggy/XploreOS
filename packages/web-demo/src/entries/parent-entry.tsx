import React from 'react';
import ReactDOM from 'react-dom/client';
import { setActiveTransport } from '@xploreos/shared';
import '@xploreos/parent-src/styles/gateway-tokens.css';
import '@xploreos/parent-src/styles.css';
import '@xploreos/parent-src/styles/gateway.css';
import ParentApp from '@xploreos/parent-src/App';
import { McpDemoCalloutOverlay } from '../components/McpDemoCallout.tsx';
import { DEMO_ADMIN_TOKEN } from '../engine/sandbox-helpers.ts';
import {
  ensureDemoState,
  installDemoFetchShim,
  SandboxDemoTransport,
} from '../engine/sandbox-transport.ts';

globalThis.__XPLOREOS_WEB_DEMO__ = true;

try {
  if (!sessionStorage.getItem('xploreos.dashboardToken')) {
    sessionStorage.setItem('xploreos.dashboardToken', DEMO_ADMIN_TOKEN);
  }
} catch {
  // Ignore private-mode storage restrictions
}

const transport = new SandboxDemoTransport('parent');
setActiveTransport(transport);
installDemoFetchShim(transport);

void ensureDemoState().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ParentApp />
      <McpDemoCalloutOverlay surface="parent" />
    </React.StrictMode>
  );
});
