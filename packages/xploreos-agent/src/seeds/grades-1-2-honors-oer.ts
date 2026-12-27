/**
 * XploreOS v0.9 — Grades 1–2 Honors OER Starter Curriculum & 8 Complete Vector Blueprints
 *
 * 100% Open Educational Resource (OER) spine:
 * - Math: Illustrative Mathematics K–5 (CC BY 4.0) & EngageNY/Eureka Math (CC BY-NC-SA 4.0)
 * - Reading & Writing: UFLI Foundations & Core Knowledge CKLA (CC BY-NC-SA 4.0)
 * - Science: OpenSciEd Elementary Grades 1–2 (CC BY 4.0)
 * - History & Geography: Core Knowledge CKHG Grades 1–2 (CC BY-NC-SA 4.0)
 * - Logic, Coding & AI: CS Unplugged & AI4K12 K–2 (CC BY-NC-SA 4.0)
 */
import {
  WorksheetBlueprintSchema,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type StarterOerBlueprintSummary,
  type WorksheetBlueprint,
} from '@xploreos/shared';
import type { SqlDb } from '../services/screen-time.js';

export interface HonorsScopeTrimesterUnit {
  trimester: 1 | 2 | 3;
  weeksLabel: string;
  focusTitle: string;
  skillsSummary: string;
}

export interface HonorsSubjectScopeSequence {
  gradeBand: '1' | '2';
  subject: EducationSubjectSlug;
  oerSpineId: string;
  oerSource: string;
  oerLicense: string;
  linkedApps: string[];
  trimesters: [HonorsScopeTrimesterUnit, HonorsScopeTrimesterUnit, HonorsScopeTrimesterUnit];
}

/**
 * 41-Week Honors Scope & Sequence metadata for Grades 1 & 2 across all 6 subjects
 * (Weeks 17–18 reserved as default winter holiday break weeks).
 */
export const HONORS_SCOPE_AND_SEQUENCE_G1_G2: HonorsSubjectScopeSequence[] = [
  // ================= GRADE 1 =================
  {
    gradeBand: '1',
    subject: 'math',
    oerSpineId: 'im-math-g1',
    oerSource: 'Illustrative Mathematics Grade 1 + EngageNY Eureka G1',
    oerLicense: 'CC BY 4.0',
    linkedApps: ['wrap-ups-drill', 'lunchbox-lab'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Make-10 & Relational Equivalence',
        skillsSummary:
          'Number bonds to 10; Bridging-10 addition (8+7=8+2+5); subtraction as unknown-addend; true/false balance equations (9+4 = 10+3).',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Place Value to 120 & Comparison Bar Models',
        skillsSummary:
          'Tens & ones bundles; +/-10 mentally; composing a ten (37+8); Compare: Difference Unknown tape diagrams.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Early Regrouping, Partitioning & Data/Time/Money',
        skillsSummary:
          '2-digit addition within 100; halves & fourths (1/2, 1/4); analog clocks (hour, half-hour, 5-min Honors stretch); coins to 75c.',
      },
    ],
  },
  {
    gradeBand: '1',
    subject: 'reading_ela',
    oerSpineId: 'ufli-ckla-g1',
    oerSource: 'UFLI Foundations Lessons 35–83 + Core Knowledge CKLA Grade 1',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['phonogram-chunk-studio', 'dispatch-desk'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Closed Syllables, Digraphs & Blends',
        skillsSummary:
          'Floss rule (ff/ll/ss/zz), digraphs (sh, ch, th, wh, ck, ng), initial/final blends, 2-syllable closed compounds (sunset, catnip).',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'VCe, Vowel Teams & R-Controlled',
        skillsSummary:
          'Silent-e (a_e, i_e, o_e, u_e), core vowel teams (ai/ay, ee/ea, oa/ow, igh), Bossy-R (ar, or, er/ir/ur), endings (-ed, -ing).',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Diphthongs, Open Syllables & Decodable Nonfiction',
        skillsSummary:
          'oi/oy, ou/ow, oo; V/CV open vs closed syllable splitting; 120-word decodable passages with literal & inferential checks.',
      },
    ],
  },
  {
    gradeBand: '1',
    subject: 'writing',
    oerSpineId: 'ckla-writing-g1',
    oerSource: 'Core Knowledge CKLA Grade 1 + Science of Reading Encoding',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['story-writer', 'phonogram-chunk-studio'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Complete Sentence Mechanics',
        skillsSummary: 'Subject + action predicate, capital + end mark (. ? !), dictated CVC & digraph encoding.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Expanding Sentences & Early Prefixes',
        skillsSummary: 'Conjunctions (because, but, so), sensory adjectives, prefixes (un-, re-), 3-sentence narratives.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Opinion & Informational Paragraphs',
        skillsSummary: 'Topic sentence + 2 evidence facts + wrap-up; illustrated Build-a-Planet field entries.',
      },
    ],
  },
  {
    gradeBand: '1',
    subject: 'science',
    oerSpineId: 'openscied-g1',
    oerSource: 'OpenSciEd Elementary Grade 1 (Units 1.1–1.4)',
    oerLicense: 'CC BY 4.0',
    linkedApps: ['maker-quest-snap', 'torque-contraptions'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Unit 1.1 Light & Sight',
        skillsSummary: 'Pinhole illumination; transparent, translucent, opaque barriers; mirror reflection paths.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Unit 1.2 Sound Waves & Signals',
        skillsSummary: 'Vibration causes sound; sound vibrates distant membranes; engineering long-distance signals.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Unit 1.3 Sky Patterns & Unit 1.4 Biomimicry',
        skillsSummary: 'Sun/shadow arc tracking; seasonal daylight data; biomimicry structural defenses.',
      },
    ],
  },
  {
    gradeBand: '1',
    subject: 'history_geo',
    oerSpineId: 'ckhg-g1',
    oerSource: 'Core Knowledge History & Geography (CKHG Grade 1)',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['scrunchmap-caller', 'ancient-chronicle'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Continents, Oceans & Map Instruments',
        skillsSummary: '7 continents, 5 oceans, compass rose (N/E/S/W), map key symbols, state borders & capitals.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Cradles of Civilization',
        skillsSummary: 'Mesopotamia (Tigris/Euphrates canals, cuneiform) & Ancient Egypt (Nile flood silt, hieroglyphs).',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Early Americas & Community Civics',
        skillsSummary: 'Maya/Aztec/Inca astronomical cities; Thirteen Colonies to American symbols & civic roles.',
      },
    ],
  },
  {
    gradeBand: '1',
    subject: 'logic_coding',
    oerSpineId: 'cs-unplugged-ai4k12-g1',
    oerSource: 'CS Unplugged + AI4K12 K–2 Guidelines',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['luk-logic-deck', 'clockwork-bug-bot', 'next-word-loom'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Spatial Analogies & Sequences',
        skillsSummary: 'Rotations, reflections, matrix patterns, step-by-step recipe algorithms, finding sequence bugs.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Loops, Pixel Encoding & Conditionals',
        skillsSummary: 'REPEAT N blocks, Run-Length Pixel Art, IF / ELSE rule sorting.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'How AI Learns Patterns',
        skillsSummary: 'Dataset classification blind spots, next-word pattern probability, Red Privacy Shield rules.',
      },
    ],
  },

  // ================= GRADE 2 =================
  {
    gradeBand: '2',
    subject: 'math',
    oerSpineId: 'im-math-g2',
    oerSource: 'Illustrative Mathematics Grade 2 + EngageNY Eureka G2',
    oerLicense: 'CC BY 4.0',
    linkedApps: ['lunchbox-lab', 'wrap-ups-drill'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Fluency Within 20, Data & Metric Length',
        skillsSummary: 'Bar/picture graphs (scale 2); cm & m differences; 2-step Add To & Compare tape diagrams within 100.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: '3-Digit Place Value & Regrouping Within 1,000',
        skillsSummary: 'Non-standard bundling (2 hundreds + 14 tens); vertical addition & subtraction with carry_box regrouping.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Arrays, Fractions, Exact Change & Early Multiplication',
        skillsSummary: 'Change from $1.00 & $5.00; halves/thirds/fourths; R x C arrays & Honors x2, x5, x10, x3 foundations.',
      },
    ],
  },
  {
    gradeBand: '2',
    subject: 'reading_ela',
    oerSpineId: 'ufli-ckla-g2',
    oerSource: 'UFLI Foundations Lessons 84–128 + Core Knowledge CKLA Grade 2',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['phonogram-chunk-studio', 'dispatch-desk'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: '6 Syllable Types & Advanced Vowel Teams',
        skillsSummary: 'Closed, Open, VCe, Vowel Team, R-Controlled, Consonant-le; ew/ui/ue, au/aw, ea variations.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Silent Letters, Soft c/g & Morphological Matrices',
        skillsSummary: 'kn, wr, mb, -dge/-tch, tion/sion; word sums (re+view+ing, un+lock+able, pre-, mis-, -less, -ment).',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Multi-Paragraph Nonfiction & Dual-Witness Evidence',
        skillsSummary: 'Main idea vs supporting details, context clues, comparing two witness or informational reports.',
      },
    ],
  },
  {
    gradeBand: '2',
    subject: 'writing',
    oerSpineId: 'ckla-writing-g2',
    oerSource: 'Core Knowledge CKLA Grade 2',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['story-writer', 'prompt-foundry'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Parts of Speech & Compound Sentences',
        skillsSummary: 'Irregular plural nouns, past-tense irregular verbs, adjectives/adverbs, FANBOYS compound sentences.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Structured Evidence Paragraphs (CER)',
        skillsSummary: 'Claim + 2 cited lab/text facts + concluding insight; revising vague sentences for specificity.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Research Reports & Narrative Revision',
        skillsSummary: 'Multi-paragraph field guides, dialogue punctuation, editing checklists saved to Desk/My Stories/.',
      },
    ],
  },
  {
    gradeBand: '2',
    subject: 'science',
    oerSpineId: 'openscied-g2',
    oerSource: 'OpenSciEd Elementary Grade 2 (Units 2.1–2.3)',
    oerLicense: 'CC BY 4.0',
    linkedApps: ['maker-quest-snap', 'torque-contraptions'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Unit 2.1 Matter & Material Properties',
        skillsSummary: 'Reversible vs irreversible heating/cooling; testing hardness, absorbency, and flexibility.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'Unit 2.2 Earth Changing Landforms',
        skillsSummary: 'Fast vs slow Earth events; fair-test erosion modeling; contour maps & levee engineering.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Unit 2.3 Plant Dispersal & Biodiversity',
        skillsSummary: 'Seed aerodynamic/hook dispersal testing; pollination interdependence; habitat diversity.',
      },
    ],
  },
  {
    gradeBand: '2',
    subject: 'history_geo',
    oerSpineId: 'ckhg-g2',
    oerSource: 'Core Knowledge History & Geography (CKHG Grade 2)',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['ancient-chronicle', 'scrunchmap-caller'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Ancient India, China & Greece',
        skillsSummary: 'Indus/Yellow River geography, silk/paper inventions, Athens vs Sparta, mountain/sea isolation.',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'North American Geography & U.S. Constitution',
        skillsSummary: 'Major U.S. mountain ranges/rivers, map scale (1 step = 50 km), constitutional branches.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Westward Expansion, Civil Rights & Immigration',
        skillsSummary: 'Erie Canal, Transcontinental Railroad logistics, Ellis Island, primary-source timelines.',
      },
    ],
  },
  {
    gradeBand: '2',
    subject: 'logic_coding',
    oerSpineId: 'cs-unplugged-ai4k12-g2',
    oerSource: 'CS Unplugged + AI4K12 K–2 Guidelines',
    oerLicense: 'CC BY-NC-SA 4.0',
    linkedApps: ['torque-contraptions', 'prompt-foundry', 'verification-bureau'],
    trimesters: [
      {
        trimester: 1,
        weeksLabel: 'Weeks 1–13',
        focusTitle: 'Boolean Logic Gates & Sorting Networks',
        skillsSummary: 'Multi-attribute AND / OR / NOT filtering, binary place-value dots (1, 2, 4, 8, 16).',
      },
      {
        trimester: 2,
        weeksLabel: 'Weeks 14–27',
        focusTitle: 'State Tracing, Nested Loops & Context Windows',
        skillsSummary: 'Dry-running 8-step robot algorithms with variables; 5-slot prompt context window.',
      },
      {
        trimester: 3,
        weeksLabel: 'Weeks 28–41',
        focusTitle: 'Hallucination & Quantitative Fact-Checking',
        skillsSummary: 'Distinguishing verified facts, subjective opinions, and confident AI hallucinations.',
      },
    ],
  },
];

export interface StarterOerSeedRecord {
  id: string;
  code: string;
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  skillTag: string;
  title: string;
  subtitle: string;
  standardsCodes: string[];
  oerAttribution: string;
  oerLicense: string;
  blueprint: WorksheetBlueprint;
}

const LIGHT_BARRIER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 72">
  <rect x="6" y="24" width="38" height="24" rx="4" fill="#FEF1CF" stroke="#18181B" stroke-width="2"/>
  <line x1="46" y1="36" x2="108" y2="36" stroke="#D97706" stroke-width="2.5"/>
  <rect x="112" y="10" width="12" height="52" fill="#DCE9FE" stroke="#1D4ED8" stroke-width="2"/>
  <line x1="126" y1="36" x2="188" y2="36" stroke="#D97706" stroke-width="2.5"/>
  <rect x="192" y="10" width="14" height="52" fill="#18181B" stroke="#18181B" stroke-width="2"/>
  <rect x="214" y="18" width="36" height="36" fill="#E5DEC9" stroke="#52525B" stroke-width="1.5"/>
</svg>`;

const MATERIAL_MATRIX_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 76">
  <rect x="8" y="8" width="264" height="60" rx="4" fill="#FFFFFF" stroke="#18181B" stroke-width="1.5"/>
  <line x1="8" y1="28" x2="272" y2="28" stroke="#18181B" stroke-width="1.2"/>
  <line x1="8" y1="48" x2="272" y2="48" stroke="#18181B" stroke-width="1"/>
  <line x1="96" y1="8" x2="96" y2="68" stroke="#18181B" stroke-width="1"/>
  <line x1="184" y1="8" x2="184" y2="68" stroke="#18181B" stroke-width="1"/>
  <circle cx="140" cy="38" r="5" fill="#1D4ED8"/>
  <circle cx="228" cy="38" r="5" fill="#0F9165"/>
  <circle cx="140" cy="58" r="5" fill="#D97706"/>
  <rect x="222" y="53" width="12" height="10" fill="#DC2626"/>
</svg>`;

const RAW_STARTER_OER_RECORDS: StarterOerSeedRecord[] = [
  // 1. G1-M1: Make-a-Ten Bridging & Balance Equations
  {
    id: 'oer-g1-m1',
    code: 'G1-M1',
    gradeBand: '1',
    subject: 'math',
    skillTag: 'make_ten_bridging_balance',
    title: 'Make-a-Ten Bridging & Balance Equations',
    subtitle: 'Grade 1 Honors Math · Ten-Frames, Integer Bars & Relational =',
    standardsCodes: ['1.OA.C.6', '1.OA.D.7', '1.OA.A.2'],
    oerAttribution: 'Adapted from Illustrative Mathematics G1 Unit 3 & EngageNY G1 Module 2 (CC BY 4.0)',
    oerLicense: 'CC BY 4.0',
    blueprint: {
      title: 'Make-a-Ten Bridging & Balance Equations',
      subtitle: 'G1-M1 · Grade 1 Honors Math (IM G1 / 1.OA.C.6, 1.OA.D.7)',
      subject: 'math',
      gradeBand: '1',
      skillTag: 'make_ten_bridging_balance',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Builds conceptual Make-a-Ten bridging with ten-frames and integer bars, relational equivalence across mixed equals-sign positions, and a 3-addend Honors transfer puzzle.',
      instructions:
        'Make a full 10 first using the ten-frames and balance beam. Remember: "=" means both sides have the same total!',
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Ten-Frames', 'Integer Bars', 'Mixed = Sign', 'Honors ★'],
      oerAttribution: 'Adapted from Illustrative Mathematics G1 Unit 3 & EngageNY G1 Module 2 (CC BY 4.0)',
      sections: [
        {
          heading: 'Part A — Make-a-Ten Bridging (Ten-Frames & Mixed =)',
          visualModel: {
            kind: 'ten_frame_pair',
            firstCount: 8,
            secondCount: 6,
            caption: 'Bridge to 10: Move 2 crimson dots to fill the first ten-frame, then add the leftover dots.',
          },
          items: [
            {
              id: 'g1m1_i1',
              number: 1,
              layout: 'horizontal_equation',
              promptText: '8 + 6 =',
              tokens: ['8', '+', '6', '='],
              topOperand: 8,
              bottomOperand: 6,
              operator: '+',
              fields: [{ id: 'g1m1_f1', kind: 'number_box', promptSummary: '8 + 6 =', maxLength: 3 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f1',
                  acceptedAnswers: ['14'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'make_ten_bridge_error',
                  socraticHintSeeds: [
                    'Look at the first ten-frame with 8 dots — how many empty boxes fill it to 10?',
                    'If 2 dots hop over from the 6, how many dots are left in the second frame?',
                    'Combine your full 10 with the leftover ones to get the total.',
                  ],
                },
              ],
            },
            {
              id: 'g1m1_i2',
              number: 2,
              layout: 'horizontal_equation',
              promptText: '14 = [ ] + 6',
              tokens: ['14', '=', '?', '+', '6'],
              fields: [{ id: 'g1m1_f2', kind: 'number_box', promptSummary: '14 = [ ] + 6', maxLength: 3 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f2',
                  acceptedAnswers: ['8'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'relational_equals_left',
                  socraticHintSeeds: [
                    'The equals sign is on the left — both sides must match 14!',
                    'Start at 6 and count up to 10 first, then hop 4 more to reach 14.',
                    'Add your two hops (to 10 and past 10) to find the missing part.',
                  ],
                },
              ],
            },
            {
              id: 'g1m1_i3',
              number: 3,
              layout: 'horizontal_equation',
              promptText: '7 + 5 =',
              tokens: ['7', '+', '5', '='],
              topOperand: 7,
              bottomOperand: 5,
              operator: '+',
              fields: [{ id: 'g1m1_f3', kind: 'number_box', promptSummary: '7 + 5 =', maxLength: 3 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f3',
                  acceptedAnswers: ['12'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'make_ten_bridge_error',
                  socraticHintSeeds: [
                    'Start at 7 — how many more make a full 10?',
                    'Split 5 into 3 (to fill 10) and 2 extra ones.',
                    'Now combine 10 and your 2 extra ones.',
                  ],
                },
              ],
            },
            {
              id: 'g1m1_i4',
              number: 4,
              layout: 'horizontal_equation',
              promptText: '15 = 9 + [ ]',
              tokens: ['15', '=', '9', '+', '?'],
              fields: [{ id: 'g1m1_f4', kind: 'number_box', promptSummary: '15 = 9 + [ ]', maxLength: 3 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f4',
                  acceptedAnswers: ['6'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'unknown_addend_teen',
                  socraticHintSeeds: [
                    'How many hops take 9 up to 10?',
                    'From 10, how many more hops land on 15?',
                    'Put your 1 hop and 5 hops together for the missing addend.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Balance Scale Equivalence & Integer Bars',
          visualModel: {
            kind: 'balance_scale_equation',
            balanceLeft: '9 + 4',
            balanceRight: '10 + [ ]',
            caption: 'Keep the balance beam level! Both trays must hold the exact same weight.',
          },
          items: [
            {
              id: 'g1m1_i5',
              number: 5,
              layout: 'horizontal_equation',
              promptText: '9 + 4 = 10 + [ ]',
              tokens: ['9', '+', '4', '=', '10', '+', '?'],
              fields: [{ id: 'g1m1_f5', kind: 'number_box', promptSummary: 'Balance scale: 9 + 4 = 10 + [ ]', maxLength: 2 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f5',
                  acceptedAnswers: ['3'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'equals_as_answer_trap',
                  socraticHintSeeds: [
                    'Compare 9 on the left tray with 10 on the right tray — 10 is 1 bigger than 9!',
                    'If 9 borrowed 1 from 4 to turn into 10, how much of 4 stays behind?',
                    'Check both trays: does 9 + 4 weigh the same as 10 plus your number?',
                  ],
                },
              ],
            },
            {
              id: 'g1m1_i6',
              number: 6,
              layout: 'horizontal_equation',
              promptText: '8 + 7 = 10 + [ ]',
              tokens: ['8', '+', '7', '=', '10', '+', '?'],
              fields: [{ id: 'g1m1_f6', kind: 'number_box', promptSummary: 'Balance scale: 8 + 7 = 10 + [ ]', maxLength: 2 }],
              answerKeys: [
                {
                  fieldId: 'g1m1_f6',
                  acceptedAnswers: ['5'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'equals_as_answer_trap',
                  socraticHintSeeds: [
                    'How much did 8 borrow from 7 to become 10 on the right tray?',
                    'Take 2 away from 7 — what part is left to sit beside 10?',
                    'Check whether both sides of the balance beam match!',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part C — ★ Honors Stretch (3-Addend Dino Train)',
          visualModel: {
            kind: 'integer_bars',
            firstCount: 7,
            secondCount: 3,
            caption: 'Honors Hint: Spot the hidden Make-10 partner pair inside a 3-number train!',
          },
          items: [
            {
              id: 'g1m1_i7',
              number: 7,
              layout: 'word_problem_choices',
              promptText:
                '★ Honors Stretch: Three dino train cars carry 7, 6, and 3 fossil crates. Pair two numbers that make 10 first. How many fossil crates ride on the train in all?',
              tokens: ['7', '6', '3'],
              choices: [
                { value: 'a', label: 'A) Pair 7 + 3 = 10 first' },
                { value: 'b', label: 'B) Pair 7 + 6 = 10 first' },
                { value: 'c', label: 'C) Pair 6 + 3 = 10 first' },
              ],
              equationStem: 'Total fossil crates =',
              unitSuffix: 'crates',
              fields: [
                {
                  id: 'g1m1_f7c',
                  kind: 'choice_bubble',
                  promptSummary: 'Best Make-10 pair inside 7 + 6 + 3',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g1m1_f7a',
                  kind: 'number_box',
                  promptSummary: 'Total crates in 7 + 6 + 3',
                  maxLength: 3,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g1m1_f7c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'associative_make_ten_pair',
                  socraticHintSeeds: [
                    'Look at the Integer Bars above: which two of 7, 6, and 3 fill an exact 10-bar?',
                    'Test 7 + 3 vs 6 + 3 — which pair lands right on 10?',
                    'Pick the bubble showing the exact Make-10 pair.',
                  ],
                },
                {
                  fieldId: 'g1m1_f7a',
                  acceptedAnswers: ['16'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'three_addend_sum',
                  socraticHintSeeds: [
                    'Once 7 and 3 combine to make 10, which third car is left to add?',
                    'Add 10 plus the remaining car count of 6.',
                    'Double-check: 10 + 6 gives one ten and six ones.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 2. G1-E1: Phoneme-Grapheme Elkonin Sound Boxes & Decodable Dispatch
  {
    id: 'oer-g1-e1',
    code: 'G1-E1',
    gradeBand: '1',
    subject: 'reading_ela',
    skillTag: 'elkonin_digraphs_decodable',
    title: 'Elkonin Sound Boxes & Decodable Dispatch',
    subtitle: 'Grade 1 Honors Structured Literacy · UFLI L54–62 & CKLA G1',
    standardsCodes: ['RF.1.2', 'RF.1.3', 'RL.1.1'],
    oerAttribution: 'Aligned to UFLI Foundations Lessons 54–62 & Core Knowledge CKLA G1 (CC BY-NC-SA 4.0)',
    oerLicense: 'CC BY-NC-SA 4.0',
    blueprint: {
      title: 'Elkonin Sound Boxes & Decodable Dispatch',
      subtitle: 'G1-E1 · Structured Literacy (UFLI L54–62 / RF.1.3 — Zero Picture-Guessing)',
      subject: 'reading_ela',
      gradeBand: '1',
      skillTag: 'elkonin_digraphs_decodable',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Uses Science of Reading orthographic mapping with Elkonin sound boxes, Heart Word irregular-grapheme markers, decodable text comprehension, and inflectional suffix synthesis.',
      instructions:
        'Tap one sound per Elkonin box (digraphs like sh, ch, ck share ONE box). Read every letter in the dispatch — never guess!',
      wordBank: ['sh', 'ch', 'ck', 'ai', 'ee', 'said', 'jumping'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Decodable Only', 'Elkonin Boxes', 'Honors ★'],
      oerAttribution: 'Aligned to UFLI Foundations Lessons 54–62 & Core Knowledge CKLA G1 (CC BY-NC-SA 4.0)',
      sections: [
        {
          heading: 'Part A — Orthographic Sound Mapping (Elkonin Boxes & Heart Words)',
          visualModel: {
            kind: 'elkonin_sound_boxes',
            caption: 'One sound per box! A heart marks the tricky grapheme in a Heart Word.',
            elkoninWords: [
              { label: 'ship (3 sounds)', boxCount: 3, filledSounds: ['sh', 'i', 'p'] },
              { label: 'chick (3 sounds)', boxCount: 3, filledSounds: ['ch', 'i', ''] },
              { label: 'said (Heart Word)', boxCount: 3, filledSounds: ['s', 'ai', 'd'], heartIndices: [1] },
              { label: 'trail (4 sounds)', boxCount: 4, filledSounds: ['t', 'r', '', 'l'] },
            ],
          },
          items: [
            {
              id: 'g1e1_i1',
              number: 1,
              layout: 'phonics_fill_chunk',
              promptText: 'In "chick" (/ch/ - /i/ - /k/), type the 2-letter ending grapheme for the final /k/ box:',
              tokens: ['ch', 'i', 'ck'],
              fields: [{ id: 'g1e1_f1', kind: 'text_line', promptSummary: 'Final /k/ grapheme after short vowel in chick', maxLength: 6 }],
              answerKeys: [
                {
                  fieldId: 'g1e1_f1',
                  acceptedAnswers: ['ck'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'ck_after_short_vowel',
                  socraticHintSeeds: [
                    'Listen to the vowel before /k/ in "chick": is /i/ a short vowel?',
                    'After one short vowel at the end of a 1-syllable word, which two letters spell /k/?',
                    'Check the Word Bank for the 2-letter /k/ team.',
                  ],
                },
              ],
            },
            {
              id: 'g1e1_i2',
              number: 2,
              layout: 'phonics_fill_chunk',
              promptText: 'In "trail" (/t/ - /r/ - /long-a/ - /l/), type the vowel team that fills box 3:',
              tokens: ['t', 'r', 'ai', 'l'],
              fields: [{ id: 'g1e1_f2', kind: 'text_line', promptSummary: 'Middle long-a vowel team in trail', maxLength: 6 }],
              answerKeys: [
                {
                  fieldId: 'g1e1_f2',
                  acceptedAnswers: ['ai'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'vowel_team_ai_ay',
                  socraticHintSeeds: [
                    'Tap the four sounds in trail: /t/ - /r/ - /long-a/ - /l/.',
                    'Is the /long-a/ sound in the middle of the syllable or at the very end?',
                    'Check the Word Bank: which vowel team spells /long-a/ in the middle of a word?',
                  ],
                },
              ],
            },
            {
              id: 'g1e1_i3',
              number: 3,
              layout: 'inline_sentence_blank',
              promptText: 'Heart Word check: In "said", the heart sits over the letters ___ because they spell short /e/.',
              tokens: ['said'],
              fields: [{ id: 'g1e1_f3', kind: 'text_line', promptSummary: 'Heart-marked irregular grapheme in said', maxLength: 6 }],
              answerKeys: [
                {
                  fieldId: 'g1e1_f3',
                  acceptedAnswers: ['ai'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'heart_word_mapping',
                  socraticHintSeeds: [
                    'Look above the middle Elkonin box for "said" — which box has the heart?',
                    'The /s/ and /d/ play fair; which two vowel letters in the middle make the surprise /e/ sound?',
                    'Type just the two letters sitting inside box 2.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Decodable Field Dispatch & ★ Honors Suffix Builder',
          visualModel: {
            kind: 'word_bank_box',
            words: ['sh', 'ch', 'ck', 'ai', 'ee', 'stream', 'jumping'],
          },
          items: [
            {
              id: 'g1e1_i4',
              number: 4,
              layout: 'word_problem_choices',
              promptText:
                'Decodable Dispatch: "Sam and Chet trekked up the steep trail by a brisk stream. Chet spotted a green frog jumping on a flat rock." Where did Chet spot the green frog?',
              tokens: ['steep', 'trail', 'stream', 'rock'],
              choices: [
                { value: 'a', label: 'A) On a flat rock' },
                { value: 'b', label: 'B) In a deep ship' },
                { value: 'c', label: 'C) Under a beech tree' },
              ],
              equationStem: 'Type the word for the water in the dispatch:',
              fields: [
                {
                  id: 'g1e1_f4c',
                  kind: 'choice_bubble',
                  promptSummary: 'Decodable detail: where Chet spotted the frog',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g1e1_f4w',
                  kind: 'text_line',
                  promptSummary: 'Decodable word with str- blend + ea team for flowing water',
                  maxLength: 12,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g1e1_f4c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'decodable_detail_check',
                  socraticHintSeeds: [
                    'Track the second sentence with your finger word by word.',
                    'Decode the last three words after "jumping on..."',
                    'Match the exact phrase you decoded to bubble A, B, or C.',
                  ],
                },
                {
                  fieldId: 'g1e1_f4w',
                  acceptedAnswers: ['stream'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'initial_3_blend_str',
                  socraticHintSeeds: [
                    'Re-read the end of sentence 1: "...by a brisk ___."',
                    'Blend the 3-letter start /s/-/t/-/r/ with the vowel team /ea/ and /m/.',
                    'Check the Word Bank to verify every letter.',
                  ],
                },
              ],
            },
            {
              id: 'g1e1_i5',
              number: 5,
              layout: 'inline_sentence_blank',
              promptText: '★ Honors Stretch — Suffix Builder: Combine base word "jump" + suffix "-ing" to spell the action word: ___ .',
              tokens: ['jump', 'ing'],
              fields: [{ id: 'g1e1_f5', kind: 'text_line', promptSummary: 'Morphology sum: jump + ing', maxLength: 14 }],
              answerKeys: [
                {
                  fieldId: 'g1e1_f5',
                  acceptedAnswers: ['jumping'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'suffix_ing_attachment',
                  socraticHintSeeds: [
                    'Say the base word "jump" — does it end in two consonants (m and p)?',
                    'When a base ends in two consonants, just attach the suffix without changing the base!',
                    'Blend both chunks together smoothly and check your spelling.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 3. G1-S1: Light Barriers & Sound Vibrations Lab
  {
    id: 'oer-g1-s1',
    code: 'G1-S1',
    gradeBand: '1',
    subject: 'science',
    skillTag: 'light_barriers_sound_vibrations',
    title: 'Light Barriers & Sound Vibrations Lab',
    subtitle: 'Grade 1 Honors Science · OpenSciEd Units 1.1 & 1.2 (1-PS4-1..3)',
    standardsCodes: ['1-PS4-1', '1-PS4-2', '1-PS4-3'],
    oerAttribution: 'Adapted from OpenSciEd Elementary Grade 1 Units 1.1 & 1.2 (CC BY 4.0)',
    oerLicense: 'CC BY 4.0',
    blueprint: {
      title: 'Light Barriers & Sound Vibrations Lab',
      subtitle: 'G1-S1 · Phenomenon Science & CER (OpenSciEd G1 / 1-PS4-1..3)',
      subject: 'science',
      gradeBand: '1',
      skillTag: 'light_barriers_sound_vibrations',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Connects NGSS light-barrier investigation (transparent/translucent/opaque), vibration-to-sound CER reasoning, and a mirror-reflection corner signaling challenge.',
      instructions:
        'Inspect the light-beam ray diagram and use the Science Word Bank to classify barriers, explain vibrations, and solve the mirror signal puzzle.',
      wordBank: ['transparent', 'translucent', 'opaque', 'vibrate', 'mirror'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Diagram Labels', 'Honors ★'],
      oerAttribution: 'Adapted from OpenSciEd Elementary Grade 1 Units 1.1 & 1.2 (CC BY 4.0)',
      sections: [
        {
          heading: 'Part A — Light Ray Diagram & Barrier Classification',
          visualModel: {
            kind: 'sanitized_svg',
            caption: 'Flashlight -> Clear Glass (beam passes) -> Thick Wood Block (dark shadow behind)',
            svgMarkup: LIGHT_BARRIER_SVG,
          },
          items: [
            {
              id: 'g1s1_i1',
              number: 1,
              layout: 'inline_sentence_blank',
              promptText: 'Clear window glass lets almost all light pass straight through, so it is ___ .',
              tokens: ['transparent'],
              fields: [{ id: 'g1s1_f1', kind: 'text_line', promptSummary: 'Material letting almost all light pass', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g1s1_f1',
                  acceptedAnswers: ['transparent'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'transparent_vs_translucent',
                  socraticHintSeeds: [
                    'Look at the blue glass pane in the ray diagram — did the amber beam pass cleanly through?',
                    'Check the Science Word Bank for the word starting with "trans-" that means completely clear.',
                    'Compare "transparent" (clear) vs "translucent" (frosted/blurry).',
                  ],
                },
              ],
            },
            {
              id: 'g1s1_i2',
              number: 2,
              layout: 'inline_sentence_blank',
              promptText: 'Frosted wax paper lets only some blurry light glow through, so it is ___ .',
              tokens: ['translucent'],
              fields: [{ id: 'g1s1_f2', kind: 'text_line', promptSummary: 'Material letting some scattered light pass', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g1s1_f2',
                  acceptedAnswers: ['translucent'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'transparent_vs_translucent',
                  socraticHintSeeds: [
                    'Does wax paper block all light like wood, or let a soft glow pass through?',
                    'Which Word Bank term means "some light passes, but you cannot see clearly through it"?',
                    'Check the spelling carefully from the Word Bank.',
                  ],
                },
              ],
            },
            {
              id: 'g1s1_i3',
              number: 3,
              layout: 'inline_sentence_blank',
              promptText: 'A thick wooden door blocks all light and makes a dark shadow, so it is ___ .',
              tokens: ['opaque'],
              fields: [{ id: 'g1s1_f3', kind: 'text_line', promptSummary: 'Material blocking all light', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g1s1_f3',
                  acceptedAnswers: ['opaque'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'opaque_definition',
                  socraticHintSeeds: [
                    'Look at the dark block on the right of the ray diagram — no beam escapes behind it!',
                    'Find the 6-letter Word Bank term meaning zero light gets through.',
                    'Type the exact science word for a total light blocker.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Tuning-Fork Sound CER & ★ Honors Mirror Signal',
          visualModel: {
            kind: 'word_bank_box',
            words: ['transparent', 'translucent', 'opaque', 'vibrate', 'mirror'],
          },
          items: [
            {
              id: 'g1s1_i4',
              number: 4,
              layout: 'word_problem_choices',
              promptText:
                'Sound CER Lab: You strike a tuning fork and dip its prongs into a cup of still water. Tiny water drops splash out while you hear a hum! What evidence proves the sound came from back-and-forth motion?',
              tokens: ['vibrate', 'water', 'hum'],
              choices: [
                { value: 'a', label: 'A) Prongs vibrate & splash water' },
                { value: 'b', label: 'B) Water turns blue in light' },
                { value: 'c', label: 'C) Cup weighs less after hum' },
              ],
              equationStem: 'Verb meaning rapid back-and-forth motion:',
              fields: [
                {
                  id: 'g1s1_f4c',
                  kind: 'choice_bubble',
                  promptSummary: 'CER evidence that tuning fork motion causes sound',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g1s1_f4w',
                  kind: 'text_line',
                  promptSummary: 'Science verb for rapid back-and-forth motion',
                  maxLength: 14,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g1s1_f4c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'cer_evidence_selection',
                  socraticHintSeeds: [
                    'Re-read what you directly observed when the humming fork touched the water.',
                    'Which choice describes the actual splash motion you saw?',
                    'Pick the bubble connecting the prongs moving with the splashing water.',
                  ],
                },
                {
                  fieldId: 'g1s1_f4w',
                  acceptedAnswers: ['vibrate', 'vibrates', 'vibrating'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'sound_vibration_vocab',
                  socraticHintSeeds: [
                    'Check the Word Bank for a V-word describing fast shaking back and forth.',
                    'Sound always begins when matter starts to v_____.',
                    'Match the spelling from the Science Word Bank.',
                  ],
                },
              ],
            },
            {
              id: 'g1s1_i5',
              number: 5,
              layout: 'inline_sentence_blank',
              promptText:
                '★ Honors Stretch: Light travels in straight lines. To bounce a flashlight beam around an L-shaped hallway corner to your teammate, place an angled ___ at the corner.',
              tokens: ['mirror', 'reflect'],
              fields: [{ id: 'g1s1_f5', kind: 'text_line', promptSummary: 'Tool to redirect a light beam around a corner', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g1s1_f5',
                  acceptedAnswers: ['mirror'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'light_reflection_mirror',
                  socraticHintSeeds: [
                    'Can light curve on its own, or does it need a shiny surface to bounce off?',
                    'Check the Word Bank for a flat shiny reflector you can tilt at a 45-degree corner.',
                    'Type the name of that reflective tool.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 4. G1-H1: Ancient River Valleys & Courier Route Debugger
  {
    id: 'oer-g1-h1',
    code: 'G1-H1',
    gradeBand: '1',
    subject: 'history_geo',
    skillTag: 'river_valleys_compass_debug',
    title: 'Ancient River Valleys & Courier Route Debugger',
    subtitle: 'Grade 1 Honors History & CS · CKHG Mesopotamia/Egypt + CS Unplugged',
    standardsCodes: ['CKHG.G1.U2', 'CSTA.1A-AP-14'],
    oerAttribution: 'Adapted from Core Knowledge CKHG Grade 1 Units 1–2 & CS Unplugged (CC BY-NC-SA 4.0)',
    oerLicense: 'CC BY-NC-SA 4.0',
    blueprint: {
      title: 'Ancient River Valleys & Courier Route Debugger',
      subtitle: 'G1-H1 · CKHG Mesopotamia & Egypt + Unplugged Route Debugging',
      subject: 'history_geo',
      gradeBand: '1',
      skillTag: 'river_valleys_compass_debug',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Pairs spatial N/E/S/W compass navigation on a Fertile Crescent grid with river-flood cause-and-effect reasoning and a 5-step CS Unplugged sequence bug audit.',
      instructions:
        'Use the Compass Rose (N/E/S/W) on the River Valley Grid to guide the clay-tablet courier, then debug the 5-step route!',
      wordBank: ['North', 'East', 'South', 'West', 'silt', 'Nile'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Diagram Labels', 'Honors ★'],
      oerAttribution: 'Adapted from Core Knowledge CKHG Grade 1 Units 1–2 & CS Unplugged (CC BY-NC-SA 4.0)',
      sections: [
        {
          heading: 'Part A — Fertile Crescent & Nile Coordinate Grid',
          visualModel: {
            kind: 'map_grid_compass',
            gridCols: 5,
            gridRows: 4,
            gridTitle: 'Ancient River Valley Courier Grid (N = Up, E = Right)',
            gridScaleLabel: '1 square = 1 day walk',
            gridMarkers: [
              { col: 0, row: 3, label: 'Start: Nile', kind: 'start' },
              { col: 2, row: 3, label: 'Canal', kind: 'river' },
              { col: 3, row: 1, label: 'Ur', kind: 'goal' },
              { col: 4, row: 0, label: 'Tigris', kind: 'river' },
            ],
          },
          items: [
            {
              id: 'g1h1_i1',
              number: 1,
              layout: 'inline_sentence_blank',
              promptText: 'To walk from Start (Nile) right to the Canal on the same row, travel ___ .',
              tokens: ['East'],
              fields: [{ id: 'g1h1_f1', kind: 'text_line', promptSummary: 'Cardinal direction moving right on map', maxLength: 10 }],
              answerKeys: [
                {
                  fieldId: 'g1h1_f1',
                  acceptedAnswers: ['east', 'e'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'compass_east_west_swap',
                  socraticHintSeeds: [
                    'Find the Compass Rose on the right side of the grid.',
                    'Which letter points to the right when North points straight up?',
                    'Use the Word Bank to spell that direction cleanly.',
                  ],
                },
              ],
            },
            {
              id: 'g1h1_i2',
              number: 2,
              layout: 'inline_sentence_blank',
              promptText: 'From the Canal up toward the Tigris river near the top of the grid, walk ___ .',
              tokens: ['North'],
              fields: [{ id: 'g1h1_f2', kind: 'text_line', promptSummary: 'Cardinal direction moving up on map', maxLength: 10 }],
              answerKeys: [
                {
                  fieldId: 'g1h1_f2',
                  acceptedAnswers: ['north', 'n'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'compass_north_south_swap',
                  socraticHintSeeds: [
                    'Look at the crimson arrow tip on the Compass Rose.',
                    'Which direction points straight toward the top edge of the map?',
                    'Check the Word Bank for the spelling.',
                  ],
                },
              ],
            },
            {
              id: 'g1h1_i3',
              number: 3,
              layout: 'inline_sentence_blank',
              promptText: 'Each year the ___ River flooded Egypt and left rich dark soil called silt for farming.',
              tokens: ['Nile'],
              fields: [{ id: 'g1h1_f3', kind: 'text_line', promptSummary: 'River that flooded Egypt leaving rich silt', maxLength: 12 }],
              answerKeys: [
                {
                  fieldId: 'g1h1_f3',
                  acceptedAnswers: ['nile'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'egypt_river_recall',
                  socraticHintSeeds: [
                    'Look at the Start marker in the lower-left of the grid.',
                    'Which 4-letter river flows through Ancient Egypt?',
                    'Check the Word Bank for the river name.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Flood Cause/Effect & ★ Honors 5-Step Route Debugger',
          visualModel: {
            kind: 'word_bank_box',
            words: ['North', 'East', 'South', 'West', 'silt', 'Nile'],
          },
          items: [
            {
              id: 'g1h1_i4',
              number: 4,
              layout: 'inline_sentence_blank',
              promptText: 'Cause & Effect: River floods washed rich dark mud called ___ onto fields so wheat grew tall.',
              tokens: ['silt'],
              fields: [{ id: 'g1h1_f4', kind: 'text_line', promptSummary: 'Rich river soil left after floods', maxLength: 12 }],
              answerKeys: [
                {
                  fieldId: 'g1h1_f4',
                  acceptedAnswers: ['silt'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'river_silt_vocab',
                  socraticHintSeeds: [
                    'Find the 4-letter word in the Word Bank for fertile river mud.',
                    'Sound it out: /s/ - /i/ - /l/ - /t/.',
                    'Type that word on the blank line.',
                  ],
                },
              ],
            },
            {
              id: 'g1h1_i5',
              number: 5,
              layout: 'word_problem_choices',
              promptText:
                '★ Honors Stretch — Courier Bug Finder: From Start (col 0, row 3) to reach Ur (col 3, row 1), the courier needs 3 steps East and 2 steps North. A scribe wrote: Step 1: E, Step 2: E, Step 3: S, Step 4: N, Step 5: N. Which step number has the BUG?',
              tokens: ['E', 'E', 'S', 'N', 'N'],
              choices: [
                { value: 'a', label: 'A) Step 2 (East)' },
                { value: 'b', label: 'B) Step 3 (South)' },
                { value: 'c', label: 'C) Step 5 (North)' },
              ],
              equationStem: 'Buggy step number (1-5):',
              fields: [
                {
                  id: 'g1h1_f5c',
                  kind: 'choice_bubble',
                  promptSummary: 'Identify buggy arrow step in 5-step route',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g1h1_f5n',
                  kind: 'number_box',
                  promptSummary: 'Step number containing the route bug',
                  maxLength: 2,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g1h1_f5c',
                  acceptedAnswers: ['b'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'sequence_trace_bug',
                  socraticHintSeeds: [
                    'Count how many East (E) and North (N) steps the goal needs: 3 E and 2 N.',
                    'Scan the 5 steps one by one: which letter does NOT belong in an East-and-North route?',
                    'Pick the bubble showing the wrong-way South step.',
                  ],
                },
                {
                  fieldId: 'g1h1_f5n',
                  acceptedAnswers: ['3'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'sequence_trace_index',
                  socraticHintSeeds: [
                    'Count from Step 1 along the list: E (1), E (2), S (?), N (4), N (5).',
                    'Which position number holds the "S" bug?',
                    'Write just that single step number.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 5. G2-M1: Three-Digit Non-Standard Bundling, Regrouping & Comparison Tape Diagrams
  {
    id: 'oer-g2-m1',
    code: 'G2-M1',
    gradeBand: '2',
    subject: 'math',
    skillTag: 'three_digit_bundling_regroup_tape',
    title: '3-Digit Bundling, Regrouping & Tape Diagrams',
    subtitle: 'Grade 2 Honors Math · IM G2 Units 4–7 & EngageNY G2 (2.NBT.A.1, 2.OA.A.1)',
    standardsCodes: ['2.NBT.A.1', '2.NBT.B.7', '2.OA.A.1'],
    oerAttribution: 'Adapted from Illustrative Mathematics G2 Units 4–7 & EngageNY G2 Modules 3–4 (CC BY 4.0)',
    oerLicense: 'CC BY 4.0',
    blueprint: {
      title: '3-Digit Bundling, Regrouping & Tape Diagrams',
      subtitle: 'G2-M1 · Grade 2 Honors Math (IM G2 / 2.NBT.A.1, 2.NBT.B.7)',
      subject: 'math',
      gradeBand: '2',
      skillTag: 'three_digit_bundling_regroup_tape',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Develops flexible non-standard place-value bundling (trading 10 tens for 1 hundred), vertical regrouping with explicit carry boxes, 2-step Singapore comparison tape diagrams, and a missing-digit puzzle.',
      instructions:
        'Trade 10 ones for 1 ten and 10 tens for 1 hundred. Write carried tens in the amber box, and use the tape diagram to solve the 2-step story!',
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Simple Diagrams', 'Mixed = Sign', 'Honors ★'],
      oerAttribution: 'Adapted from Illustrative Mathematics G2 Units 4–7 & EngageNY G2 Modules 3–4 (CC BY 4.0)',
      sections: [
        {
          heading: 'Part A — Non-Standard Place-Value Bundling (2.NBT.A.1)',
          visualModel: {
            kind: 'base_ten_regroup',
            tensA: 4,
            onesA: 7,
            tensB: 2,
            onesB: 6,
            caption: 'Place-Value Trade Rule: 10 ones = 1 ten, and 10 tens = 1 hundred!',
          },
          items: [
            {
              id: 'g2m1_i1',
              number: 1,
              layout: 'horizontal_equation',
              promptText: '2H + 14T + 6O =',
              tokens: ['200', '140', '6'],
              fields: [{ id: 'g2m1_f1', kind: 'number_box', promptSummary: '2 hundreds + 14 tens + 6 ones =', maxLength: 4 }],
              answerKeys: [
                {
                  fieldId: 'g2m1_f1',
                  acceptedAnswers: ['346'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'nonstandard_bundling_tens',
                  socraticHintSeeds: [
                    'Look closely at 14 tens: can you trade 10 of those tens for 1 extra hundred?',
                    '2 hundreds + 1 new hundred = 3 hundreds; how many tens stay in the tens place?',
                    'Combine 3 hundreds, 4 tens, and 6 ones into one 3-digit number.',
                  ],
                },
              ],
            },
            {
              id: 'g2m1_i2',
              number: 2,
              layout: 'horizontal_equation',
              promptText: '3H + 12T + 5O =',
              tokens: ['300', '120', '5'],
              fields: [{ id: 'g2m1_f2', kind: 'number_box', promptSummary: '3 hundreds + 12 tens + 5 ones =', maxLength: 4 }],
              answerKeys: [
                {
                  fieldId: 'g2m1_f2',
                  acceptedAnswers: ['425'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'nonstandard_bundling_tens',
                  socraticHintSeeds: [
                    'Bundle 10 out of the 12 tens into 1 extra hundred.',
                    'How many hundreds do 3 + 1 make, and how many tens remain?',
                    'Put hundreds, remaining tens, and 5 ones together!',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Vertical Regrouping With Carry Boxes',
          items: [
            {
              id: 'g2m1_i3',
              number: 3,
              layout: 'vertical_regroup_arithmetic',
              promptText: '47 + 26',
              tokens: ['47', '+', '26'],
              topOperand: 47,
              bottomOperand: 26,
              operator: '+',
              needsCarryBox: true,
              fields: [
                { id: 'g2m1_f3c', kind: 'carry_box', promptSummary: 'Carry for 47 + 26', maxLength: 1 },
                { id: 'g2m1_f3a', kind: 'number_box', promptSummary: '47 + 26', maxLength: 3 },
              ],
              answerKeys: [
                {
                  fieldId: 'g2m1_f3c',
                  acceptedAnswers: ['1'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'missed_regroup_carry',
                  socraticHintSeeds: [
                    'Add the ones column first: 7 + 6. Does it reach 10 or more?',
                    'Trade 10 ones for 1 ten in the amber carry box!',
                    'How many new tens get carried over?',
                  ],
                },
                {
                  fieldId: 'g2m1_f3a',
                  acceptedAnswers: ['73'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'two_digit_regroup_sum',
                  socraticHintSeeds: [
                    'After writing 3 in the ones place and carrying 1 ten, add the tens: 1 + 4 + 2.',
                    'Check: 40 + 20 is 60, plus 13 from the ones.',
                    'Combine your tens digit and ones digit.',
                  ],
                },
              ],
            },
            {
              id: 'g2m1_i4',
              number: 4,
              layout: 'vertical_regroup_arithmetic',
              promptText: '158 + 127',
              tokens: ['158', '+', '127'],
              topOperand: 158,
              bottomOperand: 127,
              operator: '+',
              needsCarryBox: true,
              fields: [
                { id: 'g2m1_f4c', kind: 'carry_box', promptSummary: 'Carry for 158 + 127', maxLength: 1 },
                { id: 'g2m1_f4a', kind: 'number_box', promptSummary: '158 + 127', maxLength: 4 },
              ],
              answerKeys: [
                {
                  fieldId: 'g2m1_f4c',
                  acceptedAnswers: ['1'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'missed_regroup_carry',
                  socraticHintSeeds: [
                    'Check the ones column: 8 + 7 reaches 15!',
                    'Trade 10 ones into 1 carried ten in the amber box.',
                    'Enter the carried ten digit.',
                  ],
                },
                {
                  fieldId: 'g2m1_f4a',
                  acceptedAnswers: ['285'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'three_digit_regroup_sum',
                  socraticHintSeeds: [
                    'Ones: 8 + 7 = 15 (write 5, carry 1 ten).',
                    'Tens: 1 carried + 5 + 2 = 8 tens. Hundreds: 1 + 1 = 2.',
                    'Read your hundreds, tens, and ones together.',
                  ],
                },
              ],
            },
            {
              id: 'g2m1_i5',
              number: 5,
              layout: 'vertical_regroup_arithmetic',
              promptText: '239 + 145',
              tokens: ['239', '+', '145'],
              topOperand: 239,
              bottomOperand: 145,
              operator: '+',
              needsCarryBox: true,
              fields: [
                { id: 'g2m1_f5c', kind: 'carry_box', promptSummary: 'Carry for 239 + 145', maxLength: 1 },
                { id: 'g2m1_f5a', kind: 'number_box', promptSummary: '239 + 145', maxLength: 4 },
              ],
              answerKeys: [
                {
                  fieldId: 'g2m1_f5c',
                  acceptedAnswers: ['1'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'missed_regroup_carry',
                  socraticHintSeeds: [
                    'Look at 9 + 5 in the ones column — is it 10 or bigger?',
                    'Write 1 in the amber carry box for the new ten.',
                    'Only 1 ten moves into the tens column.',
                  ],
                },
                {
                  fieldId: 'g2m1_f5a',
                  acceptedAnswers: ['384'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'three_digit_regroup_sum',
                  socraticHintSeeds: [
                    'Ones: 9 + 5 gives 4 ones and 1 carried ten.',
                    'Tens: 1 + 3 + 4 = 8 tens. Hundreds: 2 + 1 = 3.',
                    'Combine all three place values cleanly.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part C — Comparison Tape Diagram & ★ Honors Missing-Digit Puzzle',
          visualModel: {
            kind: 'comparison_tape_diagram',
            caption: 'Singapore Bar Model: Compare Robot A and Robot B, then find the combined total.',
            tapeTopLabel: 'Robot A (64 bolts)',
            tapeTopValue: '64',
            tapeBottomLabel: 'Robot B',
            tapeBottomValue: '?',
            tapeDiffLabel: '18 fewer',
          },
          items: [
            {
              id: 'g2m1_i6',
              number: 6,
              layout: 'word_problem_choices',
              promptText:
                '2-Step Tape Model: Robot A carries 64 bolts. Robot B carries 18 fewer bolts than Robot A. First find Robot B, then find how many bolts BOTH robots carry together!',
              tokens: ['64', '18'],
              choices: [
                { value: 'a', label: 'A) Robot B = 46 bolts' },
                { value: 'b', label: 'B) Robot B = 82 bolts' },
                { value: 'c', label: 'C) Robot B = 54 bolts' },
              ],
              equationStem: 'Combined bolts (A + B) =',
              unitSuffix: 'bolts',
              fields: [
                {
                  id: 'g2m1_f6c',
                  kind: 'choice_bubble',
                  promptSummary: 'Step 1: Robot B bolts (64 - 18)',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2m1_f6a',
                  kind: 'number_box',
                  promptSummary: 'Step 2: Combined bolts (64 + 46)',
                  maxLength: 4,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2m1_f6c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'compare_fewer_operation',
                  socraticHintSeeds: [
                    'Look at the shorter green bar for Robot B — "18 fewer" means subtract 18 from 64.',
                    'Subtract 10 from 64 (to get 54), then hop back 8 more.',
                    'Select the bubble matching Robot B.',
                  ],
                },
                {
                  fieldId: 'g2m1_f6a',
                  acceptedAnswers: ['110'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'two_step_total_sum',
                  socraticHintSeeds: [
                    'Now combine Robot A (64) and Robot B (46).',
                    'Notice the ones digits: 4 + 6 makes a crisp 10!',
                    'Add 60 + 40 + 10 for the combined total.',
                  ],
                },
              ],
            },
            {
              id: 'g2m1_i7',
              number: 7,
              layout: 'horizontal_equation',
              promptText: '★ Honors: 3[ ] + 28 = 65',
              tokens: ['3?', '+', '28', '=', '65'],
              fields: [{ id: 'g2m1_f7', kind: 'number_box', promptSummary: 'Missing ones digit in 3[ ] + 28 = 65', maxLength: 1 }],
              answerKeys: [
                {
                  fieldId: 'g2m1_f7',
                  acceptedAnswers: ['7'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'missing_digit_regroup_puzzle',
                  socraticHintSeeds: [
                    'Check the tens first: 30 + 20 is only 50, yet the answer is 65 — so the ones MUST carry 1 ten!',
                    'What single digit plus 8 makes 15 (ending in 5 with a carry of 1)?',
                    'Test your single digit in the ones place: does 30-something + 28 equal 65?',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 6. G2-E1: Six-Syllable-Type Splitter, Morphological Word Sums & Dual-Witness Check
  {
    id: 'oer-g2-e1',
    code: 'G2-E1',
    gradeBand: '2',
    subject: 'reading_ela',
    skillTag: 'six_syllable_morphology_evidence',
    title: 'Six-Syllable Splitter, Word Sums & Witness Check',
    subtitle: 'Grade 2 Honors ELA · UFLI L84–118 & Core Knowledge CKLA G2',
    standardsCodes: ['RF.2.3', 'L.2.4.B', 'RI.2.9'],
    oerAttribution: 'Aligned to UFLI Foundations Lessons 84–118 & Core Knowledge CKLA Grade 2 (CC BY-NC-SA 4.0)',
    oerLicense: 'CC BY-NC-SA 4.0',
    blueprint: {
      title: 'Six-Syllable Splitter, Word Sums & Witness Check',
      subtitle: 'G2-E1 · Structured Literacy Morphology & Evidence Audit (UFLI L84–118)',
      subject: 'reading_ela',
      gradeBand: '2',
      skillTag: 'six_syllable_morphology_evidence',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Builds multisyllabic decoding across the 6 syllable types, prefix/root/suffix morphological word sums (re+view+ing, un+lock+able), and dual-witness nonfiction contradiction auditing.',
      instructions:
        'Solve each morphological word sum, split syllables carefully by vowel spots, and compare both witness reports using text evidence!',
      wordBank: ['reviewing', 'unlockable', 'preheated', 'closed', 'open', 'C-le'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Decodable Only', 'Honors ★'],
      oerAttribution: 'Aligned to UFLI Foundations Lessons 84–118 & Core Knowledge CKLA Grade 2 (CC BY-NC-SA 4.0)',
      sections: [
        {
          heading: 'Part A — Morphological Word Sums (Prefix + Base + Suffix)',
          visualModel: {
            kind: 'syllable_word_sum',
            caption: 'Join prefix + base + suffix to construct precise academic words!',
            wordSums: [
              { parts: ['re', 'view', 'ing'], resultHint: 'looking over again' },
              { parts: ['un', 'lock', 'able'], resultHint: 'able to be unlocked' },
              { parts: ['pre', 'heat', 'ed'], resultHint: 'warmed before cooking' },
            ],
          },
          items: [
            {
              id: 'g2e1_i1',
              number: 1,
              layout: 'inline_sentence_blank',
              promptText: 'Word Sum 1: re + view + ing -> ___ (means looking over again).',
              tokens: ['re', 'view', 'ing'],
              fields: [{ id: 'g2e1_f1', kind: 'text_line', promptSummary: 'Word sum: re + view + ing', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g2e1_f1',
                  acceptedAnswers: ['reviewing'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'morpheme_join_spelling',
                  socraticHintSeeds: [
                    'Read each box in the top word-sum frame: prefix "re", base "view", suffix "ing".',
                    'Does "view" drop any letter before adding "-ing"? No — keep every letter!',
                    'Join all three morphemes without spaces.',
                  ],
                },
              ],
            },
            {
              id: 'g2e1_i2',
              number: 2,
              layout: 'inline_sentence_blank',
              promptText: 'Word Sum 2: un + lock + able -> ___ (means able to be opened).',
              tokens: ['un', 'lock', 'able'],
              fields: [{ id: 'g2e1_f2', kind: 'text_line', promptSummary: 'Word sum: un + lock + able', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g2e1_f2',
                  acceptedAnswers: ['unlockable'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'morpheme_join_spelling',
                  socraticHintSeeds: [
                    'Combine prefix "un-" (not/reverse) + base "lock" + suffix "-able".',
                    'Keep both letters of "ck" intact when attaching "-able".',
                    'Check your spelling against the Word Bank.',
                  ],
                },
              ],
            },
            {
              id: 'g2e1_i3',
              number: 3,
              layout: 'inline_sentence_blank',
              promptText: 'Syllable Split (VC/CV & C-le): Split "ta-ble" — the first syllable "ta" ends in a long vowel, so it is an ___ syllable.',
              tokens: ['ta', 'ble'],
              fields: [{ id: 'g2e1_f3', kind: 'text_line', promptSummary: 'Syllable type of "ta" in table', maxLength: 12 }],
              answerKeys: [
                {
                  fieldId: 'g2e1_f3',
                  acceptedAnswers: ['open'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'open_vs_closed_syllable',
                  socraticHintSeeds: [
                    'Look at the first syllable "ta" — is a consonant closing the door after the "a"?',
                    'When the vowel stands uncovered at the end of a syllable and says its long name, is it open or closed?',
                    'Pick the matching syllable type from the Word Bank.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Dual-Witness Evidence Audit & ★ Honors Prefix Reasoning',
          visualModel: {
            kind: 'word_bank_box',
            words: ['reviewing', 'unlockable', 'preheated', 'closed', 'open', 'before'],
          },
          items: [
            {
              id: 'g2e1_i4',
              number: 4,
              layout: 'word_problem_choices',
              promptText:
                'Dual-Witness Check: Witness 1 writes: "The brass lighthouse lantern blinked green every 4 seconds at dusk." Witness 2 writes: "At dusk the lantern blinked amber every 4 seconds." Which fact do BOTH witnesses agree on?',
              tokens: ['4 seconds', 'dusk', 'lantern'],
              choices: [
                { value: 'a', label: 'A) Blinked every 4s at dusk' },
                { value: 'b', label: 'B) The beam was bright green' },
                { value: 'c', label: 'C) The lantern stayed off' },
              ],
              equationStem: 'Interval agreed by both witnesses (sec):',
              unitSuffix: 'seconds',
              fields: [
                {
                  id: 'g2e1_f4c',
                  kind: 'choice_bubble',
                  promptSummary: 'Agreed fact across both witness reports',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2e1_f4n',
                  kind: 'number_box',
                  promptSummary: 'Seconds between lantern blinks in both reports',
                  maxLength: 2,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2e1_f4c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'dual_witness_comparison',
                  socraticHintSeeds: [
                    'Underline what changed between Witness 1 and Witness 2 (green vs amber).',
                    'Now notice what stayed identical in both sentences (time of day and blink timing).',
                    'Choose the bubble stating ONLY the shared evidence.',
                  ],
                },
                {
                  fieldId: 'g2e1_f4n',
                  acceptedAnswers: ['4'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'text_evidence_number',
                  socraticHintSeeds: [
                    'Look for the exact number of seconds printed in both witness statements.',
                    'Verify that both Witness 1 and Witness 2 give the same number.',
                    'Type just that digit.',
                  ],
                },
              ],
            },
            {
              id: 'g2e1_i5',
              number: 5,
              layout: 'inline_sentence_blank',
              promptText: '★ Honors Stretch: In "preheated", the prefix "pre-" means ___ (check the Word Bank).',
              tokens: ['pre', 'before'],
              fields: [{ id: 'g2e1_f5', kind: 'text_line', promptSummary: 'Meaning of prefix pre-', maxLength: 14 }],
              answerKeys: [
                {
                  fieldId: 'g2e1_f5',
                  acceptedAnswers: ['before'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'prefix_pre_meaning',
                  socraticHintSeeds: [
                    'Think of "preview" and "preheat" — when do you heat the oven relative to baking?',
                    'Check the Word Bank for the 6-letter time word meaning "ahead of time".',
                    'Type the meaning of prefix "pre-".',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 7. G2-S1: Material Properties Matrix & Fair-Test Erosion Model
  {
    id: 'oer-g2-s1',
    code: 'G2-S1',
    gradeBand: '2',
    subject: 'science',
    skillTag: 'material_matrix_fair_test_erosion',
    title: 'Material Properties Matrix & Fair-Test Erosion',
    subtitle: 'Grade 2 Honors Science · OpenSciEd Units 2.1 & 2.2 (2-PS1-1..2, 2-ESS2-1)',
    standardsCodes: ['2-PS1-1', '2-PS1-2', '2-PS1-4', '2-ESS2-1'],
    oerAttribution: 'Adapted from OpenSciEd Elementary Grade 2 Units 2.1 & 2.2 (CC BY 4.0)',
    oerLicense: 'CC BY 4.0',
    blueprint: {
      title: 'Material Properties Matrix & Fair-Test Erosion',
      subtitle: 'G2-S1 · Engineering Properties & Fair-Test Audit (OpenSciEd G2)',
      subject: 'science',
      gradeBand: '2',
      skillTag: 'material_matrix_fair_test_erosion',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Trains students to select engineering materials from quantitative test data, critique experimental variable control ("fair test"), and distinguish reversible vs irreversible thermal change.',
      instructions:
        'Use the Material Test Matrix data below to choose the strongest waterproof bridge material, audit the fair-test erosion tray, and classify thermal changes.',
      wordBank: ['waterproof', 'flexible', 'one', 'reversible', 'irreversible'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Diagram Labels', 'Honors ★'],
      oerAttribution: 'Adapted from OpenSciEd Elementary Grade 2 Units 2.1 & 2.2 (CC BY 4.0)',
      sections: [
        {
          heading: 'Part A — Material Properties Matrix (OpenSciEd 2.1)',
          visualModel: {
            kind: 'sanitized_svg',
            caption: 'Matrix Data — Sponge: absorbs 12 mL (weak) | Foil: waterproof, bends | Wood Plank: waterproof, holds 900g',
            svgMarkup: MATERIAL_MATRIX_SVG,
          },
          items: [
            {
              id: 'g2s1_i1',
              number: 1,
              layout: 'word_problem_choices',
              promptText:
                'Material Matrix: Sponge soaks up 12 mL of water and sags. Thin foil is waterproof but bends at 50g. Waxed wood plank is waterproof and supports 900g. Which material best fits a rainy footbridge?',
              tokens: ['sponge', 'foil', 'wood'],
              choices: [
                { value: 'a', label: 'A) Sponge (absorbent)' },
                { value: 'b', label: 'B) Thin foil (bends at 50g)' },
                { value: 'c', label: 'C) Waxed wood (900g)' },
              ],
              equationStem: 'Property meaning water cannot soak in:',
              fields: [
                {
                  id: 'g2s1_f1c',
                  kind: 'choice_bubble',
                  promptSummary: 'Best material from data table for rainy footbridge',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2s1_f1w',
                  kind: 'text_line',
                  promptSummary: 'Property word meaning resists soaking up water',
                  maxLength: 16,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2s1_f1c',
                  acceptedAnswers: ['c'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'engineering_data_selection',
                  socraticHintSeeds: [
                    'A rainy bridge needs TWO properties: strength to hold weight AND keeping water out.',
                    'Compare 50g vs 900g in the matrix data.',
                    'Pick the bubble that satisfies both strength and water resistance.',
                  ],
                },
                {
                  fieldId: 'g2s1_f1w',
                  acceptedAnswers: ['waterproof'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'material_property_vocab',
                  socraticHintSeeds: [
                    'Look at the Word Bank for a compound word starting with "water".',
                    'Raincoats and waxed wood share this property.',
                    'Type the exact compound word.',
                  ],
                },
              ],
            },
            {
              id: 'g2s1_i2',
              number: 2,
              layout: 'inline_sentence_blank',
              promptText: 'Rubber bands can bend and stretch without snapping because they are ___ .',
              tokens: ['flexible'],
              fields: [{ id: 'g2s1_f2', kind: 'text_line', promptSummary: 'Property of bending without breaking', maxLength: 14 }],
              answerKeys: [
                {
                  fieldId: 'g2s1_f2',
                  acceptedAnswers: ['flexible'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'flexibility_property',
                  socraticHintSeeds: [
                    'Which Word Bank term describes materials that bend easily without breaking?',
                    'Think of the root "flex" (to bend).',
                    'Copy the spelling cleanly from the Word Bank.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Fair-Test Erosion Audit & ★ Honors Heating Check',
          visualModel: {
            kind: 'word_bank_box',
            words: ['waterproof', 'flexible', 'one', 'reversible', 'irreversible'],
          },
          items: [
            {
              id: 'g2s1_i3',
              number: 3,
              layout: 'word_problem_choices',
              promptText:
                'Fair-Test Critique: Tray A has grass roots on a flat ramp with 1 cup of water. Tray B has bare sand on a STEEP ramp with 2 cups of water. Was this a fair test of whether grass slows erosion?',
              tokens: ['fair test', 'variable', 'erosion'],
              choices: [
                { value: 'a', label: 'A) Yes, both used water' },
                { value: 'b', label: 'B) No, 3 things changed' },
                { value: 'c', label: 'C) Yes, grass is green' },
              ],
              equationStem: 'In a fair test, change only ___ variable:',
              fields: [
                {
                  id: 'g2s1_f3c',
                  kind: 'choice_bubble',
                  promptSummary: 'Fair-test audit of Tray A vs Tray B',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2s1_f3w',
                  kind: 'text_line',
                  promptSummary: 'Number of variables changed in a fair test',
                  maxLength: 8,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2s1_f3c',
                  acceptedAnswers: ['b'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'control_variable_critique',
                  socraticHintSeeds: [
                    'List every difference between Tray A and Tray B: grass vs sand, flat vs steep, 1 cup vs 2 cups!',
                    'If slope and water amount ALSO changed, can we tell whether the grass caused the difference?',
                    'Select the bubble explaining why changing multiple variables breaks the fair test.',
                  ],
                },
                {
                  fieldId: 'g2s1_f3w',
                  acceptedAnswers: ['one', '1'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'single_variable_rule',
                  socraticHintSeeds: [
                    'To know for sure what caused a change, how many variables should differ between Tray A and Tray B?',
                    'Check the Word Bank for the number word.',
                    'Type either the word or digit.',
                  ],
                },
              ],
            },
            {
              id: 'g2s1_i4',
              number: 4,
              layout: 'inline_sentence_blank',
              promptText: '★ Honors Stretch: Melting an ice cube into water and refreezing it is a ___ change.',
              tokens: ['reversible'],
              fields: [{ id: 'g2s1_f4', kind: 'text_line', promptSummary: 'Ice melting/refreezing thermal change type', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g2s1_f4',
                  acceptedAnswers: ['reversible'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'reversible_vs_irreversible',
                  socraticHintSeeds: [
                    'Can melted water freeze back into solid ice again?',
                    'Check the Word Bank: which word means "can go back to how it started"?',
                    'Compare reversible vs irreversible (like baking batter into cake).',
                  ],
                },
              ],
            },
            {
              id: 'g2s1_i5',
              number: 5,
              layout: 'inline_sentence_blank',
              promptText: '★ Honors Stretch: Baking liquid pancake batter into a fluffy pancake is an ___ change.',
              tokens: ['irreversible'],
              fields: [{ id: 'g2s1_f5', kind: 'text_line', promptSummary: 'Baking batter into pancake thermal change type', maxLength: 16 }],
              answerKeys: [
                {
                  fieldId: 'g2s1_f5',
                  acceptedAnswers: ['irreversible'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'reversible_vs_irreversible',
                  socraticHintSeeds: [
                    'If you cool a cooked pancake in the fridge, does it turn back into raw runny batter?',
                    'Which Word Bank prefix ("ir-" meaning NOT) goes on "reversible"?',
                    'Check your spelling carefully from the Word Bank.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },

  // 8. G2-H1: Map Scale, Boolean Gate Sorter & Edison's Fact Audit
  {
    id: 'oer-g2-h1',
    code: 'G2-H1',
    gradeBand: '2',
    subject: 'history_geo',
    skillTag: 'map_scale_boolean_ai_audit',
    title: 'Map Scale, Boolean Gates & Edison Fact Audit',
    subtitle: 'Grade 2 Honors Geography, Logic & AI · CKHG G2 + CS Unplugged + AI4K12',
    standardsCodes: ['CKHG.G2.GEO', 'CSTA.1A-AP-10', 'AI4K12.K2.BI3'],
    oerAttribution: 'Adapted from Core Knowledge CKHG Grade 2, CS Unplugged & AI4K12 K–2 (CC BY-NC-SA 4.0)',
    oerLicense: 'CC BY-NC-SA 4.0',
    blueprint: {
      title: 'Map Scale, Boolean Gates & Edison Fact Audit',
      subtitle: 'G2-H1 · Map Scale Math, AND/OR/NOT Gates & AI Hallucination Audit',
      subject: 'history_geo',
      gradeBand: '2',
      skillTag: 'map_scale_boolean_ai_audit',
      challengeMode: 'harder',
      pedagogicalRationale:
        'Integrates proportional bar-scale distance math (1 grid step = 50 km), multi-attribute Boolean gate filtering (AND / OR / NOT), and AI hallucination verification against a sensor table.',
      instructions:
        'Use the Map Scale (1 grid step = 50 km) to calculate route distances, pass items through Boolean logic gates, and catch the AI hallucination!',
      wordBank: ['AND', 'OR', 'NOT', 'Fact', 'Hallucination'],
      rewardCoins: 15,
      origin: 'starter_oer',
      appliedCompassRulesSummary: ['Diagram Labels', 'Honors ★'],
      oerAttribution: 'Adapted from Core Knowledge CKHG Grade 2, CS Unplugged & AI4K12 K–2 (CC BY-NC-SA 4.0)',
      sections: [
        {
          heading: 'Part A — Bar-Scale Distance Grid (1 Grid Step = 50 km)',
          visualModel: {
            kind: 'map_grid_compass',
            gridCols: 6,
            gridRows: 3,
            gridTitle: 'Silk Road & Harbor Scale Map',
            gridScaleLabel: 'Scale: 1 grid step = 50 km',
            gridMarkers: [
              { col: 0, row: 2, label: 'Harbor', kind: 'start' },
              { col: 3, row: 2, label: 'Pass', kind: 'city' },
              { col: 3, row: 0, label: 'Observatory', kind: 'goal' },
              { col: 5, row: 1, label: 'Gate', kind: 'gate' },
            ],
          },
          items: [
            {
              id: 'g2h1_i1',
              number: 1,
              layout: 'horizontal_equation',
              promptText: 'Harbor->Pass (3 steps) km:',
              tokens: ['3', '50'],
              fields: [{ id: 'g2h1_f1', kind: 'number_box', promptSummary: 'Distance for 3 grid steps at 50 km/step', maxLength: 4 }],
              answerKeys: [
                {
                  fieldId: 'g2h1_f1',
                  acceptedAnswers: ['150'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'map_scale_skip_count',
                  socraticHintSeeds: [
                    'Read the Bar Scale: every single grid step stands for 50 km.',
                    'Skip-count by 50 three times: 50, 100, ...',
                    'How many kilometers equal 3 steps of 50?',
                  ],
                },
              ],
            },
            {
              id: 'g2h1_i2',
              number: 2,
              layout: 'horizontal_equation',
              promptText: 'Harbor->Pass->Obs (5 steps):',
              tokens: ['5', '50'],
              fields: [{ id: 'g2h1_f2', kind: 'number_box', promptSummary: 'Distance for 5 grid steps at 50 km/step', maxLength: 4 }],
              answerKeys: [
                {
                  fieldId: 'g2h1_f2',
                  acceptedAnswers: ['250'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'map_scale_skip_count',
                  socraticHintSeeds: [
                    'Count 3 steps East to Pass plus 2 steps North to Observatory = 5 steps.',
                    'Two steps make 100 km, four steps make 200 km — add one more 50 km step!',
                    'Type the total kilometers.',
                  ],
                },
              ],
            },
          ],
        },
        {
          heading: 'Part B — Boolean Gate Sorter (AND / OR / NOT) & ★ Edison Fact Audit',
          visualModel: {
            kind: 'word_bank_box',
            words: ['AND', 'OR', 'NOT', 'Brass Gear', 'Hallucination'],
          },
          items: [
            {
              id: 'g2h1_i3',
              number: 3,
              layout: 'word_problem_choices',
              promptText:
                'Boolean Airlock Rule: "PASS ONLY IF (Metal AND Round) AND (NOT Painted)." Test 3 parts: Brass Gear (Metal, Round, Unpainted), Red Tin Lid (Metal, Round, Painted), Oak Wheel (Wood, Round, Unpainted). Which part passes?',
              tokens: ['AND', 'NOT'],
              choices: [
                { value: 'a', label: 'A) Brass Gear' },
                { value: 'b', label: 'B) Red Tin Lid' },
                { value: 'c', label: 'C) Oak Wheel' },
              ],
              equationStem: 'Which gate requires BOTH tests true?',
              fields: [
                {
                  id: 'g2h1_f3c',
                  kind: 'choice_bubble',
                  promptSummary: 'Part passing (Metal AND Round) AND (NOT Painted)',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2h1_f3w',
                  kind: 'text_line',
                  promptSummary: 'Boolean operator requiring both conditions true',
                  maxLength: 8,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2h1_f3c',
                  acceptedAnswers: ['a'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'boolean_not_condition',
                  socraticHintSeeds: [
                    'Check the NOT Painted rule first — that blocks the Red Tin Lid!',
                    'Now check Metal: does the Oak Wheel pass Metal?',
                    'Pick the one part that passes all three checks.',
                  ],
                },
                {
                  fieldId: 'g2h1_f3w',
                  acceptedAnswers: ['and'],
                  gradingMode: 'normalized_text',
                  commonMistakeTag: 'boolean_and_vs_or',
                  socraticHintSeeds: [
                    'Look at the Word Bank gates: AND, OR, NOT.',
                    'Which gate is strict and demands BOTH left and right inputs be TRUE?',
                    'Type that 3-letter gate.',
                  ],
                },
              ],
            },
            {
              id: 'g2h1_i4',
              number: 4,
              layout: 'word_problem_choices',
              promptText:
                '★ Honors Stretch — Edison Fact Audit: Verified Sensor Table says "Mount Rainier height = 4,392 m; Harbor rain = 12 mm." A chatbot confidently claims: "Mount Rainier is 9,100 m tall and the harbor stayed completely dry." How should you classify the chatbot claim?',
              tokens: ['4,392 m', '12 mm', 'Hallucination'],
              choices: [
                { value: 'a', label: 'A) Verified Fact' },
                { value: 'b', label: 'B) Opinion' },
                { value: 'c', label: 'C) AI Hallucination' },
              ],
              equationStem: 'Verified rain in sensor table (mm):',
              unitSuffix: 'mm',
              fields: [
                {
                  id: 'g2h1_f4c',
                  kind: 'choice_bubble',
                  promptSummary: 'Classify false confident chatbot claim vs sensor table',
                  choiceValues: ['a', 'b', 'c'],
                },
                {
                  id: 'g2h1_f4n',
                  kind: 'number_box',
                  promptSummary: 'Verified harbor rain in mm from sensor table',
                  maxLength: 4,
                },
              ],
              answerKeys: [
                {
                  fieldId: 'g2h1_f4c',
                  acceptedAnswers: ['c'],
                  gradingMode: 'choice_id',
                  commonMistakeTag: 'ai_hallucination_audit',
                  socraticHintSeeds: [
                    'Compare 9,100 m against the verified sensor table (4,392 m) — do they match?',
                    'When an AI invents a confident but false number that contradicts real data, what is it called?',
                    'Pick the bubble naming that false confident AI claim.',
                  ],
                },
                {
                  fieldId: 'g2h1_f4n',
                  acceptedAnswers: ['12'],
                  gradingMode: 'exact_number',
                  commonMistakeTag: 'sensor_table_lookup',
                  socraticHintSeeds: [
                    'Ignore the chatbot and read the Verified Sensor Table line.',
                    'Look right after "Harbor rain =".',
                    'Type just the millimeter number.',
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
];

export const HONORS_STARTER_OER_BLUEPRINTS: StarterOerSeedRecord[] = RAW_STARTER_OER_RECORDS.map((rec) => ({
  ...rec,
  blueprint: WorksheetBlueprintSchema.parse(rec.blueprint),
}));

export function toStarterOerSummary(rec: StarterOerSeedRecord): StarterOerBlueprintSummary {
  const itemCount = rec.blueprint.sections.reduce((acc, s) => acc + s.items.length, 0);
  return {
    id: rec.id,
    code: rec.code,
    gradeBand: rec.gradeBand,
    subject: rec.subject,
    skillTag: rec.skillTag,
    title: rec.title,
    subtitle: rec.subtitle,
    standardsCodes: rec.standardsCodes,
    oerAttribution: rec.oerAttribution,
    oerLicense: rec.oerLicense,
    itemCount: Math.max(1, itemCount),
  };
}

/**
 * Idempotently syncs all 8 Grades 1–2 Honors OER blueprints into `starter_oer_blueprints`.
 */
export function seedStarterOerBlueprints(sqlite: SqlDb): number {
  const stmt = sqlite.prepare(`
    INSERT INTO starter_oer_blueprints (
      id, code, grade_band, subject, skill_tag, title, subtitle,
      standards_codes_json, oer_attribution, oer_license, blueprint_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      grade_band = excluded.grade_band,
      subject = excluded.subject,
      skill_tag = excluded.skill_tag,
      title = excluded.title,
      subtitle = excluded.subtitle,
      standards_codes_json = excluded.standards_codes_json,
      oer_attribution = excluded.oer_attribution,
      oer_license = excluded.oer_license,
      blueprint_json = excluded.blueprint_json
  `);

  sqlite.exec('SAVEPOINT xplore_seed_oer');
  try {
    for (const rec of HONORS_STARTER_OER_BLUEPRINTS) {
      stmt.run(
        rec.id,
        rec.code,
        rec.gradeBand,
        rec.subject,
        rec.skillTag,
        rec.title,
        rec.subtitle,
        JSON.stringify(rec.standardsCodes),
        rec.oerAttribution,
        rec.oerLicense,
        JSON.stringify(rec.blueprint)
      );
    }
    sqlite.exec('RELEASE SAVEPOINT xplore_seed_oer');
  } catch (err) {
    sqlite.exec('ROLLBACK TO SAVEPOINT xplore_seed_oer; RELEASE SAVEPOINT xplore_seed_oer');
    throw err;
  }
  return HONORS_STARTER_OER_BLUEPRINTS.length;
}
