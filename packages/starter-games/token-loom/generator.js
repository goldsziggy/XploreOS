/**
 * Next-Word Loom — Pure Procedural Generator Coordinator
 * Zero DOM dependencies: runs identically in XploreOS browser iframes and Node tests.
 */

import { createRng } from '../_sdk/procedural-director.js';
import { CORE_ADJECTIVES, CORE_DOMAINS, WILDCARD_TWISTS } from './data/core-domains.js';
import { HOMOGRAPH_SUBJECTS, HOMOGRAPHS } from './data/homographs.js';
import {
  MORPH_FRAMES,
  MORPHOLOGY_FAMILIES,
  STEERING_DOMAINS,
  STEERING_PROFILES,
} from './data/morphology-steering.js';
import {
  computeSoftmax,
  makeTokenBrick,
  simulateAutoWeave,
  steeringCandidatesFor,
  tokenIdFor,
  verifyRound,
} from './src/engine.js';

export {
  computeSoftmax,
  makeTokenBrick,
  simulateAutoWeave,
  steeringCandidatesFor,
  tokenIdFor,
  verifyRound,
};

export function generateRound({ rng: rawRng, tier = 'core', mastery = 0.3, roundNumber = 1 } = {}) {
  const rng = rawRng || createRng(`token-loom:${tier}:${roundNumber}`);

  if (tier === 'core') return generateCoreRound(rng, mastery, roundNumber);
  if (tier === 'medium') {
    const useHomograph = roundNumber % 2 === 1 ? rng.chance(0.55) : rng.chance(0.45);
    return useHomograph ? generateHomographRound(rng) : generateMorphologyRound(rng);
  }
  return generateSteeringRound(rng);
}

function generateCoreRound(rng, mastery, roundNumber) {
  const domain = rng.pick(CORE_DOMAINS);
  const subject = rng.pick(domain.subjects);
  const adj = rng.pick(CORE_ADJECTIVES);
  const frameIdx = rng.int(0, domain.frames.length - 1);
  const frame = domain.frames[frameIdx];

  const likelyWord = rng.pick(frame.likely);
  const secondWord = rng.pick(frame.second.filter((w) => w !== likelyWord));
  const mildWord = rng.pick(frame.mild.filter((w) => w !== likelyWord && w !== secondWord));
  const wildObj = rng.pick(
    WILDCARD_TWISTS.filter((w) => w.text !== likelyWord && w.text !== secondWord && w.text !== mildWord)
  );

  const goals = ['pick-likely', 'pick-wildcard', 'temp-weave'];
  const goal = goals[(roundNumber + rng.int(0, 2)) % goals.length];
  const initialTemp = goal === 'pick-wildcard' ? 0.85 : goal === 'temp-weave' ? 1.15 : 0.45;
  const promptTokens = frame.stem(adj, subject).map((w) => makeTokenBrick(w, 'word'));

  const candidates = [
    { text: likelyWord, role: 'likely', logit: 4.35, tokenId: tokenIdFor(likelyWord), prop: likelyWord },
    { text: secondWord, role: 'second', logit: 3.1, tokenId: tokenIdFor(secondWord), prop: secondWord },
    { text: mildWord, role: 'mild', logit: 1.85, tokenId: tokenIdFor(mildWord), prop: mildWord },
    { text: wildObj.text, role: 'wildcard', logit: 0.45, tokenId: tokenIdFor(wildObj.text), prop: wildObj.prop, funny: wildObj.funny },
  ];

  const targetWord = goal === 'pick-wildcard' ? wildObj.text : likelyWord;
  const tempGoalRange = goal === 'temp-weave' ? [0.1, 0.45] : null;
  const missionPrompt =
    goal === 'pick-likely'
      ? 'Pick the Emerald high-probability next word that fits the scene!'
      : goal === 'pick-wildcard'
        ? 'Spot the funny Amber wildcard twist at the bottom of the meter!'
        : 'Dial Surprise down to Calm (0.1–0.45) and press Auto-Weave for a steady prediction!';

  return {
    signature: `core:${domain.id}:${adj}:${subject}:f${frameIdx}:${likelyWord}:${wildObj.text}:${goal}`,
    tier: 'core',
    mode: 'core',
    goal,
    domainId: domain.id,
    domainLabel: domain.label,
    palette: domain.palette,
    subject,
    adjective: adj,
    promptTokens,
    candidates,
    targetWord,
    tempGoalRange,
    initialTemp,
    lockedClicks: false,
    missionPrompt,
    masteryHint: mastery > 0.6 ? 'Notice how sliding Surprise flattens or sharpens the 4 probability bars.' : 'Higher bars mean the AI thinks that token fits best.',
  };
}

function generateHomographRound(rng) {
  const homo = rng.pick(HOMOGRAPHS);
  const targetMeaningKey = rng.chance(0.5) ? 'A' : 'B';
  const startMeaningKey = targetMeaningKey === 'A' ? 'B' : 'A';
  const targetMeaning = homo.meanings[targetMeaningKey];
  const startMeaning = homo.meanings[startMeaningKey];

  const subj = rng.pick(HOMOGRAPH_SUBJECTS);
  const frameIdx = rng.int(0, homo.frames.length - 1);
  const startAnchor = rng.pick(startMeaning.anchors);
  const targetAnchor = rng.pick(targetMeaning.anchors);
  const targetTop = rng.pick(targetMeaning.nextLikely);
  const targetAlt = rng.pick(targetMeaning.nextSecond);
  const startTop = rng.pick(startMeaning.nextLikely);
  const wildObj = rng.pick(WILDCARD_TWISTS);

  const frameWords = homo.frames[frameIdx](subj, startAnchor);
  const anchorIndex = frameWords.indexOf(startAnchor);
  const promptTokens = frameWords.map((w, idx) =>
    makeTokenBrick(w, idx === anchorIndex ? 'context-anchor' : w === homo.word ? 'homograph' : 'word')
  );

  const candidatesByMeaning = {
    [startMeaningKey]: [
      { text: startTop, role: 'likely', logit: 4.4, tokenId: tokenIdFor(startTop) },
      { text: targetTop, role: 'other-meaning', logit: 1.35, tokenId: tokenIdFor(targetTop) },
      { text: targetAlt, role: 'other-alt', logit: 1.0, tokenId: tokenIdFor(targetAlt) },
      { text: wildObj.text, role: 'wildcard', logit: 0.35, tokenId: tokenIdFor(wildObj.text) },
    ],
    [targetMeaningKey]: [
      { text: targetTop, role: 'likely', logit: 4.45, tokenId: tokenIdFor(targetTop) },
      { text: targetAlt, role: 'second', logit: 3.05, tokenId: tokenIdFor(targetAlt) },
      { text: startTop, role: 'other-meaning', logit: 1.15, tokenId: tokenIdFor(startTop) },
      { text: wildObj.text, role: 'wildcard', logit: 0.35, tokenId: tokenIdFor(wildObj.text) },
    ],
  };

  return {
    signature: `med:homo:${homo.word}:${targetMeaningKey}:${subj}:f${frameIdx}:${startAnchor}:${targetAnchor}:${targetTop}`,
    tier: 'medium',
    mode: 'homograph',
    homographWord: homo.word,
    domainId: 'homograph',
    domainLabel: `Context Shift: "${homo.word}"`,
    palette: ['#1e1b4b', '#312e81', '#38bdf8'],
    subject: subj,
    promptTokens,
    anchorIndex,
    startMeaningKey,
    targetMeaningKey,
    meanings: {
      [startMeaningKey]: { key: startMeaningKey, label: startMeaning.label, scene: startMeaning.scene, anchor: startAnchor },
      [targetMeaningKey]: { key: targetMeaningKey, label: targetMeaning.label, scene: targetMeaning.scene, anchor: targetAnchor },
    },
    candidatesByMeaning,
    targetWord: targetTop,
    initialTemp: 0.55,
    lockedClicks: false,
    missionPrompt: `Click the glowing context brick ("${startAnchor}") to switch to "${targetAnchor}" (${targetMeaning.label}), then weave the new Emerald next word!`,
    masteryHint: 'One word earlier in a sentence can completely flip the AI probability bars!',
  };
}

function generateMorphologyRound(rng) {
  const fam = rng.pick(MORPHOLOGY_FAMILIES);
  const subj = rng.pick(HOMOGRAPH_SUBJECTS);
  const frameIdx = rng.int(0, MORPH_FRAMES.length - 1);
  const introLine = MORPH_FRAMES[frameIdx](subj, fam.clue);
  const domain = CORE_DOMAINS.find((d) => d.id === fam.domain) || CORE_DOMAINS[0];

  const targetPiece = fam.missing === 'prefix' ? fam.prefix : fam.suffix;
  const distractors = rng.shuffle(fam.distractors).slice(0, 3);
  const candidates = [
    { text: targetPiece, role: 'likely', logit: 4.4, tokenId: tokenIdFor(targetPiece) },
    { text: distractors[0], role: 'second', logit: 2.35, tokenId: tokenIdFor(distractors[0]) },
    { text: distractors[1], role: 'mild', logit: 1.45, tokenId: tokenIdFor(distractors[1]) },
    { text: distractors[2], role: 'wildcard', logit: 0.55, tokenId: tokenIdFor(distractors[2]) },
  ];

  const morphSlots = [];
  if (fam.prefix) {
    morphSlots.push(
      fam.missing === 'prefix' ? { slot: 'prefix', blank: true, text: '???', kind: 'prefix' } : makeTokenBrick(fam.prefix, 'prefix')
    );
  }
  morphSlots.push(makeTokenBrick(fam.root, 'root'));
  if (fam.suffix) {
    morphSlots.push(
      fam.missing === 'suffix' ? { slot: 'suffix', blank: true, text: '???', kind: 'suffix' } : makeTokenBrick(fam.suffix, 'suffix')
    );
  }

  return {
    signature: `med:morph:${fam.prefix}${fam.root}${fam.suffix}:${fam.missing}:${subj}:f${frameIdx}:${distractors[0]}`,
    tier: 'medium',
    mode: 'morphology',
    domainId: domain.id,
    domainLabel: `Sub-Word Bricks: ${fam.root}`,
    palette: domain.palette,
    subject: subj,
    introLine,
    promptTokens: introLine.split(/\s+/).map((w) => makeTokenBrick(w, 'word')),
    morphSlots,
    missingPart: fam.missing,
    assembledWord: `${fam.prefix.replace('-', '')}${fam.root}${fam.suffix.replace('-', '')}`,
    targetWord: targetPiece,
    candidates,
    initialTemp: 0.5,
    lockedClicks: false,
    missionPrompt: `Snap the missing ${fam.missing} token brick onto root "${fam.root}" to match the clue!`,
    masteryHint: 'LLMs split long words into reusable prefix, root, and suffix tokens with their own IDs.',
  };
}

function generateSteeringRound(rng) {
  const domain = rng.pick(STEERING_DOMAINS);
  const setting = rng.pick(domain.settings);
  const action = rng.pick(domain.actions);
  const prop = rng.pick(domain.props);
  const profile = rng.pick(STEERING_PROFILES);
  const subj = rng.pick((CORE_DOMAINS.find((d) => d.id === domain.id)?.subjects) || ['explorer', 'robot', 'fox']);

  const otherDomains = rng.shuffle(STEERING_DOMAINS.filter((d) => d.id !== domain.id)).slice(0, 3);
  const decoyAnchors = [
    rng.pick(otherDomains[0].settings),
    rng.pick(otherDomains[1].actions),
    rng.pick(otherDomains[2].props),
  ].filter((w) => w !== setting && w !== action && w !== prop);

  const solutionAnchors = [setting, action, prop];
  const anchorBank = rng.shuffle([
    ...solutionAnchors.map((w, idx) => ({ text: w, category: idx === 0 ? 'Setting' : idx === 1 ? 'Action' : 'Prop', tokenId: tokenIdFor(w), onTarget: true })),
    ...decoyAnchors.map((w, idx) => ({ text: w, category: idx === 0 ? 'Setting' : idx === 1 ? 'Action' : 'Prop', tokenId: tokenIdFor(w), onTarget: false })),
  ]);

  return {
    signature: `hard:steer:${domain.id}:${subj}:${setting}:${action}:${prop}:${profile.id}:${decoyAnchors[0]}`,
    tier: 'hard',
    mode: 'steering',
    domainId: domain.id,
    domainLabel: domain.label,
    palette: domain.palette,
    subject: subj,
    targetAttributes: [
      { key: 'Setting', value: setting },
      { key: 'Action', value: action },
      { key: 'Prop', value: prop },
    ],
    anchorBank,
    decoyAnchors,
    loopWord: domain.loopWord,
    nonsense: domain.nonsense,
    tempWindow: profile.tempWindow,
    profileLabel: profile.label,
    loopProne: profile.loopProne,
    requiresRepeatShield: profile.requiresRepeatShield,
    initialTemp: 1.25,
    initialRepeatShield: false,
    lockedClicks: true,
    solution: { anchors: solutionAnchors, idealTemp: profile.idealTemp, repeatShield: profile.requiresRepeatShield },
    missionPrompt: `Direct clicks are LOCKED! Snap 3 anchor tokens for the Target Scene, tune Surprise (${profile.tempWindow[0]}–${profile.tempWindow[1]}), enable Repeat Shield, and press Auto-Weave!`,
    masteryHint: profile.hint,
  };
}
