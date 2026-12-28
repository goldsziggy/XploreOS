/**
 * Contextual Socratic Tutor Follow-Up Chip Generator.
 *
 * Replaces generic welcome chips ("Tell me a silly dino joke!") with relevant,
 * child-friendly next-step tutor buttons matched to the active lesson, diagram, or PDF.
 */
import type { GrokbotAttachment } from '@xploreos/shared';
import { extractSpellingTargetWord, parseSpokenOrDigitArithmetic } from './parser.js';

export function buildContextualTutorReplies(
  userText: string,
  botText: string,
  attachments: GrokbotAttachment[]
): string[] {
  const lowUser = String(userText ?? '').toLowerCase();
  const lowBot = String(botText ?? '').toLowerCase();
  const hasPdf = attachments.some((a) => a.type === 'pdf');
  const hasPracticePdf = attachments.some((a) => a.kind === 'practice_pdf');
  const hasColoring = attachments.some((a) => a.kind === 'coloring_pdf' || a.kind === 'illustration');
  const hasDiagram = attachments.some((a) => a.kind === 'diagram');

  const arith = parseSpokenOrDigitArithmetic(userText);
  if (arith) {
    const expr = `${arith.a} ${arith.op} ${arith.b}`;
    if (hasPracticePdf) {
      return [
        `Show me how to solve #1!`,
        `Give me a tiny hint!`,
        `Make a harder practice sheet!`,
      ];
    }
    if (lowUser.includes('number line') || lowBot.includes('number line')) {
      return [
        `Show ${expr} with ten-frames instead!`,
        `Try a cousin problem next!`,
        `Make a practice worksheet PDF for ${expr}!`,
      ];
    }
    return [
      `Show ${expr} on a number line!`,
      `Give me a cousin problem to try!`,
      `Make a practice worksheet PDF for ${expr}!`,
    ];
  }

  const spellWord = extractSpellingTargetWord(userText);
  if (spellWord) {
    return [
      `Use "${spellWord}" in a fun sentence!`,
      `Make a spelling study guide PDF!`,
      `Quiz me on another tricky word!`,
    ];
  }

  if (hasColoring) {
    return [
      'Help me write a story about this picture!',
      'Draw another coloring sheet!',
      'Add a space friend to draw next!',
    ];
  }

  if (hasPdf) {
    return [
      'Explain step 1 more simply!',
      'Make a 5-problem practice worksheet PDF!',
      'Try a new topic together!',
    ];
  }

  if (hasDiagram || /\b(add|subtract|multiply|divide|fraction|clock|math|ten[- ]?frame|number\s+line)\b/i.test(lowUser)) {
    return [
      'Show me another way visually!',
      'Give me one small hint!',
      'Make a practice worksheet PDF!',
    ];
  }

  if (/\b(why|how|science|space|planet|dino|volcano|animal|plant|weather)\b/i.test(lowUser)) {
    return [
      'Draw a diagram to show me!',
      'Tell me one more cool fact!',
      'Make a 1-page mini-poster PDF!',
    ];
  }

  if (/\b(story|write|adventure|dragon|castle|hero)\b/i.test(lowUser)) {
    return [
      'Give me 3 ideas for what happens next!',
      'Draw a coloring page for my story!',
      'Give me 5 cool describing words!',
    ];
  }

  return [];
}
