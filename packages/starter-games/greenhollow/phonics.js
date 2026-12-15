/**
 * Picture choices for Sound Treehouse. Little Explorers plays from the picture
 * and the spoken prompt. Letter text is optional and hidden in that theme.
 */

const K_ITEMS = [
  { id: 'sound-sun', skill: 'reading.sound.letters', kind: 'sound', spoken: 'Sun starts with sss.', prompt: 'sss', answer: 'sun', choices: [
    { id: 'sun', picture: '☀️', label: 's' },
    { id: 'pig', picture: '🐷', label: 'p' },
    { id: 'moon', picture: '🌙', label: 'm' },
  ]},
  { id: 'sound-apple', skill: 'reading.sound.letters', kind: 'sound', spoken: 'Apple starts with aaa.', prompt: 'aaa', answer: 'apple', choices: [
    { id: 'apple', picture: '🍎', label: 'a' },
    { id: 'nest', picture: '🪺', label: 'n' },
    { id: 'dog', picture: '🐶', label: 'd' },
  ]},
  { id: 'sound-tree', skill: 'reading.sound.letters', kind: 'sound', spoken: 'Tree starts with ttt.', prompt: 'ttt', answer: 'tree', choices: [
    { id: 'tree', picture: '🌳', label: 't' },
    { id: 'fish', picture: '🐟', label: 'f' },
    { id: 'hat', picture: '🎩', label: 'h' },
  ]},
  { id: 'rhyme-cat', skill: 'reading.rhyme', kind: 'rhyme', spoken: 'Which one rhymes with cat?', prompt: 'cat', answer: 'hat', choices: [
    { id: 'hat', picture: '🎩', label: 'hat' },
    { id: 'pig', picture: '🐷', label: 'pig' },
    { id: 'sun', picture: '☀️', label: 'sun' },
  ]},
  { id: 'rhyme-bug', skill: 'reading.rhyme', kind: 'rhyme', spoken: 'Which one rhymes with bug?', prompt: 'bug', answer: 'mug', choices: [
    { id: 'mug', picture: '☕', label: 'mug' },
    { id: 'leaf', picture: '🍃', label: 'leaf' },
    { id: 'star', picture: '⭐', label: 'star' },
  ]},
  { id: 'first-snake', skill: 'reading.sound.letters', kind: 'first', spoken: 'Which picture starts like sun?', prompt: 'sun', answer: 'sock', choices: [
    { id: 'sock', picture: '🧦', label: 's' },
    { id: 'moon', picture: '🌙', label: 'm' },
    { id: 'apple', picture: '🍎', label: 'a' },
  ]},
  { id: 'first-pig', skill: 'reading.sound.letters', kind: 'first', spoken: 'Which picture starts like pig?', prompt: 'pig', answer: 'pie', choices: [
    { id: 'pie', picture: '🥧', label: 'p' },
    { id: 'dog', picture: '🐶', label: 'd' },
    { id: 'kite', picture: '🪁', label: 'k' },
  ]},
  { id: 'first-moon', skill: 'reading.sound.letters', kind: 'first', spoken: 'Which picture starts like moon?', prompt: 'moon', answer: 'map', choices: [
    { id: 'map', picture: '🗺️', label: 'm' },
    { id: 'egg', picture: '🥚', label: 'e' },
    { id: 'bus', picture: '🚌', label: 'b' },
  ]},
];

const FIRST_ITEMS = [
  { id: 'blend-flag', skill: 'reading.blend', kind: 'blend', spoken: 'Flag. Which picture is the flag?', prompt: 'fl', answer: 'flag', choices: [
    { id: 'flag', picture: '🚩', label: 'flag' },
    { id: 'frog', picture: '🐸', label: 'frog' },
    { id: 'star', picture: '⭐', label: 'star' },
  ]},
  { id: 'blend-frog', skill: 'reading.blend', kind: 'blend', spoken: 'Frog. Which picture is the frog?', prompt: 'fr', answer: 'frog', choices: [
    { id: 'frog', picture: '🐸', label: 'frog' },
    { id: 'fish', picture: '🐟', label: 'fish' },
    { id: 'drum', picture: '🥁', label: 'drum' },
  ]},
  { id: 'blend-drum', skill: 'reading.blend', kind: 'blend', spoken: 'Drum. Which picture is the drum?', prompt: 'dr', answer: 'drum', choices: [
    { id: 'drum', picture: '🥁', label: 'drum' },
    { id: 'duck', picture: '🦆', label: 'duck' },
    { id: 'crab', picture: '🦀', label: 'crab' },
  ]},
  { id: 'blend-stop', skill: 'reading.blend', kind: 'blend', spoken: 'Stop. Which picture means stop?', prompt: 'st', answer: 'stop', choices: [
    { id: 'stop', picture: '🛑', label: 'stop' },
    { id: 'star', picture: '⭐', label: 'star' },
    { id: 'tree', picture: '🌳', label: 'tree' },
  ]},
  { id: 'digraph-ship', skill: 'reading.blend', kind: 'digraph', spoken: 'Ship. Shhh. Which picture is the ship?', prompt: 'sh', answer: 'ship', choices: [
    { id: 'ship', picture: '🚢', label: 'ship' },
    { id: 'sheep', picture: '🐑', label: 'sheep' },
    { id: 'sun', picture: '☀️', label: 'sun' },
  ]},
  { id: 'digraph-chat', skill: 'reading.blend', kind: 'digraph', spoken: 'Chat. Ch. Which picture is friends talking?', prompt: 'ch', answer: 'chat', choices: [
    { id: 'chat', picture: '💬', label: 'chat' },
    { id: 'cheese', picture: '🧀', label: 'cheese' },
    { id: 'cat', picture: '🐱', label: 'cat' },
  ]},
  { id: 'digraph-thumb', skill: 'reading.blend', kind: 'digraph', spoken: 'Thumb. Th. Which picture is a thumb?', prompt: 'th', answer: 'thumb', choices: [
    { id: 'thumb', picture: '👍', label: 'thumb' },
    { id: 'tree', picture: '🌳', label: 'tree' },
    { id: 'three', picture: '3️⃣', label: 'three' },
  ]},
  { id: 'digraph-sheep', skill: 'reading.blend', kind: 'digraph', spoken: 'Sheep. Shhh. Which picture is the sheep?', prompt: 'sh', answer: 'sheep', choices: [
    { id: 'sheep', picture: '🐑', label: 'sheep' },
    { id: 'ship', picture: '🚢', label: 'ship' },
    { id: 'shoe', picture: '👟', label: 'shoe' },
  ]},
];

export function phonicsItems(grade) {
  if (grade === '1' || grade === '2') return FIRST_ITEMS;
  return K_ITEMS;
}

export function littleCanPlay(item) {
  if (!item || item.requiresReading === true) return false;
  if (!item.spoken) return false;
  if (!Array.isArray(item.choices) || item.choices.length < 2) return false;
  return item.choices.every((choice) => choice && choice.picture && choice.id);
}
