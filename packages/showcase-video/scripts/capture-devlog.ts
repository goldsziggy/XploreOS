/**
 * XploreOS Dev Journal (v0.7) — Deterministic 2x/3x Retina Live Capture Harness
 *
 * Boots an isolated `@xploreos/agent` daemon with seeded multi-child demo data
 * (`Maximilian` & `Leo`, 42 Coins, Today 2/4, 41-week 23-course Balanced Kit,
 * Bridging Ten + Next Challenge worksheets, My Art SVG stamp, populated Games Library)
 * and drives real headless Chromium via CDP to capture crisp 2x desktop (2560x1600)
 * and 3x mobile (1170x2532) PNGs into `packages/showcase-video/public/captures/`.
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(PKG_ROOT, '../..');
const CAP_DIR = path.join(PKG_ROOT, 'public', 'captures');
const TMP_ROOT = path.join(PKG_ROOT, '.capture-tmp');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];
const CHROME_BIN = CHROME_CANDIDATES.find((p) => existsSync(p)) ?? 'chromium';
const KID_PORT = 4000;
const ADMIN_PORT = 8443;
const CDP_PORT = 9377;
const PIN = '2468';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class CdpClient {
  private ws: WebSocket;
  private id = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as {
        id?: number;
        result?: unknown;
        error?: { message?: string };
      };
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      }
    });
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = ++this.id;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = unknown>(expression: string): Promise<T> {
    const res = await this.send<{
      result?: { value?: T };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval failed: ${res.exceptionDetails.text ?? ''} ${res.exceptionDetails.exception?.description ?? ''}`);
    }
    return res.result?.value as T;
  }

  async shot(filename: string): Promise<void> {
    const { data } = await this.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(CAP_DIR, filename), Buffer.from(data, 'base64'));
    console.log(`[capture-devlog] Saved ${filename}`);
  }

  async waitFor(fnExpr: string, timeoutMs = 14000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await this.eval<boolean>(`Boolean((${fnExpr})())`).catch(() => false);
      if (ok) return true;
      await sleep(200);
    }
    console.warn(`[capture-devlog] waitFor timed out: ${fnExpr}`);
    return false;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function generateSyntheticWorksheetJpg(outPath: string): Promise<Buffer> {
  // Dynamically load sharp from xploreos-agent
  const sharpPath = path.join(REPO_ROOT, 'packages', 'xploreos-agent', 'node_modules', 'sharp', 'lib', 'index.js');
  const { default: sharp } = await import(`file:///${sharpPath.replace(/\\/g, '/')}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1550" viewBox="0 0 1200 1550">
    <rect width="1200" height="1550" fill="#6b5138"/>
    <g transform="translate(60,65) rotate(-0.5 540 710)">
      <rect x="0" y="0" width="1080" height="1420" rx="6" fill="#f1ece2"/>
      <text x="70" y="88" font-family="Arial, sans-serif" font-size="28" fill="#222">Name: Leo</text>
      <text x="690" y="88" font-family="Arial, sans-serif" font-size="28" fill="#222">Date: Today</text>
      <text x="540" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="44" fill="#111">Grade 1 Math: Bridging Ten</text>
      <text x="70" y="248" font-family="Arial, sans-serif" font-weight="700" font-size="32" fill="#222">Make a ten to add!</text>
      <g font-family="Arial, sans-serif" font-size="38" fill="#111">
        <text x="85" y="380">1. 8 + 5 = ______</text><text x="580" y="380">2. 9 + 6 = ______</text>
        <text x="85" y="520">3. 7 + 4 = ______</text><text x="580" y="520">4. 6 + 5 = ______</text>
        <text x="85" y="660">5. 9 + 3 = ______</text><text x="580" y="660">6. 8 + 7 = ______</text>
        <text x="85" y="800">7. 7 + 6 = ______</text><text x="580" y="800">8. 9 + 4 = ______</text>
        <text x="85" y="940">9. 8 + 4 = ______</text><text x="580" y="940">10. 5 + 8 = ______</text>
        <text x="85" y="1080">11. 6 + 7 = ______</text><text x="580" y="1080">12. 9 + 5 = ______</text>
      </g>
    </g>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
  await fs.writeFile(outPath, buf);
  return buf;
}

async function startAgent(): Promise<ChildProcess> {
  await fs.rm(TMP_ROOT, { recursive: true, force: true }).catch(() => {});
  await fs.mkdir(TMP_ROOT, { recursive: true });
  await fs.mkdir(CAP_DIR, { recursive: true });

  const agentEntry = path.join(REPO_ROOT, 'packages', 'xploreos-agent', 'dist', 'index.js');
  const child = spawn('node', [agentEntry], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      XPLOREOS_KID_PORT: String(KID_PORT),
      XPLOREOS_ADMIN_PORT: String(ADMIN_PORT),
      XPLOREOS_DATA_DIR: TMP_ROOT,
      XPLOREOS_DB_PATH: path.join(TMP_ROOT, 'devlog.sqlite'),
      XPLOREOS_DESK_ROOT: path.join(TMP_ROOT, 'desk'),
      XPLOREOS_PROFILES_ROOT: path.join(TMP_ROOT, 'profiles'),
      XPLOREOS_APPS_ROOT: path.join(TMP_ROOT, 'apps'),
      XPLOREOS_BACKUP_ROOT: path.join(TMP_ROOT, 'backups'),
      XPLOREOS_MAIL_MEDIA_DIR: path.join(TMP_ROOT, 'mail'),
      XPLOREOS_GROKBOT_MEDIA_DIR: path.join(TMP_ROOT, 'grokbot'),
      XPLOREOS_WORKSHEETS_DIR: path.join(TMP_ROOT, 'worksheets'),
      XPLOREOS_GDRIVE_SYNC_DIR: path.join(TMP_ROOT, 'gdrive'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Wait for :4070 health
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${KID_PORT}/api/kid/controls`);
      if (r.ok) return child;
    } catch {
      // retry
    }
    await sleep(250);
  }
  child.kill();
  throw new Error('Timed out waiting for isolated @xploreos/agent');
}

async function main(): Promise<void> {
  const agentProc = await startAgent();
  const chromeProfile = path.join(TMP_ROOT, 'chrome-prof');
  const chromeProc = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${chromeProfile}`,
      '--ignore-certificate-errors',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1280,800',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    let wsUrl = '';
    for (let i = 0; i < 40; i++) {
      try {
        const list = (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json())) as Array<{
          type?: string;
          webSocketDebuggerUrl?: string;
        }>;
        wsUrl = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? '';
        if (wsUrl) break;
      } catch {
        // retry
      }
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Chrome CDP did not start');

    const ws = new WebSocket(wsUrl);
    await new Promise<void>((res, rej) => {
      ws.addEventListener('open', () => res(), { once: true });
      ws.addEventListener('error', () => rej(new Error('CDP WS open failed')), { once: true });
    });
    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});

    // Suppress boot splash on normal capture navigations
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { sessionStorage.setItem('xploreos-booted', '1'); } catch {}`,
    });

    const KID_URL = `http://127.0.0.1:${KID_PORT}`;
    const ADMIN_URL = `https://127.0.0.1:${ADMIN_PORT}`;

    async function setView(width: number, height: number, scheme: 'light' | 'dark', dpr: number) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: dpr,
        mobile: width < 600,
      });
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      });
    }

    // =========================================================================
    // SEED REAL MULTI-CHILD DATA (Maximilian & Leo, 42 Coins, 41-week Balanced Kit)
    // =========================================================================
    const pinRes = (await fetch(`${ADMIN_URL}/api/admin/pin/first-run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPin: PIN }),
    }).then((r) => r.json())) as { token?: string };
    const token = pinRes.token ?? '';
    if (!token) throw new Error('Failed to obtain admin token');
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const ov = (await fetch(`${ADMIN_URL}/api/admin/overview`, { headers: authHeaders }).then((r) => r.json())) as {
      children?: Array<{ id: string; displayName: string }>;
    };
    const leoId = ov.children?.[0]?.id ?? 'child-explorer';

    // Update primary child -> Leo (42 Coins via -3 adjustment from 45 initial), obsidian, explorers
    await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ displayName: 'Leo', visualTheme: 'obsidian', theme: 'explorers', macKeyboardMode: true }),
    });
    await fetch(`${ADMIN_URL}/api/admin/coins/grant`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ profileId: leoId, delta: -3, note: 'Adjusted demo balance to 42 Coins' }),
    }).catch(() => {});

    // Create second child -> Maximilian (Adventurers, fieldcraft)
    await fetch(`${ADMIN_URL}/api/admin/children`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        displayName: 'Maximilian',
        theme: 'adventurers',
        visualTheme: 'fieldcraft',
        dailyLimitMinutes: 90,
      }),
    }).catch(() => {});

    // Enroll Leo in 2026 First-Grade Balanced Kit (41-week, 23-course curriculum plan!)
    const catalog = (await fetch(`${ADMIN_URL}/api/admin/curriculum/catalog`, { headers: authHeaders }).then((r) =>
      r.json()
    )) as { kits?: Array<{ id: string; slug: string }> };
    const firstGradeKit = catalog.kits?.find((k) => /first|grade-1|balanced/i.test(k.slug || k.id)) ?? catalog.kits?.[0];
    if (firstGradeKit) {
      await fetch(`${ADMIN_URL}/api/admin/curriculum/enroll-kit`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ profileId: leoId, kitId: firstGradeKit.id }),
      }).catch(() => {});
    }

    // Seed Desk/My Art/ SVG stamp + Desk/My Stories/ story
    const stampSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" rx="16" fill="#FAF7F0"/><path d="M22 118 H138 M34 118 V76 C34 58 60 58 60 76 V118 M68 118 V76 C68 58 94 58 94 76 V118 M102 118 V76 C102 58 128 58 128 76 V118 M24 54 H136 M24 44 H136" fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round"/><text x="80" y="144" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#18181B">AQUEDUCT STAMP</text></svg>`;
    const sharpPath = path.join(REPO_ROOT, 'packages', 'xploreos-agent', 'node_modules', 'sharp', 'lib', 'index.js');
    const { default: sharp } = await import(`file:///${sharpPath.replace(/\\/g, '/')}`);
    const stampPngB64 = (await sharp(Buffer.from(stampSvg)).png().toBuffer()).toString('base64');
    await fetch(`${KID_URL}/api/kid/files/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: 'My Art',
        name: 'Roman_Aqueduct_Stamp.png',
        dataUrl: `data:image/png;base64,${stampPngB64}`,
      }),
    }).catch(() => {});
    await fetch(`${KID_URL}/api/kid/files/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folder: 'My Stories',
        name: 'Roman_Aqueduct_Notes.doc',
        content:
          'Roman Aqueducts — Field Notes\n\nBy Leo\n\nStone arches carried fresh spring water across miles of hills and valleys into ancient cities.\n\nThe ancient aqueduct carried water across the valley.',
      }),
    }).catch(() => {});

    // Seed Bridging Ten Worksheet (12 problems)
    const wsPhotoPath = path.join(TMP_ROOT, 'Bridging_Ten_Worksheet.jpg');
    const wsPhotoBuf = await generateSyntheticWorksheetJpg(wsPhotoPath);
    const ingested = (await fetch(`${ADMIN_URL}/api/admin/worksheets/ingest`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        profileId: leoId,
        title: 'Bridging Ten Worksheet',
        subject: 'math',
        gradeBand: '1',
        rewardCoins: 15,
        filename: 'Bridging_Ten_Worksheet.jpg',
        mimeType: 'image/jpeg',
        files: [{ filename: 'Bridging_Ten_Worksheet.jpg', mimeType: 'image/jpeg', dataBase64: wsPhotoBuf.toString('base64') }],
      }),
    }).then((r) => r.json())) as { worksheet: { id: string } };
    const wsId = ingested.worksheet.id;

    const exactProblems: Array<[string, string, number, number]> = [
      ['8 + 5', '13', 0.345, 0.252], ['9 + 6', '15', 0.775, 0.252],
      ['7 + 4', '11', 0.345, 0.340], ['6 + 5', '11', 0.775, 0.340],
      ['9 + 3', '12', 0.345, 0.428], ['8 + 7', '15', 0.775, 0.428],
      ['7 + 6', '13', 0.345, 0.516], ['9 + 4', '13', 0.775, 0.516],
      ['8 + 4', '12', 0.345, 0.604], ['5 + 8', '13', 0.775, 0.604],
      ['6 + 7', '13', 0.345, 0.692], ['9 + 5', '14', 0.775, 0.692],
    ];
    await fetch(`${ADMIN_URL}/api/admin/worksheets/${encodeURIComponent(wsId)}/fields`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Bridging Ten Worksheet',
        subject: 'math',
        gradeBand: '1',
        skillTag: 'addition_bridging_ten',
        rewardCoins: 15,
        fields: exactProblems.map(([eq, , x, y], idx) => ({
          id: `q${idx + 1}`,
          index: idx + 1,
          page: 0,
          kind: 'number_box',
          rectPct: { x, y, w: 0.11, h: 0.044 },
          promptSummary: `${idx + 1}. ${eq} = [ ]`,
          maxLength: 3,
          tabOrder: idx,
        })),
        answerKey: exactProblems.map(([eq, ans], idx) => ({
          fieldId: `q${idx + 1}`,
          acceptedAnswers: [ans],
          gradingMode: 'exact_number',
          socraticHintSeeds: [
            `Look at box #${idx + 1} (${eq}): how many more does 8 need to make 10 first?`,
            `Split 7 into 2 + 5 so 8 + 2 makes 10 — now what is 10 + 5?`,
            `Count 2 hops to reach 10 on a ten-frame, then add the remaining 5.`,
          ],
        })),
      }),
    });

    // =========================================================================
    // CAPTURE 03a: Mobile :8443 Light Mode — Worksheets Confirm (390x844 @3x)
    // =========================================================================
    await setView(390, 844, 'light', 3);
    await cdp.send('Page.navigate', { url: `${ADMIN_URL}/` });
    await sleep(900);
    await cdp.eval(`sessionStorage.setItem('xploreos.dashboardToken', ${JSON.stringify(token)}); location.hash = '#tile=today-school&tab=worksheets'; location.reload();`);
    await cdp.waitFor(`() => document.body.innerText.includes('Snap Worksheet Photo')`);
    await sleep(600);
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Confirm|Review Boxes/i.test(b.innerText));
      if (btn) btn.click();
    })()`);
    await cdp.waitFor(`() => document.body.innerText.includes('Confirm Fillable PDF')`);
    await sleep(900);
    await cdp.shot('03a-parent-worksheets-light.png');

    // Assign Bridging Ten Worksheet to Today
    await fetch(`${ADMIN_URL}/api/admin/worksheets/${encodeURIComponent(wsId)}/assign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ rewardCoins: 15, addToChecklist: true }),
    });

    // =========================================================================
    // CAPTURE 01: ProfilePicker (Maximilian & Leo) + Obsidian Desktop & About XploreOS
    // =========================================================================
    await setView(1280, 800, 'dark', 2);
    await cdp.send('Page.navigate', { url: `${KID_URL}/` });
    await cdp.waitFor(`() => document.body.innerText.includes('Leo') && document.body.innerText.includes('Maximilian')`);
    await sleep(600);
    await cdp.shot('01a-picker.png');

    // Enter Leo's desktop
    await cdp.eval(`(() => {
      const card = Array.from(document.querySelectorAll('button, [role="button"]')).find(el => /Leo/i.test(el.innerText) && /Coins/i.test(el.innerText));
      if (card) card.click();
    })()`);
    await cdp.waitFor(`() => document.body.innerText.includes('TODAY')`);
    await sleep(700);
    // Close default Compass window, open X menu -> About XploreOS · Telemetry
    await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
    await sleep(300);
    await cdp.eval(`(() => {
      const xBtn = document.querySelector('header button, .menubar button, [aria-label*="XploreOS"]');
      if (xBtn) xBtn.click();
    })()`);
    await sleep(350);
    await cdp.eval(`(() => {
      const about = Array.from(document.querySelectorAll('button, [role="menuitem"]')).find(b => /About XploreOS/i.test(b.innerText));
      if (about) about.click();
    })()`);
    await sleep(900);
    await cdp.shot('01b-desktop-about.png');

    // =========================================================================
    // CAPTURE 02: StoryWriter + XploreFinder (My Art) + ClubhouseMail + DictationHud
    // =========================================================================
    await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
    await sleep(300);
    // Open Story Writer, Finder (My Art), and Clubhouse Mail
    await cdp.eval(`(() => {
      const dock = Array.from(document.querySelectorAll('[class*="dock"] button, [aria-label="Dock"] button'));
      const finder = dock.find(b => /Finder|Files/i.test(b.getAttribute('aria-label') || b.title || '')) || dock[0];
      const writer = dock.find(b => /Story|Docs|Write/i.test(b.getAttribute('aria-label') || b.title || '')) || dock[3];
      const mail = dock.find(b => /Mail/i.test(b.getAttribute('aria-label') || b.title || '')) || dock[5];
      finder?.click();
      setTimeout(() => mail?.click(), 180);
      setTimeout(() => writer?.click(), 360);
    })()`);
    await sleep(1400);
    // Switch Finder to My Art if visible
    await cdp.eval(`(() => {
      const art = Array.from(document.querySelectorAll('button')).find(b => /^My Art$/i.test(b.innerText.trim()));
      if (art) art.click();
    })()`);
    await sleep(600);
    await cdp.shot('02a-writer-finder-mail.png');

    // Toggle Dot Grid / Lined in Story Writer and inject realistic Moonshine dictation sentence
    await cdp.eval(`(() => {
      const ta = document.querySelector('textarea');
      if (ta) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        setter?.call(ta, 'Roman Aqueducts — Field Notes\\n\\nStone arches carried fresh spring water across miles of hills.\\n\\nThe ancient aqueduct carried water across the valley.');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
      }
      const gridBtn = Array.from(document.querySelectorAll('button')).find(b => /Lined|Grid/i.test(b.innerText));
      if (gridBtn) gridBtn.click();
    })()`);
    await sleep(450);
    // Trigger a live dictation HUD overlay state via local dev endpoint if available, or verify clean capture
    await fetch(`${KID_URL}/api/kid/dictation/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'injected',
        text: 'The ancient aqueduct carried water across the valley.',
      }),
    }).catch(() => {});
    await sleep(500);
    await cdp.shot('02b-writer-dictation.png');

    // =========================================================================
    // CAPTURE 03b: XplorePreview Obsidian + Amber Compass Pulse (11/12 filled)
    // =========================================================================
    await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
    await sleep(300);
    const elevenOfTwelve = {
      q1: '13', q2: '15', q3: '11', q4: '11', q5: '12', q6: '',
      q7: '13', q8: '13', q9: '12', q10: '13', q11: '13', q12: '14',
    };
    await fetch(`${KID_URL}/api/kid/worksheets/${encodeURIComponent(wsId)}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savedValues: elevenOfTwelve }),
    });
    await cdp.eval(`(() => {
      const card = Array.from(document.querySelectorAll('button, [role="button"]')).find(el => /Bridging Ten/i.test(el.innerText));
      if (card) { card.scrollIntoView({ block: 'center' }); card.click(); }
    })()`);
    await cdp.waitFor(`() => document.body.innerText.includes('XplorePreview') && document.body.innerText.includes('Nudge Me')`);
    await sleep(1600);
    await cdp.eval(`(() => {
      const inp = document.querySelector('input[data-field-id="q6"]') || document.querySelectorAll('[data-testid="xplore-preview"] input')[5];
      if (inp) inp.focus();
    })()`);
    await sleep(300);
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Nudge Me/i.test(b.innerText));
      if (btn) btn.click();
    })()`);
    await sleep(1200);
    await cdp.shot('03b-xplore-preview-obsidian.png');

    // Submit 11/12 (put '14' in q6 so score is exact 11/12!) & generate Next Challenge vector PDF
    await fetch(`${KID_URL}/api/kid/worksheets/${encodeURIComponent(wsId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ savedValues: { ...elevenOfTwelve, q6: '14' } }),
    });
    const followup = (await fetch(`${ADMIN_URL}/api/admin/worksheets/${encodeURIComponent(wsId)}/generate-followup`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'next_challenge' }),
    }).then((r) => r.json())) as { worksheet: { id: string } };
    const nextWsId = followup.worksheet.id;
    await fetch(`${ADMIN_URL}/api/admin/worksheets/${encodeURIComponent(nextWsId)}/assign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ rewardCoins: 15, addToChecklist: true }),
    });

    // =========================================================================
    // CAPTURE 04: Curriculum Apps Driven by Compass Socratic MCP
    // =========================================================================
    async function launchFromAppsLauncher(searchRegex: string, shotName: string, afterOpen?: () => Promise<void>) {
      await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
      await sleep(300);
      await cdp.eval(`(() => {
        const dock = Array.from(document.querySelectorAll('[class*="dock"] button, [aria-label="Dock"] button'));
        const appsBtn = dock.find(b => /Apps|Launch/i.test(b.getAttribute('aria-label') || b.title || '')) || dock[1];
        appsBtn?.click();
      })()`);
      await sleep(750);
      await cdp.eval(`(() => {
        const re = new RegExp(${JSON.stringify(searchRegex)}, 'i');
        const btn = Array.from(document.querySelectorAll('button')).find(b => re.test(b.innerText));
        if (btn) btn.click();
      })()`);
      await sleep(1300);
      if (afterOpen) await afterOpen();
      await cdp.shot(shotName);
    }

    // 04a: Symmetry Deck 12 (luk-logic-deck) in Obsidian -> Flip Case + Nudge Me
    await launchFromAppsLauncher('Symmetry Deck|LUK|Logic Deck', '04a-symmetry-deck-mcp.png', async () => {
      await cdp.eval(`(() => {
        const flip = Array.from(document.querySelectorAll('button')).find(b => /Flip Case|Flip/i.test(b.innerText));
        if (flip) flip.click();
      })()`);
      await sleep(500);
      await cdp.eval(`(() => {
        const nudge = Array.from(document.querySelectorAll('button')).find(b => /Nudge Me/i.test(b.innerText));
        if (nudge) nudge.click();
      })()`);
      await sleep(1100);
    });

    // 04b: Phonogram & Chunk Studio in Fieldcraft -> Nudge Me ([mcp: phonogram.place_tiles])
    await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ visualTheme: 'fieldcraft' }),
    });
    await sleep(450);
    await launchFromAppsLauncher('Phonogram|Chunk Studio', '04b-phonogram-studio-mcp.png', async () => {
      await cdp.eval(`(() => {
        const nudge = Array.from(document.querySelectorAll('button')).find(b => /Nudge Me/i.test(b.innerText));
        if (nudge) nudge.click();
      })()`);
      await sleep(1100);
    });

    // 04c: Ancient Chronicle + ScrunchMap Radio Caller in Maker theme
    await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ visualTheme: 'maker' }),
    });
    await sleep(450);
    await launchFromAppsLauncher('Ancient Chronicle|Chronicle', '04c-ancient-chronicle-scrunchmap.png', async () => {
      // Also open ScrunchMap Radio Caller beside it if not auto-opened
      await cdp.eval(`(() => {
        const scrunchBtn = Array.from(document.querySelectorAll('button')).find(b => /ScrunchMap|Radio Caller|Compass Map/i.test(b.innerText));
        if (scrunchBtn) scrunchBtn.click();
      })()`);
      await sleep(600);
      await cdp.eval(`(() => {
        const nudge = Array.from(document.querySelectorAll('button')).find(b => /Nudge Me/i.test(b.innerText));
        if (nudge) nudge.click();
      })()`);
      await sleep(1100);
    });

    // 03d: XplorePreview in Fieldcraft opening newly compiled Next Challenge vector PDF
    await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ visualTheme: 'fieldcraft' }),
    });
    await sleep(450);
    await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
    await sleep(350);
    await cdp.eval(`(() => {
      const card = Array.from(document.querySelectorAll('button, [role="button"]')).find(el => /Two-Digit|Regrouping|Story Sums/i.test(el.innerText));
      if (card) { card.scrollIntoView({ block: 'center' }); card.click(); }
    })()`);
    await cdp.waitFor(`() => document.body.innerText.includes('XplorePreview')`);
    await sleep(1500);
    await cdp.shot('03d-xplore-preview-fieldcraft.png');

    // =========================================================================
    // CAPTURE 05: Games — Library & LaunchBox 3D GameOpenBox + Two-Page Manual
    // =========================================================================
    await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ visualTheme: 'obsidian' }),
    });
    await sleep(400);
    await cdp.eval(`document.querySelectorAll('.mac-dot.red, button[aria-label*="Close"]').forEach(b => b.click())`);
    await sleep(300);
    await cdp.eval(`(() => {
      const dock = Array.from(document.querySelectorAll('[class*="dock"] button, [aria-label="Dock"] button'));
      const gamesBtn = dock.find(b => /Game/i.test(b.getAttribute('aria-label') || b.title || '')) || dock[2];
      gamesBtn?.click();
    })()`);
    await sleep(1400);
    await cdp.shot('05a-games-library.png');

    // Click Open Box (I) -> 3D PhysicalMediaStage
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Open Box/i.test(b.innerText));
      if (btn) btn.click();
    })()`);
    await sleep(1100);
    await cdp.shot('05b-game-open-box.png');

    // Click Open Manual (M) -> Two-page Daylight Ivory Manual with Read Aloud
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Open Manual/i.test(b.innerText));
      if (btn) btn.click();
    })()`);
    await sleep(900);
    await cdp.shot('05c-game-manual.png');

    // =========================================================================
    // CAPTURE 06a-d: Aligned 4-Theme Live Switch (Obsidian -> Toybox -> Fieldcraft -> Maker)
    // =========================================================================
    await cdp.eval(`(() => {
      const closeManual = Array.from(document.querySelectorAll('button')).find(b => /Close Manual|Back to Box/i.test(b.innerText));
      if (closeManual) closeManual.click();
    })()`);
    await sleep(300);
    await cdp.eval(`(() => {
      const backShelf = Array.from(document.querySelectorAll('button')).find(b => /Back to Library|Library/i.test(b.innerText));
      if (backShelf) backShelf.click();
    })()`);
    await sleep(450);

    for (const [slug, outName] of [
      ['obsidian', '06a-theme-obsidian.png'],
      ['toybox', '06b-theme-toybox.png'],
      ['fieldcraft', '06c-theme-fieldcraft.png'],
      ['maker', '06d-theme-maker.png'],
    ] as const) {
      await fetch(`${ADMIN_URL}/api/admin/children/${encodeURIComponent(leoId)}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ visualTheme: slug }),
      });
      await sleep(600);
      await cdp.shot(outName);
    }

    // =========================================================================
    // CAPTURE 03c & 06e-i: Mobile :8443 Parent Gateway (390x844 @3x Light & Dark)
    // =========================================================================
    await setView(390, 844, 'light', 3);
    await cdp.send('Page.navigate', { url: `${ADMIN_URL}/` });
    await sleep(900);
    await cdp.eval(`sessionStorage.setItem('xploreos.dashboardToken', ${JSON.stringify(token)}); location.hash = ''; location.reload();`);
    await sleep(1100);
    await cdp.shot('06e-parent-hub-light.png');

    await setView(390, 844, 'dark', 3);
    await cdp.eval(`location.hash = ''; location.reload();`);
    await sleep(1100);
    await cdp.shot('06f-parent-hub-dark.png');

    // 03c: 11/12 Auto-graded worksheet review card (Dark Mode)
    await cdp.eval(`location.hash = '#tile=today-school&tab=review'; location.reload();`);
    await cdp.waitFor(`() => document.body.innerText.includes('11/12') || document.body.innerText.includes('Approve')`);
    await sleep(900);
    await cdp.shot('03c-parent-review-dark.png');

    // 06g: Curriculum Store (click Enroll 23 Courses so 41-week plan is live)
    await cdp.eval(`location.hash = '#tile=today-school&tab=store'; location.reload();`);
    await sleep(1100);
    await cdp.shot('06g-parent-curriculum-store.png');
    await cdp.eval(`(() => {
      const enrollBtn = Array.from(document.querySelectorAll('button')).find(b => /Enroll 23 Courses/i.test(b.innerText));
      if (enrollBtn) enrollBtn.click();
    })()`);
    await sleep(1200);

    // 06h: CommandPill -> COMPASS MCP ACTION PREVIEW weekday load diff card (switch to Pacing tab + propose rebalance!)
    await cdp.eval(`location.hash = '#tile=today-school&tab=pacing'; location.reload();`);
    await sleep(1000);
    await fetch(`${ADMIN_URL}/api/admin/curriculum/mcp/propose`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        profileId: leoId,
        instruction: 'Move Friday math to Tuesday so Friday is lighter',
      }),
    }).catch(() => {});
    await sleep(1100);
    await cdp.shot('06h-parent-mcp-diff.png');

    // 06i: Ask Compass -> terminal (gbot doctor)
    await cdp.eval(`location.hash = '#tile=ask-compass&tab=terminal'; location.reload();`);
    await sleep(1200);
    await cdp.shot('06i-parent-terminal.png');

    cdp.close();
    console.log('[capture-devlog] ALL 2x/3x RETINA DEVLOG CAPTURES COMPLETE!');
  } finally {
    chromeProc.kill();
    agentProc.kill();
    await fs.rm(TMP_ROOT, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('[capture-devlog] FAILED:', err);
  process.exit(1);
});
