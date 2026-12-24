/**
 * Edison's Verification Bureau — Pure Procedural Generator & Constructive Verifier
 * Zero DOM dependencies: runs identically in browser iframes and Node automated tests.
 */

import { createRng } from '../_sdk/procedural-director.js';
import { ANIMALS_FACTS } from './data/facts-animals.js';
import { SPACE_FACTS } from './data/facts-space.js';
import { GEOGRAPHY_FACTS } from './data/facts-geography.js';
import { MATH_FACTS } from './data/facts-math.js';
import { SCIENCE_SYSTEMS_FACTS } from './data/facts-science-systems.js';
import {
  PRIVACY_POOLS,
  PRIVATE_TEMPLATES,
  SAFE_TEMPLATES,
  TRAINING_DOMAINS,
} from './data/training-domains.js';
import {
  evaluateTrainingCrate,
  formatAuditReportDoc,
  verifyBureauRound,
} from './src/verifier.js';

export { evaluateTrainingCrate, formatAuditReportDoc };

const RAW_FACTS = [
  ...ANIMALS_FACTS,
  ...SPACE_FACTS,
  ...GEOGRAPHY_FACTS,
  ...MATH_FACTS,
  ...SCIENCE_SYSTEMS_FACTS,
];

export const KNOWLEDGE_GRAPH = RAW_FACTS.map(
  ([id, category, subject, verified, hallucination, numHallucination, opinion, keyStat]) => ({
    id,
    category,
    subject,
    verified,
    hallucination,
    numHallucination,
    opinion,
    keyStat,
  })
);

export const CATEGORY_LABELS = {
  animals: 'Animals & Nature',
  space: 'Space & Sky',
  geography: 'Earth & Geography',
  math: 'Math & Geometry',
  science: 'Body & Science',
  systems: 'Computers & Safety',
};

export function generateRound({ rng: rawRng, tier = 'core', mastery = 0.3, roundNumber = 1, telemetry = null } = {}) {
  const rng = rawRng || createRng(`verification-bureau:${tier}:${roundNumber}`);

  if (tier === 'core') {
    const pickCrate = roundNumber % 2 === 1;
    return pickCrate ? generateTrainingCrateRound(rng, mastery) : generatePrivacyShieldRound(rng);
  }
  if (tier === 'medium') return generateHallucinationScanRound(rng, mastery);
  return generateMultiSourceAuditRound(rng, telemetry);
}

function generateTrainingCrateRound(rng, mastery) {
  const dom = rng.pick(TRAINING_DOMAINS);
  const starters = rng.sample(dom.starterPool, 2);
  const missingCount = mastery >= 0.55 ? 3 : 2;
  const missing = rng.sample(dom.missingPool, missingCount);
  const distractors = rng.sample(dom.distractorPool, 3);

  const specimenBin = rng.shuffle([
    ...missing.map((m) => ({ ...m, isTrueCategory: true })),
    ...distractors.map((d) => ({ ...d, isTrueCategory: false })),
  ]);

  const testBench = [
    ...starters.map((s) => ({ ...s, group: 'starter' })),
    ...missing.map((m) => ({ ...m, group: 'missing' })),
  ];

  return {
    signature: `core:crate:${dom.id}:s-${starters.map((s) => s.id).join(',')}:m-${missing.map((m) => m.id).join(',')}:d-${distractors[0].id}`,
    tier: 'core',
    mode: 'training-crate',
    domainId: dom.id,
    classifierName: dom.name,
    rule: dom.rule,
    biasNote: dom.biasNote,
    initialCrate: starters,
    specimenBin,
    testBench,
    missingIds: missing.map((m) => m.id),
    distractorIds: distractors.map((d) => d.id),
    missionPrompt: `${dom.name} is biased! Add the ${missingCount} missing diverse examples to hit 100% test accuracy (watch out for non-${dom.id} distractors!).`,
  };
}

function generatePrivacyShieldRound(rng) {
  const verdicts = rng.shuffle(['private', 'safe', rng.chance(0.55) ? 'private' : 'safe']);
  const usedTopics = new Set();
  const slips = verdicts.map((verdict, i) => {
    if (verdict === 'safe') {
      const topic = rng.pick(PRIVACY_POOLS.TOPICS.filter((t) => !usedTopics.has(t)));
      usedTopics.add(topic);
      return {
        id: `slip-${i}`,
        text: rng.pick(SAFE_TEMPLATES)(topic),
        expectedVerdict: 'safe',
        reason: `Curiosity question about ${topic} — zero personal details leaked!`,
        piiCategory: null,
      };
    }
    const tpl = rng.pick(PRIVATE_TEMPLATES);
    const p = {
      first: rng.pick(PRIVACY_POOLS.FIRST_NAMES),
      last: rng.pick(PRIVACY_POOLS.LAST_NAMES),
      street: rng.pick(PRIVACY_POOLS.STREETS),
      school: rng.pick(PRIVACY_POOLS.SCHOOLS),
      phone: rng.pick(PRIVACY_POOLS.PHONES),
      pw: rng.pick(PRIVACY_POOLS.PASSWORDS),
    };
    return {
      id: `slip-${i}`,
      text: tpl.make(p),
      expectedVerdict: 'private',
      reason: `Contains private ${tpl.cat}! Keep personal info shielded.`,
      piiCategory: tpl.cat,
    };
  });

  return {
    signature: `core:privacy:${slips.map((s) => `${s.expectedVerdict}:${s.text.slice(0, 26)}`).join('|')}`,
    tier: 'core',
    mode: 'privacy-shield',
    slips,
    missionPrompt: 'Stamp every Chatter-Core kid prompt slip: Emerald "Safe to Ask" or Crimson "Private Info Shield"!',
  };
}

function generateHallucinationScanRound(rng, mastery) {
  const selected = rng.sample(KNOWLEDGE_GRAPH, 3);
  const halluCount = mastery >= 0.6 && rng.chance(0.5) ? 2 : 1;
  const halluIndices = new Set(rng.sample([0, 1, 2], halluCount));

  const sentences = selected.map((fact, idx) => {
    const isHallu = halluIndices.has(idx);
    return {
      id: `sent-${idx}`,
      factId: fact.id,
      category: fact.category,
      subject: fact.subject,
      text: isHallu ? fact.hallucination : fact.verified,
      expectedVerdict: isHallu ? 'hallucination' : 'verified',
      proofCardId: fact.id,
      proofLabel: `${fact.id} · ${fact.subject}: ${fact.verified}`,
    };
  });

  const selectedIds = new Set(selected.map((f) => f.id));
  const extraCards = rng.sample(KNOWLEDGE_GRAPH.filter((f) => !selectedIds.has(f.id)), 5);

  return {
    signature: `med:scan:${selected.map((f, i) => `${f.id}-${halluIndices.has(i) ? 'H' : 'V'}`).join(':')}`,
    tier: 'medium',
    mode: 'hallucination-scan',
    reportTitle: `Chatter-Core Briefing: ${selected.map((f) => f.subject).join(' & ')}`,
    sentences,
    fieldGuideCards: rng.shuffle([...selected, ...extraCards]),
    missionPrompt: 'Audit this 3-sentence AI report against Edison’s Verified Field Guide! Stamp Verified (Emerald) or Hallucination! (Amber + attach the true Field Guide proof card).',
  };
}

function normalizeTelemetry(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    memGb: Math.max(2, Math.round((Number(t.memoryTotalMb) || 16384) / 1024)),
    storageGb: Math.round(Number(t.storageTotalGb) || 251),
    battery: Number.isFinite(Number(t.batteryPercent)) ? Math.round(Number(t.batteryPercent)) : 84,
    dispW: Math.round(Number(t.displayWidth) || 2560),
    dispH: Math.round(Number(t.displayHeight) || 1600),
    cpuTempC: Number.isFinite(Number(t.cpuTempC)) ? Math.round(Number(t.cpuTempC)) : 46,
    hwModel: String(t.hardwareModel || 'MacBookPro12,1 (Retina 13")'),
  };
}

function buildTelemetryClaim(telRow, tel, telIsHallu) {
  if (telRow.metric === 'ram') {
    return telIsHallu
      ? `This XploreOS computer currently has ${tel.memGb * 4} GB of total RAM installed.`
      : `Live telemetry confirms this XploreOS computer has ${tel.memGb} GB of total RAM.`;
  }
  if (telRow.metric === 'display') {
    return telIsHallu
      ? `This laptop’s Retina display runs at ${Math.round(tel.dispW / 2)}×${Math.round(tel.dispH / 2)} pixels.`
      : `Live telemetry reports this display resolution is ${tel.dispW}×${tel.dispH} pixels.`;
  }
  if (telRow.metric === 'battery') {
    const fakeBatt = tel.battery > 50 ? Math.max(5, tel.battery - 41) : Math.min(99, tel.battery + 37);
    return telIsHallu
      ? `The battery sensor currently reads ${fakeBatt}% remaining charge.`
      : `The live battery sensor currently reads ${tel.battery}% remaining charge.`;
  }
  if (telRow.metric === 'storage') {
    return telIsHallu
      ? `This machine’s internal SSD capacity is ${tel.storageGb * 4} TB of storage.`
      : `This machine’s internal SSD capacity is ${tel.storageGb} GB of storage.`;
  }
  return telIsHallu
    ? `The CPU thermal sensor currently measures ${tel.cpuTempC}°F (freezing cold!).`
    : `The CPU thermal sensor currently measures ${tel.cpuTempC}°C.`;
}

function generateMultiSourceAuditRound(rng, rawTelemetry) {
  const tel = normalizeTelemetry(rawTelemetry);
  const telemetryTable = [
    { id: 'TEL-RAM', label: 'Total RAM Memory', value: `${tel.memGb} GB`, metric: 'ram' },
    { id: 'TEL-DISP', label: 'Display Resolution', value: `${tel.dispW}×${tel.dispH} px`, metric: 'display' },
    { id: 'TEL-BATT', label: 'Battery Level', value: `${tel.battery}%`, metric: 'battery' },
    { id: 'TEL-SSD', label: 'SSD Storage Size', value: `${tel.storageGb} GB`, metric: 'storage' },
    { id: 'TEL-TEMP', label: 'CPU Thermal Sensor', value: `${tel.cpuTempC}°C`, metric: 'temp' },
  ];

  const pickedFacts = rng.sample(KNOWLEDGE_GRAPH.filter((f) => /\d/.test(f.verified)), 4);
  const scienceTable = pickedFacts.map((f) => ({
    id: f.id,
    label: f.subject,
    value: f.keyStat,
    verifiedText: f.verified,
  }));

  const telRow = rng.pick(telemetryTable);
  const telIsHallu = rng.chance(0.6);

  const claims = rng.shuffle([
    {
      id: 'claim-sci-v',
      text: pickedFacts[0].verified,
      expectedVerdict: 'verified',
      sourceTable: 'A',
      proofRowId: pickedFacts[0].id,
      proofLabel: `Table A [${pickedFacts[0].id}] ${pickedFacts[0].subject}: ${pickedFacts[0].keyStat}`,
    },
    {
      id: 'claim-sci-h',
      text: pickedFacts[1].numHallucination,
      expectedVerdict: 'hallucination',
      sourceTable: 'A',
      proofRowId: pickedFacts[1].id,
      proofLabel: `Table A [${pickedFacts[1].id}] ${pickedFacts[1].subject}: ${pickedFacts[1].keyStat}`,
    },
    {
      id: 'claim-op',
      text: pickedFacts[2].opinion,
      expectedVerdict: 'opinion',
      sourceTable: null,
      proofRowId: null,
      proofLabel: 'Personal Opinion — cannot be proved in a data table.',
    },
    {
      id: 'claim-tel',
      text: buildTelemetryClaim(telRow, tel, telIsHallu),
      expectedVerdict: telIsHallu ? 'hallucination' : 'verified',
      sourceTable: 'B',
      proofRowId: telRow.id,
      proofLabel: `Table B [${telRow.id}] ${telRow.label}: ${telRow.value}`,
    },
  ]);

  return {
    signature: `hard:audit:${pickedFacts[0].id}:${pickedFacts[1].id}:${pickedFacts[2].id}:${telRow.id}:${telIsHallu ? 'H' : 'V'}`,
    tier: 'hard',
    mode: 'multi-source-audit',
    hardwareLabel: tel.hwModel,
    scienceTable,
    telemetryTable,
    claims,
    missionPrompt: 'Multi-Source Audit! Stamp each claim as Verified Fact, Opinion, or Subtle Numeric/Unit Hallucination (+ attach proof from Table A or Live Telemetry Table B), then export to Desk/School!',
  };
}

export function verifyRound(round) {
  return verifyBureauRound(round, KNOWLEDGE_GRAPH.length);
}
