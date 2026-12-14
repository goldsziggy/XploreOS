import React, { useEffect, useState } from 'react';
import { uiSfx } from '../utils/sound-fx';

export const StoryWriter: React.FC<{
  initialTitle?: string; initialBody?: string;
  onSave: (title: string, content: string) => Promise<void>;
  onReadAloud: (text: string) => void;
}> = ({ initialTitle = 'THE RED ROCKET', initialBody = 'Once upon a time my rocket flew past the moon!', onSave, onReadAloud }) => {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [activeKeyFlash, setActiveKeyFlash] = useState<'save' | 'undo' | null>(null);
  const [droppedImages, setDroppedImages] = useState<string[]>([]);
  const [speakingWordIdx, setSpeakingWordIdx] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); uiSfx.clickThunk();
        setActiveKeyFlash('save'); onSave(title, `${title}\n\n${body}`);
        setTimeout(() => setActiveKeyFlash(null), 320);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        uiSfx.clickThunk(); setActiveKeyFlash('undo');
        setTimeout(() => setActiveKeyFlash(null), 320);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [title, body, onSave]);

  const triggerReadAloud = () => {
    uiSfx.clickThunk();
    onReadAloud(`${title}. ${body}`);
    const words = body.split(/\s+/);
    words.forEach((_, idx) => setTimeout(() => setSpeakingWordIdx(idx), idx * 360));
    setTimeout(() => setSpeakingWordIdx(null), words.length * 360 + 400);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button
          className={`xploreos-pill-btn ${activeKeyFlash === 'save' ? 'key-depressed' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => { uiSfx.clickThunk(); onSave(title, `${title}\n\n${body}`); }}
        >⌘S SAVE</button>
        <button
          className={`xploreos-pill-btn ${activeKeyFlash === 'undo' ? 'key-depressed' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => uiSfx.clickThunk()}
        >⌘Z UNDO</button>
        <button
          className="xploreos-pill-btn"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={triggerReadAloud}
          style={{ background: 'linear-gradient(180deg,#4AA9FF,#1D74D8)', color: '#fff', borderColor: '#1655A0', marginLeft: 'auto' }}
        >🔊 READ ALOUD</button>
      </div>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const artUrl = e.dataTransfer.getData('text/xploreos-art-url');
          if (artUrl) setDroppedImages((prev) => [...prev, artUrl]);
        }}
        style={{ flex: 1, background: 'repeating-linear-gradient(#FFFDF8, #FFFDF8 34px, #C7DCF2 35px, #C7DCF2 36px)', border: '2px solid #D5B87A', borderRadius: 14, padding: '18px 24px 18px 54px', position: 'relative' }}
      >
        <div style={{ position: 'absolute', left: 38, top: 0, bottom: 0, width: 2, background: '#F29B9B' }} />
        <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 24, fontWeight: 900, color: '#2B1B0E', outline: 'none', marginBottom: 10 }} />
        {speakingWordIdx !== null ? (
          <div style={{ fontSize: 20, lineHeight: '36px', color: '#22170B' }}>
            {body.split(/(\s+)/).map((chunk, i) => {
              const wordOrder = Math.floor(i / 2);
              const isHighlighted = chunk.trim() && wordOrder === speakingWordIdx;
              return <span key={i} style={{ background: isHighlighted ? '#FFE97D' : 'transparent', borderRadius: 6, padding: isHighlighted ? '2px 4px' : 0 }}>{chunk}</span>;
            })}
          </div>
        ) : (
          <textarea value={body} onChange={(e) => setBody(e.target.value)} style={{ width: '100%', minHeight: 160, border: 'none', background: 'transparent', fontSize: 20, lineHeight: '36px', color: '#22170B', outline: 'none', resize: 'none', fontFamily: 'inherit' }} />
        )}
        {droppedImages.length > 0 && (
          <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
            {droppedImages.map((src, idx) => <img key={idx} src={src} alt="Story art" style={{ height: 110, borderRadius: 12, border: '3px solid #D5A243' }} />)}
          </div>
        )}
      </div>
    </div>
  );
};
