import React from 'react';
import ReactDOM from 'react-dom/client';
import { setActiveTransport } from '@xploreos/shared';
import { DemoStageShell } from '../components/DemoStageShell.tsx';
import { ensureDemoState, SandboxDemoTransport } from '../engine/sandbox-transport.ts';

globalThis.__XPLOREOS_WEB_DEMO__ = true;
const transport = new SandboxDemoTransport('stage');
setActiveTransport(transport);

void ensureDemoState().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <DemoStageShell />
    </React.StrictMode>
  );
});
