import type {
  WorksheetLengthChoice,
  WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechCtor = new () => SpeechRecognitionInstance;

export function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechCtor) : null;
}

export const LENGTH_CHOICES: readonly WorksheetLengthChoice[] = [5, 10, 15];

export const VISUAL_MODEL_CHIPS: ReadonlyArray<{
  id: WorksheetVisualScaffoldChoice;
  label: string;
}> = [
  { id: 'auto', label: 'Auto' },
  { id: 'ten_frame', label: '10-Frame' },
  { id: 'number_line', label: 'Number Line' },
  { id: 'state_map', label: 'Map' },
  { id: 'base_ten', label: 'Base-10' },
  { id: 'word_bank', label: 'Word Bank' },
];

export function formatRelativeDate(iso?: string): string {
  if (!iso) return 'Today';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Today';
  const diffDays = Math.floor((Date.now() - parsed) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return new Date(parsed).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
