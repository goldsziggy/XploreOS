/**
 * Torque & Trail Contraptions — Pure Constants & Deterministic Physics/Logic Evaluators.
 * Zero DOM access; shared by generator.js, canvas renderers, and Node.js tests.
 */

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

export function simulateRamp({ angleDeg, rampLength, shelfHeight, launchX = 205, floorY = FLOOR_Y }) {
  const theta = (angleDeg * Math.PI) / 180;
  const launchY = floorY - shelfHeight;
  const startX = launchX - rampLength * Math.cos(theta);
  const startY = launchY - rampLength * Math.sin(theta);

  const eff = 0.94;
  const v0 = Math.sqrt(Math.max(10, 2 * GRAVITY * rampLength * Math.sin(theta) * eff));
  const kickRad = (16 * Math.PI) / 180;
  const vx = v0 * Math.cos(kickRad);
  const vy = -v0 * Math.sin(kickRad);

  const a = 0.5 * GRAVITY;
  const b = vy;
  const c = -shelfHeight;
  const disc = Math.max(0, b * b - 4 * a * c);
  const tFlight = (-b + Math.sqrt(disc)) / (2 * a);
  const landX = launchX + vx * tFlight;

  const rampTime = Math.max(0.28, (2 * rampLength) / Math.max(40, v0));
  const points = [];
  const rampSteps = 14;
  for (let i = 0; i <= rampSteps; i += 1) {
    const f = i / rampSteps;
    const s = f * f;
    points.push({
      x: startX + (launchX - startX) * s,
      y: startY + (launchY - startY) * s,
      t: f * rampTime,
      phase: 'ramp',
    });
  }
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

export function simulateLever({ w1, x1, w2, x2, fulcrum }) {
  const d1 = fulcrum - x1;
  const d2 = x2 - fulcrum;
  const leftTorque = w1 * d1;
  const rightTorque = w2 * d2;
  const diff = rightTorque - leftTorque;
  const balanced = d1 > 0 && d2 > 0 && leftTorque === rightTorque;
  const tipAngle = balanced ? 0 : Math.max(-0.28, Math.min(0.28, (diff / Math.max(6, Math.max(leftTorque, rightTorque))) * 0.34));
  return { d1, d2, leftTorque, rightTorque, diff, balanced, tipAngle };
}

export function simulateGears({ z1, driveRpm, z2, targetRpm }) {
  const outputRpm = (driveRpm * z1) / z2;
  const exact = Math.abs(outputRpm - targetRpm) < 1e-6;
  const offsetPx = Math.max(-85, Math.min(85, (outputRpm - targetRpm) * 2.4));
  return {
    outputRpm: Number(outputRpm.toFixed(2)),
    exact,
    offsetPx: Number(offsetPx.toFixed(1)),
  };
}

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
