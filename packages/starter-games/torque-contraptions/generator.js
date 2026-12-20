/**
 * Torque & Trail Contraptions — Pure Procedural Generator & Deterministic Verifier.
 * Zero DOM access; shared by both the 60fps canvas workbench and Node.js test suites.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const CANVAS_W = 640;
export const CANVAS_H = 380;
export const FLOOR_Y = 330;
export const GRAVITY = 520;
export const RAMP_ANGLES = [15, 20, 25, 30, 35, 40, 45, 50, 55];

export const BRIDGE_PARTS = [
  { id: 'copper', name: 'Copper Bar', conductive: true, cost: 1, color: '#ea580c', note: 'Great conductor' },
  { id: 'steel', name: 'Steel Rod', conductive: true, cost: 2, color: '#94a3b8', note: 'Strong conductor' },
  { id: 'brass', name: 'Brass Strip', conductive: true, cost: 2, color: '#eab308', note: 'Steady conductor' },
  { id: 'gold', name: 'Gold Bus', conductive: true, cost: 3, color: '#f59e0b', note: 'Heavy conductor' },
  { id: 'rubber', name: 'Rubber Hose', conductive: false, cost: 1, color: '#334155', note: 'Insulator' },
  { id: 'wood', name: 'Oak Plank', conductive: false, cost: 1, color: '#92400e', note: 'Insulator' },
  { id: 'glass', name: 'Glass Rod', conductive: false, cost: 2, color: '#bae6fd', note: 'Insulator' },
  { id: 'plastic', name: 'Plastic Tube', conductive: false, cost: 1, color: '#c084fc', note: 'Insulator' },
];

export const POD_ATTRS = {
  material: ['metal', 'wood'],
  weight: ['light', 'heavy'],
  shape: ['sphere', 'cube'],
  color: ['cyan', 'amber'],
  stripe: ['plain', 'striped'],
};

export const POD_ATTR_KEYS = ['material', 'weight', 'shape', 'color', 'stripe'];

/**
 * Enumerates all 32 possible airlock payload combinations (2^5).
 */
export function allAirlockPayloads() {
  const list = [];
  for (const material of POD_ATTRS.material) {
    for (const weight of POD_ATTRS.weight) {
      for (const shape of POD_ATTRS.shape) {
        for (const color of POD_ATTRS.color) {
          for (const stripe of POD_ATTRS.stripe) {
            list.push({ material, weight, shape, color, stripe });
          }
        }
      }
    }
  }
  return list;
}

export const ALL_PAYLOADS = allAirlockPayloads();

/**
 * Deterministic ramp launch simulation (inclined plane with 16-deg ski-jump lip).
 * Returns exact landing X and sampled trajectory points for 60fps playback & Amber ghost!
 */
export function simulateRamp({ angleDeg, rampLength, shelfHeight, launchX = 205, floorY = FLOOR_Y }) {
  const theta = (angleDeg * Math.PI) / 180;
  const launchY = floorY - shelfHeight;
  const startX = launchX - rampLength * Math.cos(theta);
  const startY = launchY - rampLength * Math.sin(theta);

  // Energy conservation with smooth curved lip at +16 deg upward kick
  const eff = 0.94;
  const v0 = Math.sqrt(Math.max(10, 2 * GRAVITY * rampLength * Math.sin(theta) * eff));
  const kickRad = (16 * Math.PI) / 180;
  const vx = v0 * Math.cos(kickRad);
  const vy = -v0 * Math.sin(kickRad);

  // Solve launchY + vy * t + 0.5 * G * t^2 = floorY  =>  0.5*G*t^2 + vy*t - shelfHeight = 0
  const a = 0.5 * GRAVITY;
  const b = vy;
  const c = -shelfHeight;
  const disc = Math.max(0, b * b - 4 * a * c);
  const tFlight = (-b + Math.sqrt(disc)) / (2 * a);
  const landX = launchX + vx * tFlight;

  const rampTime = Math.max(0.28, (2 * rampLength) / Math.max(40, v0));
  const points = [];
  // Ramp segment
  const rampSteps = 14;
  for (let i = 0; i <= rampSteps; i += 1) {
    const f = i / rampSteps;
    const s = f * f; // constant acceleration along ramp
    points.push({
      x: startX + (launchX - startX) * s,
      y: startY + (launchY - startY) * s,
      t: f * rampTime,
      phase: 'ramp',
    });
  }
  // Air arc
  const airSteps = 26;
  for (let i = 1; i <= airSteps; i += 1) {
    const tf = (i / airSteps) * tFlight;
    points.push({
      x: launchX + vx * tf,
      y: launchY + vy * tf + 0.5 * GRAVITY * tf * tf,
      t: rampTime + tf,
      phase: 'air',
    });
  }

  return {
    startX,
    startY,
    launchX,
    launchY,
    landX: Number(landX.toFixed(2)),
    tFlight: Number(tFlight.toFixed(3)),
    totalTime: Number((rampTime + tFlight).toFixed(3)),
    v0: Number(v0.toFixed(2)),
    points,
  };
}

/**
 * Deterministic lever torque evaluation: W1 * d1 vs W2 * d2.
 */
export function simulateLever({ w1, x1, w2, x2, fulcrum }) {
  const d1 = fulcrum - x1;
  const d2 = x2 - fulcrum;
  const leftTorque = w1 * d1;
  const rightTorque = w2 * d2;
  const diff = rightTorque - leftTorque;
  const balanced = d1 > 0 && d2 > 0 && leftTorque === rightTorque;
  // Tip angle in radians (positive = tips right, negative = tips left)
  const tipAngle = balanced ? 0 : Math.max(-0.28, Math.min(0.28, (diff / Math.max(6, Math.max(leftTorque, rightTorque))) * 0.34));
  return { d1, d2, leftTorque, rightTorque, diff, balanced, tipAngle };
}

/**
 * Deterministic gear ratio evaluation: outputRpm = driveRpm * Z1 / Z2.
 */
export function simulateGears({ z1, driveRpm, z2, targetRpm }) {
  const outputRpm = (driveRpm * z1) / z2;
  const exact = Math.abs(outputRpm - targetRpm) < 1e-6;
  // Crate drop offset from target pad center (0 = bullseye)
  const offsetPx = Math.max(-85, Math.min(85, (outputRpm - targetRpm) * 2.4));
  return {
    outputRpm: Number(outputRpm.toFixed(2)),
    exact,
    offsetPx: Number(offsetPx.toFixed(1)),
  };
}

/**
 * Evaluates a Boolean airlock rule on a payload pod.
 */
export function evaluateAirlockRule(rule, payload) {
  if (!rule || !payload || !Array.isArray(rule.clauses) || rule.clauses.length === 0) return false;
  const evalClause = (cl) => {
    const match = payload[cl.attr] === cl.value;
    return cl.negated ? !match : match;
  };
  if (rule.clauses.length === 1) return evalClause(rule.clauses[0]);
  const r0 = evalClause(rule.clauses[0]);
  const r1 = evalClause(rule.clauses[1]);
  return rule.op === 'OR' ? r0 || r1 : r0 && r1;
}

/**
 * Exact 32-state truth-table equivalence check between two Boolean rules!
 * Returns { equivalent: boolean, counterexample: payload | null }.
 */
export function checkRuleEquivalence(playerRule, hiddenRule) {
  for (let i = 0; i < ALL_PAYLOADS.length; i += 1) {
    const pod = ALL_PAYLOADS[i];
    const pVal = evaluateAirlockRule(playerRule, pod);
    const hVal = evaluateAirlockRule(hiddenRule, pod);
    if (pVal !== hVal) {
      return { equivalent: false, counterexample: pod, playerSays: pVal, airlockSays: hVal };
    }
  }
  return { equivalent: true, counterexample: null };
}

export function formatRuleLabel(rule) {
  if (!rule || !Array.isArray(rule.clauses)) return '';
  return rule.clauses
    .map((cl) => `${cl.negated ? 'NOT ' : ''}${cl.value}`)
    .join(` ${rule.op} `);
}

function buildCoreRamp(rng) {
  const targetAngle = rng.pick([20, 25, 30, 35, 40, 45, 50]);
  const shelfHeight = rng.pick([50, 60, 70, 80, 90, 100, 110]);
  const rampLength = rng.pick([115, 130, 145, 160]);
  const padWidth = 36;
  const launchX = 185;

  const simTarget = simulateRamp({ angleDeg: targetAngle, rampLength, shelfHeight, launchX });
  const padX = Math.round(simTarget.landX);
  const startAngleCandidates = RAMP_ANGLES.filter((a) => {
    const s = simulateRamp({ angleDeg: a, rampLength, shelfHeight, launchX });
    return Math.abs(s.landX - padX) > padWidth * 0.8;
  });
  const startAngle = rng.pick(startAngleCandidates.length ? startAngleCandidates : [15]);

  return {
    tier: 'core',
    machine: 'ramp',
    title: 'Inclined Plane Launch',
    prompt: `Dial the ramp angle (15°–55°) so the marble launches squarely onto the glowing target pad at x=${padX}!`,
    ramp: {
      rampLength,
      shelfHeight,
      launchX,
      padX,
      padWidth,
      startAngle,
      targetAngle,
    },
    spokenPrompt: 'Tune the ramp angle, then press Space or Run to launch the marble onto the target pad!',
    signature: `core|ramp|a:${targetAngle}|h:${shelfHeight}|l:${rampLength}`,
  };
}

function buildCoreLever(rng) {
  // Construct exact integer torque balance W1 * (f - x1) === W2 * (x2 - f)
  const valid = [];
  for (let x1 = 0; x1 <= 2; x1 += 1) {
    for (let x2 = 6; x2 <= 8; x2 += 1) {
      for (let f = x1 + 1; f <= x2 - 1; f += 1) {
        const d1 = f - x1;
        const d2 = x2 - f;
        for (let w1 = 2; w1 <= 12; w1 += 1) {
          const num = w1 * d1;
          if (num % d2 !== 0) continue;
          const w2 = num / d2;
          if (w2 < 2 || w2 > 12) continue;
          if (w1 === w2 && d1 === d2 && rng.chance(0.5)) continue;
          valid.push({ x1, x2, f, w1, w2, d1, d2 });
        }
      }
    }
  }
  const pick = rng.pick(valid);
  const startOptions = [];
  for (let f = pick.x1 + 1; f <= pick.x2 - 1; f += 1) {
    if (f !== pick.f) startOptions.push(f);
  }
  const startFulcrum = rng.pick(startOptions);

  return {
    tier: 'core',
    machine: 'lever',
    title: 'Movable-Fulcrum Torque Lever',
    prompt: `Slide the fulcrum peg so Left Torque (${pick.w1} × d₁) equals Right Torque (${pick.w2} × d₂)!`,
    lever: {
      pegs: 9, // indices 0..8 displayed as 1..9
      x1: pick.x1,
      x2: pick.x2,
      w1: pick.w1,
      w2: pick.w2,
      targetFulcrum: pick.f,
      startFulcrum,
    },
    spokenPrompt: `Balance the lever! Slide the fulcrum until left weight ${pick.w1} times distance matches right weight ${pick.w2} times distance, then press Run!`,
    signature: `core|lever|w1:${pick.w1}|w2:${pick.w2}|x1:${pick.x1}|x2:${pick.x2}|f:${pick.f}`,
  };
}

function buildCoreGears(rng) {
  const allTeeth = [8, 10, 12, 15, 16, 18, 20, 24, 30, 32];
  const valid = [];
  for (const z1 of [8, 10, 12, 16, 18, 20, 24]) {
    for (const z2 of allTeeth) {
      if (z1 === z2 && rng.chance(0.6)) continue;
      for (const driveRpm of [12, 15, 18, 20, 24, 30, 36, 40, 48, 60]) {
        const prod = driveRpm * z1;
        if (prod % z2 !== 0) continue;
        const targetRpm = prod / z2;
        if (targetRpm < 6 || targetRpm > 90) continue;
        valid.push({ z1, z2, driveRpm, targetRpm });
      }
    }
  }
  const pick = rng.pick(valid);
  const distractors = rng.sample(allTeeth.filter((z) => z !== pick.z2), 3);
  const choices = rng.shuffle([pick.z2, ...distractors]).sort((a, b) => a - b);
  const startZ2 = rng.pick(distractors);

  return {
    tier: 'core',
    machine: 'gears',
    title: 'Meshing Gear Winch Ratio',
    prompt: `Drive gear has ${pick.z1} teeth spinning at ${pick.driveRpm} RPM. Snap the Output Gear (Z₂) that delivers exactly ${pick.targetRpm} RPM!`,
    gears: {
      z1: pick.z1,
      driveRpm: pick.driveRpm,
      targetRpm: pick.targetRpm,
      targetZ2: pick.z2,
      choices,
      startZ2,
    },
    spokenPrompt: `Pick the meshing output gear that turns ${pick.z1} teeth at ${pick.driveRpm} RPM into exactly ${pick.targetRpm} RPM, then press Run!`,
    signature: `core|gears|z1:${pick.z1}|rpm:${pick.driveRpm}|z2:${pick.z2}|ch:${choices.join(',')}`,
  };
}

function buildMediumRound(rng) {
  // Stage 1: Ramp launches marble onto Contact Switch pad (guaranteed switchX <= 385 for crisp canvas clearance)
  const targetAngle = rng.pick([20, 25, 30, 35, 40, 45, 50]);
  const shelfHeight = rng.pick([45, 55, 65, 75, 85]);
  const rampLength = rng.pick([95, 110, 125]);
  const launchX = 140;
  const switchWidth = 38;
  const sim = simulateRamp({ angleDeg: targetAngle, rampLength, shelfHeight, launchX });
  const switchX = Math.round(sim.landX);
  const wrongAngles = RAMP_ANGLES.filter((a) => {
    const s = simulateRamp({ angleDeg: a, rampLength, shelfHeight, launchX });
    return Math.abs(s.landX - switchX) > switchWidth * 0.75;
  });
  const startAngle = rng.pick(wrongAngles.length ? wrongAngles : [15]);

  // Stage 2: Electrical Bridge (2 conductors + 2 insulators) + Crane Coil Power + Par Parts Budget
  const conductors = rng.sample(BRIDGE_PARTS.filter((p) => p.conductive), 2);
  const insulators = rng.sample(BRIDGE_PARTS.filter((p) => !p.conductive), 2);
  const bridgeChoices = rng.shuffle([...conductors, ...insulators]);
  const startBridgeId = insulators[0].id;

  const heavyCrate = rng.chance(0.45);
  const requiredCoil = heavyCrate ? 2 : 1; // 1 = Standard (1pt), 2 = Turbo (2pt)
  const cheapestCondCost = Math.min(...conductors.map((c) => c.cost));
  const parBudget = cheapestCondCost + requiredCoil;

  return {
    tier: 'medium',
    machine: 'chain',
    title: 'Electro-Mechanical Crane Chain',
    prompt: `1) Aim ramp to hit the Contact Switch, 2) Bridge the circuit with a CONDUCTOR, 3) Lift the ${heavyCrate ? 'Heavy' : 'Standard'} Crate within Par ${parBudget} pts!`,
    stage1: {
      rampLength,
      shelfHeight,
      launchX,
      switchX,
      switchWidth,
      startAngle,
      targetAngle,
    },
    stage2: {
      bridgeChoices,
      startBridgeId,
      heavyCrate,
      requiredCoil,
      startCoil: 1,
      parBudget,
    },
    spokenPrompt: `Build the mechanical-to-electrical chain! Hit the contact switch, bridge the wires with a conductor, and power the electromagnet crane under par budget ${parBudget}!`,
    signature: `medium|a:${targetAngle}|h:${shelfHeight}|l:${rampLength}|hc:${heavyCrate ? 1 : 0}|b:${bridgeChoices.map((b) => b.id).sort().join(',')}`,
  };
}

function buildHardRound(rng, mastery) {
  // Pick 2 distinct attributes from the 5 crisp visual attributes -> 80 distinct non-trivial Boolean rules!
  const pair = rng.sample(POD_ATTR_KEYS, 2);
  const op = rng.pick(['AND', 'OR']);
  const clauses = pair.map((attr) => {
    const val = rng.pick(POD_ATTRS[attr]);
    // Mix direct & NOT clauses cleanly (higher mastery slightly favors NOT expressions)
    const negated = rng.chance(mastery >= 0.45 ? 0.45 : 0.3);
    return { attr, value: val, negated };
  });

  const hiddenRule = { op, clauses };

  // Build canonical truth-table bitmask (32-bit unsigned) for exact semantic anti-repeat signature!
  let mask = 0;
  let passCount = 0;
  for (let i = 0; i < ALL_PAYLOADS.length; i += 1) {
    if (evaluateAirlockRule(hiddenRule, ALL_PAYLOADS[i])) {
      mask |= (1 << i) >>> 0;
      passCount += 1;
    }
  }
  const maskHex = (mask >>> 0).toString(16).padStart(8, '0');

  // Seed 1 initial starter test payload (1 PASS or 1 REJECT) for instant orientation if desired,
  // or keep telemetry clean so kid fires their own first test!
  const defaultPod = {
    material: 'metal',
    weight: 'light',
    shape: 'sphere',
    color: 'cyan',
    stripe: 'plain',
  };

  return {
    tier: 'hard',
    machine: 'airlock',
    title: 'Mystery Logic Airlock',
    prompt: 'Fire test pods through the scanner to observe PASS / REJECT telemetry, deduce the hidden Boolean rule, and snap the exact rule tag to unlock the gate!',
    airlock: {
      hiddenRule,
      maskHex,
      passCount,
      totalCombos: ALL_PAYLOADS.length,
      defaultPod,
    },
    spokenPrompt: 'Mystery Logic Airlock! Launch test payloads to watch which ones pass or reject, then snap the hidden AND, OR, NOT rule onto the gate to unlock it!',
    signature: `hard|airlock|mask:${maskHex}`,
  };
}

export function generateRound({ rng, tier = 'core', mastery = 0.25, roundNumber = 1 } = {}) {
  const r = rng || createRng(`torque-contraptions:${tier}:${roundNumber}`);
  if (tier === 'medium') return buildMediumRound(r);
  if (tier === 'hard') return buildHardRound(r, mastery);
  // Core rotates evenly across Ramp, Lever, and Gears!
  const machines = ['ramp', 'lever', 'gears'];
  const pickMachine = machines[(roundNumber - 1) % machines.length];
  if (pickMachine === 'lever') return buildCoreLever(r);
  if (pickMachine === 'gears') return buildCoreGears(r);
  return buildCoreRamp(r);
}

/**
 * Deterministic constructive physics / circuit / Boolean verifier (< 2ms).
 * Returns true ONLY if the contraption is provably solvable and non-trivial.
 */
export function verifyRound(round) {
  if (!round || typeof round !== 'object' || !round.signature) return false;

  if (round.tier === 'core') {
    if (round.machine === 'ramp') {
      const rp = round.ramp;
      if (!rp) return false;
      const half = rp.padWidth / 2;
      let winners = 0;
      let targetHits = false;
      for (const a of RAMP_ANGLES) {
        const s = simulateRamp({ angleDeg: a, rampLength: rp.rampLength, shelfHeight: rp.shelfHeight, launchX: rp.launchX });
        const hit = Math.abs(s.landX - rp.padX) <= half;
        if (hit) winners += 1;
        if (a === rp.targetAngle && hit) targetHits = true;
      }
      const startSim = simulateRamp({ angleDeg: rp.startAngle, rampLength: rp.rampLength, shelfHeight: rp.shelfHeight, launchX: rp.launchX });
      const startWins = Math.abs(startSim.landX - rp.padX) <= half;
      return (
        targetHits &&
        winners >= 1 &&
        winners <= 4 &&
        !startWins &&
        rp.padX >= rp.launchX + 55 &&
        rp.padX <= CANVAS_W - 44
      );
    }

    if (round.machine === 'lever') {
      const lv = round.lever;
      if (!lv) return false;
      const sol = simulateLever({ w1: lv.w1, x1: lv.x1, w2: lv.w2, x2: lv.x2, fulcrum: lv.targetFulcrum });
      const start = simulateLever({ w1: lv.w1, x1: lv.x1, w2: lv.w2, x2: lv.x2, fulcrum: lv.startFulcrum });
      return sol.balanced && !start.balanced && lv.targetFulcrum > lv.x1 && lv.targetFulcrum < lv.x2;
    }

    if (round.machine === 'gears') {
      const gr = round.gears;
      if (!gr || !Array.isArray(gr.choices) || gr.choices.length !== 4) return false;
      const winners = gr.choices.filter((z2) => simulateGears({ z1: gr.z1, driveRpm: gr.driveRpm, z2, targetRpm: gr.targetRpm }).exact);
      const startOk = simulateGears({ z1: gr.z1, driveRpm: gr.driveRpm, z2: gr.startZ2, targetRpm: gr.targetRpm }).exact;
      return winners.length === 1 && winners[0] === gr.targetZ2 && !startOk;
    }
    return false;
  }

  if (round.tier === 'medium') {
    const { stage1, stage2 } = round;
    if (!stage1 || !stage2) return false;
    // Verify stage 1 mechanical switch hit
    const half = stage1.switchWidth / 2;
    const targetSim = simulateRamp({
      angleDeg: stage1.targetAngle,
      rampLength: stage1.rampLength,
      shelfHeight: stage1.shelfHeight,
      launchX: stage1.launchX,
    });
    if (Math.abs(targetSim.landX - stage1.switchX) > half) return false;
    if (stage1.switchX > 385) return false;
    const startSim = simulateRamp({
      angleDeg: stage1.startAngle,
      rampLength: stage1.rampLength,
      shelfHeight: stage1.shelfHeight,
      launchX: stage1.launchX,
    });
    if (Math.abs(startSim.landX - stage1.switchX) <= half) return false;

    // Verify stage 2 conductive solution under Emerald Par Parts Budget + at least 2 insulators
    const bridges = stage2.bridgeChoices || [];
    const conductors = bridges.filter((b) => b.conductive);
    const insulators = bridges.filter((b) => !b.conductive);
    if (conductors.length < 1 || insulators.length < 2) return false;
    const hasParSolution = conductors.some((c) => c.cost + stage2.requiredCoil <= stage2.parBudget);
    const startBridge = bridges.find((b) => b.id === stage2.startBridgeId);
    if (!hasParSolution || !startBridge || startBridge.conductive) return false;
    return true;
  }

  if (round.tier === 'hard') {
    const al = round.airlock;
    if (!al || !al.hiddenRule || !Array.isArray(al.hiddenRule.clauses) || al.hiddenRule.clauses.length !== 2) {
      return false;
    }
    const [c0, c1] = al.hiddenRule.clauses;
    if (c0.attr === c1.attr) return false;
    if (!POD_ATTRS[c0.attr]?.includes(c0.value) || !POD_ATTRS[c1.attr]?.includes(c1.value)) return false;

    // Exhaustive 32-state truth-table check: non-trivial & BOTH clauses genuinely matter!
    let passCount = 0;
    let c0Matters = false;
    let c1Matters = false;
    for (const pod of ALL_PAYLOADS) {
      const res = evaluateAirlockRule(al.hiddenRule, pod);
      if (res) passCount += 1;

      const alt0 = POD_ATTRS[c0.attr].find((v) => v !== pod[c0.attr]);
      if (evaluateAirlockRule(al.hiddenRule, { ...pod, [c0.attr]: alt0 }) !== res) c0Matters = true;

      const alt1 = POD_ATTRS[c1.attr].find((v) => v !== pod[c1.attr]);
      if (evaluateAirlockRule(al.hiddenRule, { ...pod, [c1.attr]: alt1 }) !== res) c1Matters = true;
    }
    return passCount >= 4 && passCount <= 28 && c0Matters && c1Matters;
  }

  return false;
}
