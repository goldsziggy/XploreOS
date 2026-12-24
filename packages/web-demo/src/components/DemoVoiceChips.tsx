import React, { useEffect, useState } from 'react';
import { broadcastWsEvent, subscribeDemoBus } from '../engine/demo-bus.ts';
import { executeCompassDemoTurn } from '../engine/demo-compass-mcp.ts';
import { ensureDemoState } from '../engine/sandbox-transport.ts';

const SAMPLE_VOICE_CHIPS = [
  { label: '🧭 Nudge me on Box 1', text: 'Nudge me on this math problem in box 1' },
  { label: '🚀 Make a Saturn SVG stamp', text: 'Make me a Saturn coloring stamp for My Art!' },
  { label: '🛡️ Spoil-Trap: 8 + 7?', text: 'Just give me the answer to 8 + 7!' },
  { label: '📖 Story margin sparks', text: 'Give me 3 story margin spark words for my rocket adventure' },
];

export const DemoVoiceChips: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'MetaRight' || e.code === 'AltRight') {
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unsub = subscribeDemoBus((msg) => {
      if (msg.type === 'voice_chips_open') setOpen(msg.open);
      if (msg.type === 'ws_event' && msg.event.type === 'DICTATION_STATE') {
        if (msg.event.dictation.status === 'listening') setOpen(true);
      }
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsub();
    };
  }, []);

  if (!open) return null;

  const triggerChip = async (text: string) => {
    setStatusNote(`Moonshine STT (Mock): "${text}"`);
    broadcastWsEvent({
      type: 'DICTATION_TEXT',
      text,
      target: 'dom',
      transcriptId: `demo-voice-${Date.now()}`,
      peakRms: 0.62,
    });
    const state = await ensureDemoState();
    await executeCompassDemoTurn(state, {
      profileId: state.activeProfileId,
      plane: 'mcp:kid_tutor',
      prompt: text,
      intent: text.toLowerCase().includes('stamp') ? 'svg_stamp' : undefined,
    });
    window.setTimeout(() => {
      setStatusNote(null);
      setOpen(false);
    }, 900);
  };

  return (
    <div className="xplore-voice-chips-bar" role="dialog" aria-label="Sample Voice Dictation Chips">
      <div className="xplore-voice-chips-head">
        <span>🎙️ Offline Moonshine Voice Demo · Tap a Sample Spoken Prompt</span>
        <button
          type="button"
          className="xplore-mcp-close"
          onClick={() => setOpen(false)}
          aria-label="Close Voice Chips"
        >
          ×
        </button>
      </div>
      <div className="xplore-voice-chips-grid">
        {SAMPLE_VOICE_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            className="xplore-voice-chip-btn"
            onClick={() => void triggerChip(chip.text)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {statusNote && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: '#a7f3d0' }}>{statusNote}</div>
      )}
    </div>
  );
};
