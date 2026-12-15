export const STICKER_BOOK = {
  math: [
    { id: 'math.count.to20', picture: '🔟', name: 'Counter' },
    { id: 'math.bonds.to10', picture: '🧺', name: 'Ten basket' },
    { id: 'math.add.within20', picture: '➕', name: 'Adder' },
    { id: 'math.mill.wheel', picture: '🌾', name: 'Mill wheel' },
    { id: 'math.scoops', picture: '🥄', name: 'Scoops' },
    { id: 'math.ten.frame', picture: '🟦', name: 'Ten frame' },
  ],
  reading: [
    { id: 'reading.sound.letters', picture: '👂', name: 'First sound' },
    { id: 'reading.rhyme', picture: '🎵', name: 'Rhyme' },
    { id: 'reading.blend', picture: '🔗', name: 'Blend' },
    { id: 'reading.treehouse', picture: '🌳', name: 'Treehouse' },
    { id: 'reading.picture', picture: '🖼️', name: 'Picture word' },
    { id: 'reading.listen', picture: '🔈', name: 'Listener' },
  ],
  bible: [
    { id: 'bible.listen', picture: '👂', name: 'Listener' },
    { id: 'bible.blank', picture: '✏️', name: 'Missing word' },
    { id: 'bible.order', picture: '🪜', name: 'Phrase steps' },
    { id: 'bible.type', picture: '⌨️', name: 'From memory' },
    { id: 'bible.verse.approved', picture: '🌟', name: 'Approved' },
    { id: 'bible.lantern', picture: '🏮', name: 'Lantern' },
  ],
  typing: [
    { id: 'typing.key.letter', picture: '🔤', name: 'Letter finder' },
    { id: 'typing.key.home', picture: '🏠', name: 'Home row' },
    { id: 'typing.word.cvc', picture: '📦', name: 'Word wagon' },
    { id: 'typing.sentence', picture: '📝', name: 'Sentence' },
    { id: 'typing.copy.verse', picture: '📜', name: 'Copywork' },
    { id: 'typing.short.edit', picture: '⌘', name: 'Shortcuts' },
  ],
};

export function emptyPlacements() {
  return Object.fromEntries(Object.keys(STICKER_BOOK).map((page) => [page, Array(6).fill(null)]));
}
