/**
 * Next-Word Loom — Dynamic Illustrated SVG Scene Engine
 */

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function renderScene(dom, state) {
  const r = state.round;
  if (!r) return;

  if (r.mode === 'steering') {
    dom.targetSpecRow.style.display = 'flex';
    const chosenSet = new Set(state.chosenAnchors);
    dom.targetSpecRow.innerHTML = r.targetAttributes
      .map((attr) => {
        const hit = chosenSet.has(attr.value);
        return `<span class="xg-pill ${hit ? 'ok' : ''}">${hit ? '✓' : '○'} ${esc(attr.key)}: ${esc(attr.value)}</span>`;
      })
      .join('');
  } else {
    dom.targetSpecRow.style.display = 'none';
  }

  const [bg1, bg2, acc] = r.palette || ['#0f172a', '#1e293b', '#38bdf8'];
  let badge = r.domainLabel;
  let fgArt = '';
  let statusOverlay = '';

  if (r.mode === 'homograph') {
    const m = r.meanings[state.activeMeaningKey];
    badge = m.label;
    fgArt = homographSceneSvg(m.scene);
  } else {
    fgArt = domainSceneSvg(r.domainId, r.subject, state.chosenWord || r.targetWord);
  }

  if (state.simResult?.status === 'loop') {
    statusOverlay = `
      <g transform="translate(180 88)">
        <circle r="44" fill="rgba(239,68,68,0.22)" stroke="#ef4444" stroke-width="4" stroke-dasharray="10 6"/>
        <text y="-6" text-anchor="middle" font-size="14" font-weight="800" fill="#fecaca">LOOP!</text>
        <text y="16" text-anchor="middle" font-size="12" font-family="monospace" font-weight="800" fill="#ffffff">${esc(r.loopWord)} ${esc(r.loopWord)} ${esc(r.loopWord)}</text>
      </g>`;
  } else if (state.simResult?.status === 'nonsense') {
    statusOverlay = `
      <g transform="translate(180 88)">
        <polygon points="0,-46 14,-14 48,-10 20,12 30,44 0,24 -30,44 -20,12 -48,-10 -14,-14" fill="#f59e0b" opacity="0.92"/>
        <text y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#0f172a">WILD GLITCH!</text>
      </g>`;
  } else if (state.chosenBand === 'wild' && state.chosenWord) {
    statusOverlay = `
      <g transform="translate(274 52)">
        <rect x="-66" y="-20" width="132" height="36" rx="18" fill="#f59e0b" stroke="#0f172a" stroke-width="2"/>
        <text y="3" text-anchor="middle" font-size="13" font-weight="900" fill="#0f172a">✨ ${esc(state.chosenWord)}!</text>
      </g>`;
  } else if (state.solved) {
    const label = r.mode === 'morphology' ? r.assembledWord : state.chosenWord || r.solution?.anchors?.join(' · ');
    statusOverlay = `
      <g transform="translate(180 152)">
        <rect x="-125" y="-18" width="250" height="30" rx="15" fill="#10b981"/>
        <text y="2" text-anchor="middle" font-size="13" font-weight="800" fill="#ffffff">✓ ${esc(label)}</text>
      </g>`;
  }

  dom.sceneStage.innerHTML = `
    <svg viewBox="0 0 360 180" role="img" aria-label="${esc(badge)}">
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="360" height="180" fill="url(#skyGrad)"/>
      <circle cx="310" cy="36" r="22" fill="${acc}" opacity="0.25"/>
      <circle cx="48" cy="32" r="14" fill="${acc}" opacity="0.16"/>
      ${fgArt}
      <rect x="10" y="10" width="${Math.min(210, badge.length * 8 + 26)}" height="24" rx="12" fill="rgba(15,23,42,0.72)"/>
      <text x="22" y="26" font-size="11.5" font-weight="800" fill="#f8fafc">${esc(badge)}</text>
      ${statusOverlay}
    </svg>
  `;
}

function domainSceneSvg(domainId, subject, propWord) {
  switch (domainId) {
    case 'space':
      return `
        <circle cx="70" cy="48" r="2" fill="#fff"/><circle cx="140" cy="28" r="2.5" fill="#fde047"/><circle cx="240" cy="40" r="2" fill="#fff"/><circle cx="290" cy="70" r="2" fill="#bae6fd"/>
        <circle cx="275" cy="118" r="34" fill="#38bdf8" opacity="0.85"/>
        <ellipse cx="275" cy="118" rx="54" ry="12" fill="none" stroke="#fde047" stroke-width="3"/>
        <g transform="translate(116 96)">
          <rect x="-24" y="-14" width="48" height="28" rx="14" fill="#e2e8f0" stroke="#0f172a" stroke-width="2"/>
          <circle cx="4" cy="-2" r="10" fill="#0ea5e9"/>
          <polygon points="-24,-6 -38,-14 -34,0 -38,14 -24,6" fill="#f97316"/>
        </g>
        <text x="116" y="142" text-anchor="middle" font-size="11.5" font-weight="800" fill="#e0f2fe">${esc(subject)}</text>`;
    case 'ocean':
      return `
        <path d="M0 128 Q60 112 120 128 T240 128 T360 128 L360 180 L0 180 Z" fill="#0284c7" opacity="0.65"/>
        <circle cx="90" cy="72" r="6" fill="none" stroke="#bae6fd" stroke-width="2"/><circle cx="106" cy="54" r="4" fill="none" stroke="#bae6fd" stroke-width="2"/>
        <g transform="translate(170 96)">
          <ellipse rx="42" ry="20" fill="#38bdf8" stroke="#082f49" stroke-width="2"/>
          <polygon points="-40,0 -58,-14 -58,14" fill="#0ea5e9"/>
          <circle cx="20" cy="-4" r="4" fill="#082f49"/>
        </g>
        <path d="M270 165 Q280 120 268 96 M294 165 Q306 125 292 102" stroke="#10b981" stroke-width="7" stroke-linecap="round" fill="none"/>
        <text x="170" y="142" text-anchor="middle" font-size="11.5" font-weight="800" fill="#e0f2fe">${esc(subject)} · ${esc(propWord || '')}</text>`;
    case 'forest':
    case 'garden':
      return `
        <rect x="0" y="132" width="360" height="48" fill="#15803d"/>
        <polygon points="72,134 96,62 120,134" fill="#166534"/><polygon points="246,134 274,56 302,134" fill="#14532d"/>
        <circle cx="180" cy="108" r="24" fill="#f97316" stroke="#1c1917" stroke-width="2"/>
        <polygon points="162,92 168,72 178,88" fill="#f97316"/><polygon points="198,92 192,72 182,88" fill="#f97316"/>
        <circle cx="172" cy="106" r="3" fill="#0f172a"/><circle cx="188" cy="106" r="3" fill="#0f172a"/>
        <text x="180" y="154" text-anchor="middle" font-size="12" font-weight="800" fill="#dcfce7">${esc(subject)} · ${esc(propWord || '')}</text>`;
    case 'kitchen':
      return `
        <rect x="0" y="128" width="360" height="52" fill="#92400e"/>
        <rect x="108" y="64" width="144" height="68" rx="12" fill="#fef3c7" stroke="#78350f" stroke-width="3"/>
        <circle cx="180" cy="98" r="22" fill="#f59e0b"/>
        <path d="M164 62 Q172 44 180 56 Q188 42 196 60" stroke="#fde68a" stroke-width="4" fill="none" stroke-linecap="round"/>
        <text x="180" y="152" text-anchor="middle" font-size="12" font-weight="800" fill="#fef3c7">${esc(subject)} · ${esc(propWord || '')}</text>`;
    case 'arctic':
      return `
        <path d="M0 126 L88 76 L154 126 L236 68 L314 126 L360 112 L360 180 L0 180 Z" fill="#e0f2fe"/>
        <path d="M30 48 Q120 18 210 48 T340 42" stroke="#34d399" stroke-width="8" fill="none" opacity="0.55" stroke-linecap="round"/>
        <ellipse cx="180" cy="116" rx="22" ry="26" fill="#0f172a"/>
        <ellipse cx="180" cy="120" rx="13" ry="18" fill="#ffffff"/>
        <polygon points="176,104 184,104 180,111" fill="#f59e0b"/>
        <text x="180" y="162" text-anchor="middle" font-size="12" font-weight="800" fill="#0c4a6e">${esc(subject)} · ${esc(propWord || '')}</text>`;
    default:
      return `
        <rect x="0" y="132" width="360" height="48" fill="rgba(0,0,0,0.28)"/>
        <rect x="110" y="58" width="140" height="66" rx="14" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
        <text x="180" y="90" text-anchor="middle" font-size="16" font-weight="900" fill="#ffffff">${esc(subject)}</text>
        <text x="180" y="112" text-anchor="middle" font-size="12.5" font-family="monospace" font-weight="700" fill="#fde047">→ ${esc(propWord || '???')}</text>`;
  }
}

function homographSceneSvg(sceneKey) {
  switch (sceneKey) {
    case 'cave-bats':
      return `
        <path d="M0 180 L0 44 Q180 -10 360 44 L360 180 Z" fill="#1e1b4b"/>
        <path d="M90 88 Q106 72 118 86 Q130 72 146 88 Q130 92 118 98 Q106 92 90 88 Z" fill="#cbd5e1"/>
        <path d="M196 68 Q214 52 228 66 Q242 52 260 68 Q242 74 228 80 Q214 74 196 68 Z" fill="#f8fafc"/>
        <text x="180" y="150" text-anchor="middle" font-size="13" font-weight="800" fill="#bae6fd">Night Cave · Flying Bats</text>`;
    case 'baseball-bats':
      return `
        <rect x="0" y="112" width="360" height="68" fill="#15803d"/>
        <polygon points="180,122 232,148 180,174 128,148" fill="#d97706"/>
        <rect x="110" y="68" width="130" height="14" rx="7" transform="rotate(-14 175 75)" fill="#f59e0b" stroke="#78350f" stroke-width="2"/>
        <circle cx="256" cy="70" r="14" fill="#ffffff" stroke="#dc2626" stroke-width="2"/>
        <text x="180" y="152" text-anchor="middle" font-size="12" font-weight="900" fill="#ffffff">Stadium · Wooden Bats</text>`;
    case 'tree-bark':
      return `
        <rect x="148" y="68" width="64" height="112" fill="#78350f" stroke="#451a03" stroke-width="3"/>
        <circle cx="180" cy="64" r="46" fill="#16a34a"/>
        <path d="M164 90 L164 150 M182 96 L182 158 M196 86 L196 146" stroke="#451a03" stroke-width="3" stroke-linecap="round"/>`;
    case 'dog-bark':
      return `
        <circle cx="154" cy="102" r="30" fill="#d97706"/>
        <ellipse cx="128" cy="106" rx="10" ry="20" fill="#92400e"/><ellipse cx="180" cy="106" rx="10" ry="20" fill="#92400e"/>
        <circle cx="144" cy="96" r="4" fill="#0f172a"/><circle cx="164" cy="96" r="4" fill="#0f172a"/>
        <rect x="204" y="66" width="106" height="36" rx="16" fill="#fef08a" stroke="#0f172a" stroke-width="2"/>
        <text x="257" y="89" text-anchor="middle" font-size="14" font-weight="900" fill="#0f172a">WOOF!</text>`;
    case 'coil-spring':
      return `
        <path d="M126 52 Q234 62 126 76 Q234 88 126 102 Q234 114 126 128 Q234 140 126 152" stroke="#38bdf8" stroke-width="7" fill="none" stroke-linecap="round"/>
        <text x="180" y="170" text-anchor="middle" font-size="12" font-weight="800" fill="#e0f2fe">Bouncy Coil Spring!</text>`;
    case 'season-spring':
      return `
        <rect x="0" y="122" width="360" height="58" fill="#16a34a"/>
        <circle cx="120" cy="116" r="14" fill="#f472b6"/><circle cx="120" cy="116" r="6" fill="#fde047"/>
        <circle cx="240" cy="112" r="14" fill="#38bdf8"/><circle cx="240" cy="112" r="6" fill="#fde047"/>
        <circle cx="180" cy="56" r="22" fill="#facc15"/>`;
    default:
      return `
        <rect x="74" y="54" width="212" height="72" rx="16" fill="rgba(255,255,255,0.14)" stroke="#38bdf8" stroke-width="2"/>
        <text x="180" y="96" text-anchor="middle" font-size="16" font-weight="900" fill="#ffffff">${esc(sceneKey.replace(/-/g, ' ').toUpperCase())}</text>`;
  }
}
