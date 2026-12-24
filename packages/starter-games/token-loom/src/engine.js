/**
 * Next-Word Loom — Softmax Math, Steering Simulator & Constructive Verifier
 * Zero DOM dependencies: shared by generator.js, app.js, and Node tests.
 */

import { hashString } from '../../_sdk/procedural-director.js';

export function tokenIdFor(piece) {
  const clean = String(piece ?? '').trim().toLowerCase();
  const h = hashString(`tok:${clean}`);
  return 12 + (h % 979);
}

export function computeSoftmax(candidates, temperature = 0.65, opts = {}) {
  const temp = Math.max(0.08, Math.min(1.6, Number(temperature) || 0.65));
  const repeatShield = Boolean(opts.repeatShield);
  const recentSet = new Set(
    (opts.recentWords || []).map((w) => String(w || '').trim().toLowerCase())
  );

  const scaled = candidates.map((c) => {
    const word = String(c.text ?? '').trim().toLowerCase();
    let logit = Number(c.logit ?? 1);
    if (repeatShield && (recentSet.has(word) || c.isLoopWord)) {
      logit -= 3.2;
    }
    return logit / temp;
  });

  const maxLogit = Math.max(...scaled);
  const exps = scaled.map((s) => Math.exp(Math.max(-40, s - maxLogit)));
  const sum = exps.reduce((acc, v) => acc + v, 0) || 1;
  const probs = exps.map((e) => e / sum);
  const maxProb = Math.max(...probs);

  return candidates.map((c, idx) => {
    const prob = probs[idx];
    let band = 'mid';
    if (c.role === 'wildcard' || prob < 0.14) band = 'wild';
    else if (prob >= Math.max(0.36, maxProb - 0.04)) band = 'high';
    return {
      ...c,
      tokenId: c.tokenId ?? tokenIdFor(c.text),
      prob,
      pct: Math.round(prob * 1000) / 10,
      band,
    };
  });
}

export function makeTokenBrick(text, kind = 'word', extra = {}) {
  return { text, kind, tokenId: tokenIdFor(text), ...extra };
}

export function simulateAutoWeave(round, chosenAnchors, temperature, repeatShield) {
  if (!round || round.mode !== 'steering') {
    return { status: 'invalid', outputTokens: [], reason: 'Not a steering round.' };
  }
  const temp = Number(temperature) || 0.6;
  const chosen = (chosenAnchors || []).filter(Boolean);
  const targetSet = new Set(round.solution.anchors);
  const matched = chosen.filter((a) => targetSet.has(a));
  const [minT, maxT] = round.tempWindow;

  if (!repeatShield && (temp <= 0.35 || (round.loopProne && temp <= maxT))) {
    const lw = round.loopWord || 'ran';
    return {
      status: 'loop',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, lw, lw, lw, lw],
      headline: 'Repetition Loop!',
      reason: `Without Repeat Shield, the model got stuck repeating "${lw} ${lw} ${lw}"! Turn Repeat Shield ON.`,
    };
  }
  if (temp > maxT + 0.001) {
    return {
      status: 'nonsense',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, ...round.nonsense],
      headline: 'High-Temp Nonsense!',
      reason: `Surprise (${temp.toFixed(2)}) is too wild! Dial Temperature below ${maxT.toFixed(2)}.`,
    };
  }
  if (temp < minT - 0.001) {
    return {
      status: 'too-calm',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, 'sat', 'still', 'by', 'the', 'wall'],
      headline: 'Too Frozen!',
      reason: `Surprise (${temp.toFixed(2)}) is below ${minT.toFixed(2)} — raise Temperature into the sweet spot.`,
    };
  }
  if (chosen.length < 3 || matched.length < 3) {
    return {
      status: 'off-target',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, 'wandered', 'near', chosen[0] || 'nowhere', 'with', chosen[1] || 'fog'],
      headline: `Off-Target Scene (${matched.length}/3 Anchors)`,
      reason: 'Snap all 3 anchor tokens that match the Target Scene Setting, Action, and Prop!',
    };
  }

  const [setting, action, prop] = round.solution.anchors;
  return {
    status: 'success',
    matchedCount: 3,
    outputTokens: ['Near', 'the', setting, 'the', round.subject, action, 'with', 'a', prop],
    headline: 'Target Scene Woven!',
    reason: 'Perfect anchor tokens, balanced Temperature, and Repeat Shield stopped every loop!',
  };
}

export function steeringCandidatesFor(round, chosenAnchors) {
  const chosenSet = new Set(chosenAnchors || []);
  const [, , prop] = round.solution.anchors;
  const matchCount = round.solution.anchors.filter((a) => chosenSet.has(a)).length;

  return [
    { text: prop, role: 'target', logit: 1.4 + matchCount * 1.15, note: 'Target Scene Prop' },
    { text: round.loopWord, role: 'loop', isLoopWord: true, logit: 3.3 - matchCount * 0.2, note: 'Loop Risk Word' },
    { text: round.decoyAnchors[0] || 'cloud', role: 'decoy', logit: 2.5 - matchCount * 0.55, note: 'Decoy Drift' },
    { text: round.nonsense[1] || 'pickle', role: 'wildcard', logit: 0.45, note: 'Wild Nonsense' },
  ];
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object' || !round.signature) return false;

  if (round.mode === 'core') {
    if (!Array.isArray(round.candidates) || round.candidates.length !== 4) return false;
    const words = new Set(round.candidates.map((c) => c.text));
    if (words.size !== 4 || !words.has(round.targetWord)) return false;
    const dist = computeSoftmax(round.candidates, 0.4);
    if (Math.abs(dist.reduce((a, c) => a + c.prob, 0) - 1) > 0.001) return false;
    const top = [...dist].sort((a, b) => b.prob - a.prob)[0];
    return round.goal === 'pick-wildcard' || top.text === round.targetWord;
  }

  if (round.mode === 'homograph') {
    const startDist = computeSoftmax(round.candidatesByMeaning[round.startMeaningKey], 0.45);
    const targetDist = computeSoftmax(round.candidatesByMeaning[round.targetMeaningKey], 0.45);
    const topStart = [...startDist].sort((a, b) => b.prob - a.prob)[0]?.text;
    const topTarget = [...targetDist].sort((a, b) => b.prob - a.prob)[0]?.text;
    return Boolean(topStart && topTarget && topStart !== topTarget && topTarget === round.targetWord && round.anchorIndex >= 0 && round.anchorIndex < round.promptTokens.length);
  }

  if (round.mode === 'morphology') {
    if (!Array.isArray(round.morphSlots) || round.morphSlots.length < 2 || !round.morphSlots.some((s) => s.blank)) return false;
    const dist = computeSoftmax(round.candidates, 0.45);
    const top = [...dist].sort((a, b) => b.prob - a.prob)[0];
    return Boolean(top && top.text === round.targetWord && new Set(round.candidates.map((c) => c.text)).size === 4);
  }

  if (round.mode === 'steering') {
    if (!round.lockedClicks || !round.solution || round.solution.anchors.length !== 3) return false;
    const bankTexts = new Set(round.anchorBank.map((a) => a.text));
    if (bankTexts.size < 6 || round.solution.anchors.some((a) => !bankTexts.has(a))) return false;
    if (simulateAutoWeave(round, round.solution.anchors, round.solution.idealTemp, round.solution.repeatShield).status !== 'success') return false;
    if (simulateAutoWeave(round, round.solution.anchors, 0.2, false).status !== 'loop') return false;
    return simulateAutoWeave(round, round.solution.anchors, 1.4, true).status === 'nonsense';
  }

  return false;
}
