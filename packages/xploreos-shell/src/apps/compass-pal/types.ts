import type React from 'react';
import type { DictationState, GrokbotAttachment, GrokbotKidState, GrokbotMessage, VisualTheme } from '@xploreos/shared';
import { FALLBACK_GROKBOT_STATE } from '../../utils/api';

export function getCompassComposerStyles(
  visualTheme: VisualTheme,
  opts: { listeningActive: boolean; isThinkingNow: boolean; canSendNow: boolean }
): {
  composerShellStyle: React.CSSProperties;
  micButtonStyle: React.CSSProperties;
  sendButtonStyle: React.CSSProperties;
} {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const { listeningActive, isThinkingNow, canSendNow } = opts;

  const shellBase: React.CSSProperties = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    minHeight: 50,
    padding: '6px 7px 6px 8px',
    borderRadius: isMaker ? 15 : 16,
  };
  const composerShellStyle: React.CSSProperties = isToybox
    ? { ...shellBase, border: '2px solid #1E293B', boxShadow: '2px 3px 0 #1E293B', background: '#FFFFFF' }
    : isFieldcraft
      ? { ...shellBase, border: '1.5px solid var(--xplore-border-strong)', background: 'var(--xplore-surface-input)' }
      : isMaker
        ? { ...shellBase, border: '1px solid #C4C9D2', boxShadow: 'inset 0 1px 2px rgba(24, 27, 32, 0.06)', background: '#FFFFFF' }
        : { ...shellBase, border: '1px solid var(--xplore-border-strong)', background: 'var(--xplore-surface-input)' };

  const micButtonStyle: React.CSSProperties = listeningActive
    ? {
        height: 36,
        padding: '0 11px',
        borderRadius: 999,
        border: isToybox ? '1.5px solid #1E293B' : isMaker ? '1px solid #FF5A1F' : isFieldcraft ? '1px solid #2D7A53' : '1px solid #10B981',
        background: isToybox ? '#86EFAC' : isMaker ? 'rgba(255, 90, 31, 0.14)' : isFieldcraft ? 'rgba(45, 122, 83, 0.16)' : 'rgba(16, 185, 129, 0.18)',
        color: isToybox ? '#0F172A' : isMaker ? '#C2410C' : isFieldcraft ? '#1C5B3A' : '#34D399',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        cursor: 'pointer',
        flexShrink: 0,
        userSelect: 'none',
        fontSize: 12.5,
        fontWeight: 700,
      }
    : {
        width: 36,
        height: 36,
        borderRadius: 10,
        border: isToybox ? '1.5px solid #CBD5E1' : '1px solid transparent',
        background: isToybox ? '#F8FAFC' : 'transparent',
        color: isToybox ? '#0F172A' : 'var(--xplore-text-secondary)',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        userSelect: 'none',
      };

  const btnBase: React.CSSProperties = {
    width: 36,
    height: 36,
    borderRadius: 10,
    display: 'grid',
    placeItems: 'center',
    cursor: isThinkingNow || canSendNow ? 'pointer' : 'default',
    flexShrink: 0,
  };
  const sendButtonStyle: React.CSSProperties = isThinkingNow
    ? { ...btnBase, border: isToybox ? '1.5px solid #1E293B' : '1px solid rgba(239, 68, 68, 0.5)', background: '#EF4444', color: '#FFFFFF' }
    : isToybox
      ? { ...btnBase, border: '1.5px solid #1E293B', background: canSendNow ? '#0284C7' : '#E2E8F0', color: canSendNow ? '#FFFFFF' : '#64748B' }
      : isMaker
        ? { ...btnBase, border: canSendNow ? '1px solid #C2410C' : '1px solid #C4C9D2', background: canSendNow ? '#FF5A1F' : '#E5E8EE', color: canSendNow ? '#FFFFFF' : '#5B6270' }
        : isFieldcraft
          ? { ...btnBase, border: 'none', background: canSendNow ? '#2D7A53' : 'var(--xplore-surface-tile)', color: canSendNow ? '#FBF9F3' : 'var(--xplore-text-muted)' }
          : { ...btnBase, border: 'none', background: canSendNow ? '#38BDF8' : 'var(--xplore-surface-tile)', color: canSendNow ? '#061523' : 'var(--xplore-text-muted)' };

  return { composerShellStyle, micButtonStyle, sendButtonStyle };
}

export interface GrokbotStreamUpdate {
  messageId: string;
  threadId?: string;
  chunk: string;
  fullText: string;
  done: boolean;
  nonce: number;
}

export interface GrokbotPalProps {
  visualTheme?: VisualTheme;
  displayNameOverride?: string;
  refreshNonce: number;
  celebrationNonce?: number;
  focused?: boolean;
  artRefreshNonce?: number;
  streamUpdate?: GrokbotStreamUpdate | null;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onBuddyInfoChange?: (info: { enabled: boolean; displayName: string; avatarUrl: string; bedtimeLocked: boolean }) => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onSendToStoryWriter: (draftText: string, suggestedTitle: string) => void;
  onOpenPdf?: (attachment: GrokbotAttachment) => void;
  onNotify: (msg: string) => void;
}

export type CompassPalProps = GrokbotPalProps;

export interface QaBlock {
  question?: GrokbotMessage;
  answer?: GrokbotMessage;
}

export const DEFAULT_FALLBACK_THREAD_ID = 'main-offline';

export const DEFAULT_FALLBACK_STATE: GrokbotKidState = {
  ...FALLBACK_GROKBOT_STATE,
  activeThreadId: DEFAULT_FALLBACK_THREAD_ID,
  threads: [
    {
      id: DEFAULT_FALLBACK_THREAD_ID,
      title: 'Autumn Leaves',
      preview: 'Why do leaves change color in autumn?',
      messageCount: 2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  messages: [
    {
      id: 'welcome-q-1',
      threadId: DEFAULT_FALLBACK_THREAD_ID,
      role: 'kid',
      textSanitized: 'Why do leaves change color in autumn?',
      attachments: [],
      suggestedReplies: [],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'welcome-a-1',
      threadId: DEFAULT_FALLBACK_THREAD_ID,
      role: 'bot',
      textSanitized:
        'In autumn, trees stop making green chlorophyll because the days get shorter and cooler. As the green fades, beautiful yellow, orange, and red colors that were hidden inside the leaves finally show through!',
      attachments: [],
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    },
  ],
  suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
};

export function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export function deriveStoryTitle(text: string, displayName: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('dino') || lower.includes('t-rex') || lower.includes('fossil')) return 'THE DINO ADVENTURE';
  if (lower.includes('space') || lower.includes('moon') || lower.includes('planet')) return 'THE STAR VOYAGE';
  if (lower.includes('leaf') || lower.includes('leaves') || lower.includes('autumn') || lower.includes('tree')) {
    return 'THE AUTUMN FOREST';
  }
  if (lower.includes('ocean') || lower.includes('whale')) return 'THE OCEAN DISCOVERY';
  return `${displayName.toUpperCase()}'S IDEA`;
}

export function generateOfflineReply(userText: string, artName?: string): { reply: string; suggestedReplies: string[] } {
  const lower = userText.toLowerCase();
  if (artName) {
    return {
      reply: `I really like your drawing ${artName}! The shapes and colors look full of imagination. What is happening in this scene?`,
      suggestedReplies: ['Turn this into a story', 'Give me a drawing idea', 'Ask me a riddle'],
    };
  }
  if (/\bchlorophyll\b/i.test(lower)) {
    return {
      reply:
        'Chlorophyll is like tiny green solar panels inside every leaf! It catches sunlight and helps the tree turn water and air into sweet food so the tree can grow tall and strong.',
      suggestedReplies: ['Why do leaves fall? 🍂', 'How do trees sleep? 🌲', 'How do roots drink water? 💧'],
    };
  }
  if (/leaves?\s+fall/i.test(lower)) {
    return {
      reply:
        'Trees drop their leaves in autumn to save water and protect their branches from heavy winter snow! A tiny cork-like layer grows at the stem so each leaf lets go gently.',
      suggestedReplies: ['How do trees sleep? 🌲', 'What is chlorophyll? 🌿', 'Ask me a riddle'],
    };
  }
  if (/trees?\s+sleep/i.test(lower)) {
    return {
      reply:
        'Trees take a cozy winter rest called dormancy! They slow down their sap, tuck tiny new leaf buds inside waterproof scales, and wait until warm spring sunlight wakes them back up.',
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do clouds float? ☁️'],
    };
  }
  if (lower.includes('leaf') || lower.includes('leaves') || lower.includes('autumn')) {
    return {
      reply:
        'In autumn, trees stop making green chlorophyll because the days get shorter and cooler. As the green fades, beautiful yellow, orange, and red colors that were hidden inside the leaves finally show through!',
      suggestedReplies: ['What is chlorophyll? 🌿', 'Why do leaves fall? 🍂', 'How do trees sleep? 🌲'],
    };
  }
  if (lower.includes('dino')) {
    return {
      reply:
        'Stegosaurus had a brain about the size of a walnut, yet its back plates may have helped it stay warm in the morning sun!',
      suggestedReplies: ['Which dino was tallest?', 'What did Triceratops eat?', 'Start a dino story'],
    };
  }
  if (lower.includes('math') || lower.includes('riddle') || lower.includes('puzzle')) {
    return {
      reply:
        'Here is a quick puzzle: Four owls each collected 3 smooth river stones. How many stones do they have altogether?',
      suggestedReplies: ['Is it 12 stones?', 'Give me a hint', 'Another riddle!'],
    };
  }
  return {
    reply:
      'Great question! Every big discovery starts with wondering how things work. Would you like to explore nature, science, math puzzles, or start a new story?',
    suggestedReplies: ['Why do leaves change color in autumn?', 'How do clouds float?', 'Give me a math riddle'],
  };
}
