import type {
  ClassroomBoardKind,
  ClassroomQuickChoice,
  EducationGradeBand,
  EducationSubjectSlug,
  InteractiveBoardSpec,
  LessonPhase,
} from '@xploreos/shared';

export interface DemoLessonStep {
  stepId: string;
  phase: Exclude<LessonPhase, 'homeroom' | 'dismissed'>;
  teacherPrompt: string;
  spokenScript: string;
  board: InteractiveBoardSpec;
  quickChoices: ClassroomQuickChoice[];
  accepted: string[];
  openReflection?: boolean;
  hints: [string, string, string];
  companionAppSlug?: string | null;
  suggestedBellMinutes: number;
  eyesOffScreen?: boolean;
}

export interface DemoLessonDef {
  templateId: string;
  title: string;
  subtitle: string;
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  skillSlug: string;
  durationMinutes: number;
  boardKind: ClassroomBoardKind;
  companionAppSlug: string | null;
  eyesOffScreen: boolean;
  steps: DemoLessonStep[];
}

export const DEMO_CLASSROOM_LESSONS: ReadonlyArray<DemoLessonDef> = [
  {
    templateId: 'math-g1-make-ten-bridge',
    title: 'Make-10 Ten-Frame Bridges',
    subtitle: 'Slide dots across ten-frames to bridge 9 + 6 and 8 + 7 mentally',
    gradeBand: '1',
    subject: 'math',
    skillSlug: 'make_ten_addition',
    durationMinutes: 15,
    boardKind: 'ten_frame_bridge',
    companionAppSlug: 'xplore-preview',
    eyesOffScreen: false,
    steps: [
      {
        stepId: 'm1-warmup',
        phase: 'warmup',
        teacherPrompt: 'Warm-Up! Look at the top ten-frame with 9 blue dots. How many more dots fill it to 10?',
        spokenScript: 'Welcome to Math class! Look at the top ten-frame with 9 blue dots. How many more dots fill it all the way to 10?',
        board: {
          kind: 'ten_frame_bridge',
          title: 'Warm-Up: Friendly Ten Friend of 9',
          prompt: 'How many empty squares are left in the 9-dot ten-frame?',
          caption: 'Count the open boxes in the top frame.',
          firstCount: 9,
          secondCount: 4,
          movedDots: 0,
          revealStep: 1,
        },
        quickChoices: [
          { id: 'c1', label: '1 dot', value: '1' },
          { id: 'c2', label: '2 dots', value: '2' },
          { id: 'c3', label: '3 dots', value: '3' },
        ],
        accepted: ['1', 'one', '1 dot'],
        hints: [
          'Count the open white boxes at the end of the top ten-frame.',
          'Nine is right next to ten — only a tiny hop fills the frame!',
          'Is there 1 empty box or 2 empty boxes in the top frame?',
        ],
        suggestedBellMinutes: 2,
      },
      {
        stepId: 'm1-teach',
        phase: 'mini_lesson',
        teacherPrompt: 'Chalkboard Demo: Solve 9 + 6 by moving 1 red dot up to complete 10, then find 10 + leftovers!',
        spokenScript: 'Here is our Make-10 trick for 9 plus 6! Tap Move 1 Dot Up to finish the top ten-frame, then pick the total.',
        board: {
          kind: 'ten_frame_bridge',
          title: 'Make-10 Bridge: 9 + 6',
          prompt: 'Move 1 red dot up to fill the top frame to 10, then find the total!',
          caption: '10 in the top frame + leftover red dots below = ?',
          firstCount: 9,
          secondCount: 6,
          movedDots: 0,
          revealStep: 2,
        },
        quickChoices: [
          { id: 'c14', label: '14', value: '14' },
          { id: 'c15', label: '15', value: '15' },
          { id: 'c16', label: '16', value: '16' },
        ],
        accepted: ['15', 'fifteen'],
        hints: [
          'Move 1 dot up to fill 10 — how many red dots stay in the bottom frame?',
          'Cousin check: 9 + 4 becomes 10 + 3. Try the same split for 9 + 6!',
          'With 10 on top and 5 below, is that 15 or 14?',
        ],
        suggestedBellMinutes: 4,
      },
      {
        stepId: 'm1-wedo',
        phase: 'guided_practice',
        teacherPrompt: 'Your turn with the chalk! Bridge 8 + 7 by hopping dots until the top frame hits 10.',
        spokenScript: 'Your turn on the board! Hop red dots from 7 into the top frame with 8 until it hits 10, then tell me the total.',
        board: {
          kind: 'ten_frame_bridge',
          title: 'We Do: Bridge 8 + 7',
          prompt: 'Move 2 red dots into the top frame to build 10 + ?',
          caption: 'Watch 8 + 7 turn into 10 + leftover dots.',
          firstCount: 8,
          secondCount: 7,
          movedDots: 0,
          revealStep: 3,
        },
        quickChoices: [
          { id: 'c13', label: '13', value: '13' },
          { id: 'c15', label: '15', value: '15' },
          { id: 'c16', label: '16', value: '16' },
        ],
        accepted: ['15', 'fifteen'],
        hints: [
          'Count the open spots beside 8 — how many red dots hop up?',
          'After 2 dots leave 7, how many red dots remain below?',
          'Is 10 + 5 equal to 15 or 16?',
        ],
        suggestedBellMinutes: 4,
      },
      {
        stepId: 'm1-youdo',
        phase: 'independent_work',
        teacherPrompt: 'Solo Mastery! Open Practice Sheet Beside Me, or balance 7 + 5 = 10 + [ ? ] on the scale!',
        spokenScript: 'Ready for solo practice! Open a practice sheet beside me, or balance 7 plus 5 with 10 plus what number?',
        board: {
          kind: 'balance_scale',
          title: 'You Do: Balance the Scale',
          prompt: 'Balance 7 + 5 with 10 + [ ? ]. What belongs in the box?',
          leftExpr: '7 + 5',
          rightKnown: 10,
          revealStep: 4,
        },
        quickChoices: [
          { id: 'c2', label: '2', value: '2' },
          { id: 'c3', label: '3', value: '3' },
          { id: 'c4', label: '4', value: '4' },
        ],
        accepted: ['2', 'two'],
        hints: [
          'How many does 7 borrow from 5 to hit 10?',
          'Split 5 into 3 + leftovers — the leftover balances 10!',
          'Is the leftover 2 or 3?',
        ],
        companionAppSlug: 'xplore-preview',
        suggestedBellMinutes: 5,
      },
      {
        stepId: 'm1-exit',
        phase: 'exit_ticket',
        teacherPrompt: 'Feynman Exit Ticket! Teach me how to use Make-10 to solve 9 + 8 in your own words!',
        spokenScript: 'Final bell! Teach me in your own words how to solve 9 plus 8 using Make-10.',
        board: {
          kind: 'sketch_pad',
          title: 'Exit Ticket: Teach Teacher Compass!',
          prompt: 'Explain or sketch how 9 + 8 becomes a friendly 10 + ? fact.',
          guideLines: ['1. How many dots hop from 8 to 9?', '2. What friendly ten-fact do you get?'],
          revealStep: 5,
        },
        quickChoices: [
          { id: 'e1', label: 'Move 1 from 8 to make 10 + 7', value: 'Move 1 from 8 to make 10 + 7' },
          { id: 'e2', label: 'Fill the 10-frame first, then add leftovers', value: 'Fill the 10-frame first then add leftovers' },
        ],
        accepted: [],
        openReflection: true,
        hints: ['Tell me which dot hops first to make 10!', 'What does 9 + 8 turn into?', 'Tap an explanation chip or speak your idea!'],
        suggestedBellMinutes: 2,
      },
    ],
  },
  {
    templateId: 'reading-g1-elkonin-digraphs',
    title: 'Science of Reading: Sound Boxes & Digraphs',
    subtitle: 'Tap phonemes left-to-right for sh, ch, ck, and igh vowel teams',
    gradeBand: '1',
    subject: 'reading_ela',
    skillSlug: 'phoneme_grapheme_digraphs',
    durationMinutes: 15,
    boardKind: 'elkonin_boxes',
    companionAppSlug: 'phonogram-chunk-studio',
    eyesOffScreen: false,
    steps: [
      {
        stepId: 'r1-teach',
        phase: 'mini_lesson',
        teacherPrompt: 'Build "chick" in 3 sound boxes! Tap /ch/ · /i/ · /ck/ in order.',
        spokenScript: 'Welcome to Reading Circle! Tap the 3 sound tiles in order to map the word chick.',
        board: {
          kind: 'elkonin_boxes',
          title: 'Elkonin Map: "chick"',
          prompt: 'Tap 3 sound tiles in order to build "chick" (zero picture-guessing!).',
          wordClue: 'Baby bird that says cheep',
          boxCount: 3,
          placedTiles: [],
          tileChoices: ['ch', 'i', 'ck', 'sh', 'a'],
          revealStep: 1,
        },
        quickChoices: [
          { id: 'rc1', label: 'ch · i · ck', value: 'ch-i-ck' },
          { id: 'rc2', label: 'sh · i · ck', value: 'sh-i-ck' },
        ],
        accepted: ['ch-i-ck', 'chick', 'ch i ck'],
        hints: ['Listen to the first sound: /ch/ or /sh/?', 'Use /ck/ after a short vowel!', 'Pick ch, then i, then ck.'],
        companionAppSlug: 'phonogram-chunk-studio',
        suggestedBellMinutes: 4,
      },
      {
        stepId: 'r1-exit',
        phase: 'exit_ticket',
        teacherPrompt: 'Exit Ticket! Share two cousin words that use the -igh team like "night"!',
        spokenScript: 'Awesome decoding! Share two cousin words that use the i-g-h vowel team like night.',
        board: {
          kind: 'sketch_pad',
          title: 'Exit Ticket: -igh Word Family',
          prompt: 'Say or type 2 cousin words for "night" (like light, bright, right).',
          guideLines: ['Swap the first sound before -igh-t!'],
          revealStep: 2,
        },
        quickChoices: [
          { id: 're1', label: 'light and bright', value: 'light and bright' },
          { id: 're2', label: 'right and sight', value: 'right and sight' },
        ],
        accepted: [],
        openReflection: true,
        hints: ['Trade /n/ for /l/ or /r/!', 'Think of light and bright!', 'Tap a chip or say your words!'],
        suggestedBellMinutes: 2,
      },
    ],
  },
  {
    templateId: 'math-g2-number-line-hops',
    title: 'Number Line Friendly-Ten Hops',
    subtitle: 'Jump by tens and ones on an open number line for 2-digit math',
    gradeBand: '2',
    subject: 'math',
    skillSlug: 'two_digit_number_line',
    durationMinutes: 15,
    boardKind: 'number_line_jump',
    companionAppSlug: 'xplore-preview',
    eyesOffScreen: false,
    steps: [
      {
        stepId: 'm2-teach',
        phase: 'mini_lesson',
        teacherPrompt: 'Jump from 38 by +25 using +2, +10, and +1 hops! Where does your flag land?',
        spokenScript: 'Welcome to Grade 2 Math! Start on 38 and jump plus 25 using friendly tens. Where do you land?',
        board: {
          kind: 'number_line_jump',
          title: 'Friendly-Ten Jump: 38 + 25',
          prompt: 'Hop +2 to 40, then +10, +10, +3!',
          min: 35,
          max: 70,
          startAt: 38,
          currentAt: 38,
          stepChoices: [10, 2, 1, -1],
          revealStep: 1,
        },
        quickChoices: [
          { id: 'n62', label: '62', value: '62' },
          { id: 'n63', label: '63', value: '63' },
        ],
        accepted: ['63', 'sixty three'],
        hints: ['First hop +2 to reach 40!', 'From 40, hop +20 to 60, then +3!', 'Is 60 + 3 equal to 63 or 62?'],
        companionAppSlug: 'xplore-preview',
        suggestedBellMinutes: 5,
      },
      {
        stepId: 'm2-exit',
        phase: 'exit_ticket',
        teacherPrompt: 'Exit Ticket! How would you jump +19 starting from 47?',
        spokenScript: 'Great hopping! Explain how you would jump plus 19 from 47.',
        board: {
          kind: 'sketch_pad',
          title: 'Exit Ticket: Jump 47 + 19',
          prompt: 'Explain your friendly-ten hops (+20 then -1, or +3 then +16)!',
          guideLines: ['19 is just 1 shy of 20!'],
          revealStep: 2,
        },
        quickChoices: [
          { id: 'e20', label: 'Hop +20 to 67, then -1 back to 66', value: 'Hop plus 20 then minus 1' },
          { id: 'e3', label: 'Hop +3 to 50, then +16 to 66', value: 'Hop plus 3 to 50 then plus 16' },
        ],
        accepted: [],
        openReflection: true,
        hints: ['Think how close 19 is to 20!', 'Hop +20 and take 1 step back!', 'Pick a chip or explain aloud!'],
        suggestedBellMinutes: 2,
      },
    ],
  },
];
