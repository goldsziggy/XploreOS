/**
 * Torque & Trail Contraptions — Pure Procedural Generator & Deterministic Verifier.
 * Zero DOM access; shared by both the 60fps canvas workbench and Node.js test suites.
 */

import { createRng } from '../_sdk/procedural-director.js';
import {
  ALL_PAYLOADS,
  BRIDGE_PARTS,
  CANVAS_H,
  CANVAS_W,
  FLOOR_Y,
  GRAVITY,
  POD_ATTRS,
  POD_ATTR_KEYS,
  RAMP_ANGLES,
  allAirlockPayloads,
  checkRuleEquivalence,
  evaluateAirlockRule,
  formatRuleLabel,
  simulateGears,
  simulateLever,
  simulateRamp,
} from './src/physics.js';

export {
  ALL_PAYLOADS,
  BRIDGE_PARTS,
  CANVAS_H,
  CANVAS_W,
  FLOOR_Y,
  GRAVITY,
  POD_ATTRS,
  POD_ATTR_KEYS,
  RAMP_ANGLES,
  allAirlockPayloads,
  checkRuleEquivalence,
  evaluateAirlockRule,
  formatRuleLabel,
  simulateGears,
  simulateLever,
  simulateRamp,
};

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
    ramp: { rampLength, shelfHeight, launchX, padX, padWidth, startAngle, targetAngle },
    spokenPrompt: 'Tune the ramp angle, then press Space or Run to launch the marble onto the target pad!',
    signature: `core|ramp|a:${targetAngle}|h:${shelfHeight}|l:${rampLength}`,
  };
}

function buildCoreLever(rng) {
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
    lever: { pegs: 9, x1: pick.x1, x2: pick.x2, w1: pick.w1, w2: pick.w2, targetFulcrum: pick.f, startFulcrum },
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
    gears: { z1: pick.z1, driveRpm: pick.driveRpm, targetRpm: pick.targetRpm, targetZ2: pick.z2, choices, startZ2 },
    spokenPrompt: `Pick the meshing output gear that turns ${pick.z1} teeth at ${pick.driveRpm} RPM into exactly ${pick.targetRpm} RPM, then press Run!`,
    signature: `core|gears|z1:${pick.z1}|rpm:${pick.driveRpm}|z2:${pick.z2}|ch:${choices.join(',')}`,
  };
}

function buildMediumRound(rng) {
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

  const conductors = rng.sample(BRIDGE_PARTS.filter((p) => p.conductive), 2);
  const insulators = rng.sample(BRIDGE_PARTS.filter((p) => !p.conductive), 2);
  const bridgeChoices = rng.shuffle([...conductors, ...insulators]);
  const startBridgeId = insulators[0].id;

  const heavyCrate = rng.chance(0.45);
  const requiredCoil = heavyCrate ? 2 : 1;
  const cheapestCondCost = Math.min(...conductors.map((c) => c.cost));
  const parBudget = cheapestCondCost + requiredCoil;

  return {
    tier: 'medium',
    machine: 'chain',
    title: 'Electro-Mechanical Crane Chain',
    prompt: `1) Aim ramp to hit the Contact Switch, 2) Bridge the circuit with a CONDUCTOR, 3) Lift the ${heavyCrate ? 'Heavy' : 'Standard'} Crate within Par ${parBudget} pts!`,
    stage1: { rampLength, shelfHeight, launchX, switchX, switchWidth, startAngle, targetAngle },
    stage2: { bridgeChoices, startBridgeId, heavyCrate, requiredCoil, startCoil: 1, parBudget },
    spokenPrompt: `Build the mechanical-to-electrical chain! Hit the contact switch, bridge the wires with a conductor, and power the electromagnet crane under par budget ${parBudget}!`,
    signature: `medium|a:${targetAngle}|h:${shelfHeight}|l:${rampLength}|hc:${heavyCrate ? 1 : 0}|b:${bridgeChoices.map((b) => b.id).sort().join(',')}`,
  };
}

function buildHardRound(rng, mastery) {
  const pair = rng.sample(POD_ATTR_KEYS, 2);
  const op = rng.pick(['AND', 'OR']);
  const clauses = pair.map((attr) => ({
    attr,
    value: rng.pick(POD_ATTRS[attr]),
    negated: rng.chance(mastery >= 0.45 ? 0.45 : 0.3),
  }));
  const hiddenRule = { op, clauses };

  let mask = 0;
  let passCount = 0;
  for (let i = 0; i < ALL_PAYLOADS.length; i += 1) {
    if (evaluateAirlockRule(hiddenRule, ALL_PAYLOADS[i])) {
      mask |= (1 << i) >>> 0;
      passCount += 1;
    }
  }
  const maskHex = (mask >>> 0).toString(16).padStart(8, '0');
  const defaultPod = { material: 'metal', weight: 'light', shape: 'sphere', color: 'cyan', stripe: 'plain' };

  return {
    tier: 'hard',
    machine: 'airlock',
    title: 'Mystery Logic Airlock',
    prompt: 'Fire test pods through the scanner to observe PASS / REJECT telemetry, deduce the hidden Boolean rule, and snap the exact rule tag to unlock the gate!',
    airlock: { hiddenRule, maskHex, passCount, totalCombos: ALL_PAYLOADS.length, defaultPod },
    spokenPrompt: 'Mystery Logic Airlock! Launch test payloads to watch which ones pass or reject, then snap the hidden AND, OR, NOT rule onto the gate to unlock it!',
    signature: `hard|airlock|mask:${maskHex}`,
  };
}

export function generateRound({ rng, tier = 'core', mastery = 0.25, roundNumber = 1 } = {}) {
  const r = rng || createRng(`torque-contraptions:${tier}:${roundNumber}`);
  if (tier === 'medium') return buildMediumRound(r);
  if (tier === 'hard') return buildHardRound(r, mastery);
  const machines = ['ramp', 'lever', 'gears'];
  const pickMachine = machines[(roundNumber - 1) % machines.length];
  if (pickMachine === 'lever') return buildCoreLever(r);
  if (pickMachine === 'gears') return buildCoreGears(r);
  return buildCoreRamp(r);
}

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
      return targetHits && winners >= 1 && winners <= 4 && !startWins && rp.padX >= rp.launchX + 55 && rp.padX <= CANVAS_W - 44;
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
    const half = stage1.switchWidth / 2;
    const targetSim = simulateRamp({ angleDeg: stage1.targetAngle, rampLength: stage1.rampLength, shelfHeight: stage1.shelfHeight, launchX: stage1.launchX });
    if (Math.abs(targetSim.landX - stage1.switchX) > half || stage1.switchX > 385) return false;
    const startSim = simulateRamp({ angleDeg: stage1.startAngle, rampLength: stage1.rampLength, shelfHeight: stage1.shelfHeight, launchX: stage1.launchX });
    if (Math.abs(startSim.landX - stage1.switchX) <= half) return false;

    const bridges = stage2.bridgeChoices || [];
    const conductors = bridges.filter((b) => b.conductive);
    const insulators = bridges.filter((b) => !b.conductive);
    if (conductors.length < 1 || insulators.length < 2) return false;
    const hasParSolution = conductors.some((c) => c.cost + stage2.requiredCoil <= stage2.parBudget);
    const startBridge = bridges.find((b) => b.id === stage2.startBridgeId);
    return Boolean(hasParSolution && startBridge && !startBridge.conductive);
  }

  if (round.tier === 'hard') {
    const al = round.airlock;
    if (!al?.hiddenRule?.clauses || al.hiddenRule.clauses.length !== 2) return false;
    const [c0, c1] = al.hiddenRule.clauses;
    if (c0.attr === c1.attr) return false;
    if (!POD_ATTRS[c0.attr]?.includes(c0.value) || !POD_ATTRS[c1.attr]?.includes(c1.value)) return false;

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
