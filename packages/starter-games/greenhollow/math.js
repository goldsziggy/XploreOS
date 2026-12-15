const ICONS = [
  { id: 'apple', picture: '🍎' },
  { id: 'star', picture: '⭐' },
  { id: 'leaf', picture: '🍃' },
  { id: 'stone', picture: '🪨' },
  { id: 'fish', picture: '🐟' },
  { id: 'flower', picture: '🌸' },
];

const K_LEVELS = [
  { id: 'k-count-5', skill: 'math.count.to20', kind: 'count', min: 1, max: 5 },
  { id: 'k-count-10', skill: 'math.count.to20', kind: 'count', min: 6, max: 10 },
  { id: 'k-count-20', skill: 'math.count.to20', kind: 'count', min: 11, max: 20 },
  { id: 'k-bonds-10', skill: 'math.bonds.to10', kind: 'bond', sum: 10 },
];

const FIRST_LEVELS = [
  { id: '1-add-10', skill: 'math.add.within20', kind: 'add', max: 10 },
  { id: '1-add-20', skill: 'math.add.within20', kind: 'add', max: 20 },
  { id: '1-sub-10', skill: 'math.add.within20', kind: 'sub', max: 10 },
  { id: '1-sub-20', skill: 'math.add.within20', kind: 'sub', max: 20 },
];

export function grainLevelsForGrade(grade) {
  return grade === '1' || grade === '2' ? FIRST_LEVELS : K_LEVELS;
}

export function tenFrameCells(filled) {
  const n = Math.max(0, Math.min(10, Math.floor(filled)));
  return Array.from({ length: 10 }, (_, index) => index < n);
}

function choicesAround(answer, span, index) {
  const set = new Set([answer]);
  let step = 1;
  while (set.size < 4) {
    const down = answer - step;
    const up = answer + ((index + step) % 3 === 0 ? step + 1 : step);
    if (down >= 0) set.add(down);
    if (set.size < 4 && up <= span) set.add(up);
    step += 1;
    if (step > span + 5) break;
  }
  return [...set].sort((a, b) => a - b);
}

function buildItem(level, index) {
  const icon = ICONS[index % ICONS.length];
  if (level.kind === 'count') {
    const span = level.max - level.min + 1;
    const answer = level.min + (index % span);
    return {
      id: `${level.id}-${icon.id}-${answer}-${index}`,
      skill: level.skill,
      kind: 'count',
      prompt: 'How many?',
      spoken: `How many ${icon.id}s?`,
      picture: icon.picture,
      count: answer,
      answer,
      choices: choicesAround(answer, level.max, index),
      tenFrame: true,
    };
  }
  if (level.kind === 'bond') {
    const left = (index % 9) + 1;
    const answer = 10 - left;
    return {
      id: `${level.id}-${icon.id}-${left}-${index}`,
      skill: level.skill,
      kind: 'bond',
      prompt: 'How many more make 10?',
      spoken: `There are ${left}. How many more make ten?`,
      picture: icon.picture,
      count: left,
      answer,
      choices: choicesAround(answer, 10, index),
      tenFrame: true,
    };
  }
  if (level.kind === 'add') {
    const max = level.max;
    const left = (index % (max - 1)) + 1;
    const room = Math.max(1, max - left);
    const right = (Math.floor(index / 3) % room) + 1;
    const answer = left + right;
    return {
      id: `${level.id}-${left}-plus-${right}-${index}`,
      skill: level.skill,
      kind: 'add',
      prompt: `${left} + ${right}`,
      spoken: `What is ${left} plus ${right}?`,
      picture: icon.picture,
      left,
      right,
      answer,
      choices: choicesAround(answer, max, index),
      tenFrame: true,
    };
  }
  const max = level.max;
  const total = (index % (max - 1)) + 2;
  const take = (Math.floor(index / 2) % (total - 1)) + 1;
  const answer = total - take;
  return {
    id: `${level.id}-${total}-minus-${take}-${index}`,
    skill: level.skill,
    kind: 'sub',
    prompt: `${total} − ${take}`,
    spoken: `What is ${total} minus ${take}?`,
    picture: icon.picture,
    left: total,
    right: take,
    answer,
    choices: choicesAround(answer, max, index),
    tenFrame: true,
  };
}

export function generateGrainItems(level, count = 60) {
  const items = [];
  for (let index = 0; index < count; index += 1) items.push(buildItem(level, index));
  return items;
}
