/**
 * Edison's Verification Bureau — Evaluators, Desk Report Formatter & Constructive Verifier
 */

export function evaluateTrainingCrate(round, addedIds = []) {
  if (!round || round.mode !== 'training-crate') {
    return { accuracy: 0, passed: false, polluted: false, results: [] };
  }
  const addedSet = new Set(addedIds);
  const missingIds = new Set(round.missingIds);
  const distractorIds = new Set(round.distractorIds);

  const polluted = [...addedSet].some((id) => distractorIds.has(id));
  const coveredCount = [...missingIds].filter((id) => addedSet.has(id)).length;

  const results = round.testBench.map((item) => {
    if (item.group === 'starter') {
      return { ...item, recognized: !polluted };
    }
    const recognized = !polluted && addedSet.has(item.id);
    return { ...item, recognized };
  });

  const hits = results.filter((r) => r.recognized).length;
  const accuracy = Math.round((hits / results.length) * 100);
  const passed = !polluted && coveredCount === missingIds.size && accuracy === 100;

  return { accuracy, passed, polluted, coveredCount, neededCount: missingIds.size, results };
}

export function formatAuditReportDoc(round, stamps = {}) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    '====================================================',
    "EDISON'S VERIFICATION BUREAU — CERTIFIED AUDIT REPORT",
    '====================================================',
    `Date: ${date}`,
    `Mode: ${round.tier.toUpperCase()} (${round.mode})`,
    `Dossier Signature: ${round.signature}`,
    '',
    'AUDITED CLAIMS:',
  ];

  const items = round.claims || round.sentences || [];
  items.forEach((c, idx) => {
    const st = stamps[c.id] || {};
    lines.push(`${idx + 1}. "${c.text}"`);
    lines.push(`   Stamp: ${String(st.verdict || c.expectedVerdict).toUpperCase()}`);
    if (c.proofLabel) lines.push(`   Proof Source: ${c.proofLabel}`);
  });

  if (round.telemetryTable?.length) {
    lines.push('', 'LIVE XPLOREOS HARDWARE TELEMETRY VERIFIED:');
    round.telemetryTable.forEach((row) => {
      lines.push(` - ${row.label}: ${row.value}`);
    });
  }

  lines.push('', 'Certified by XploreOS Explorer Auditor.');
  return lines.join('\n');
}

export function verifyBureauRound(round, knowledgeGraphSize) {
  if (!round || typeof round !== 'object' || !round.signature) return false;
  if (knowledgeGraphSize < 120) return false;

  if (round.mode === 'training-crate') {
    const start = evaluateTrainingCrate(round, []);
    if (start.passed || start.accuracy >= 100) return false;
    const solved = evaluateTrainingCrate(round, round.missingIds);
    if (!solved.passed || solved.accuracy !== 100) return false;
    const polluted = evaluateTrainingCrate(round, [...round.missingIds, round.distractorIds[0]]);
    return polluted.passed === false && polluted.polluted === true;
  }

  if (round.mode === 'privacy-shield') {
    if (!Array.isArray(round.slips) || round.slips.length < 2) return false;
    return (
      round.slips.some((s) => s.expectedVerdict === 'private') &&
      round.slips.some((s) => s.expectedVerdict === 'safe')
    );
  }

  if (round.mode === 'hallucination-scan') {
    if (!Array.isArray(round.sentences) || round.sentences.length !== 3) return false;
    const cardIds = new Set((round.fieldGuideCards || []).map((c) => c.id));
    const seenFacts = new Set();
    let hasHallu = false;
    let hasVerified = false;
    for (const s of round.sentences) {
      if (seenFacts.has(s.factId) || !cardIds.has(s.proofCardId)) return false;
      seenFacts.add(s.factId);
      if (s.expectedVerdict === 'hallucination') hasHallu = true;
      if (s.expectedVerdict === 'verified') hasVerified = true;
    }
    return hasHallu && hasVerified;
  }

  if (round.mode === 'multi-source-audit') {
    if (!Array.isArray(round.claims) || round.claims.length !== 4) return false;
    const tableAIds = new Set((round.scienceTable || []).map((r) => r.id));
    const tableBIds = new Set((round.telemetryTable || []).map((r) => r.id));
    let hasV = false;
    let hasO = false;
    let hasH = false;
    for (const c of round.claims) {
      if (c.expectedVerdict === 'verified') hasV = true;
      if (c.expectedVerdict === 'opinion') hasO = true;
      if (c.expectedVerdict === 'hallucination') hasH = true;
      if (c.proofRowId && !tableAIds.has(c.proofRowId) && !tableBIds.has(c.proofRowId)) return false;
    }
    return hasV && hasO && hasH && tableBIds.size >= 4;
  }

  return false;
}
