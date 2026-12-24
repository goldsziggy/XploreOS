import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MCP_CALLOUT_REGISTRY,
  type McpCalloutDescriptor,
  type McpCalloutId,
} from '@xploreos/shared';
import { postDemoBus, subscribeDemoBus } from '../engine/demo-bus.ts';
import './mcp-callout.css';

interface AnchoredSpot {
  id: McpCalloutId;
  descriptor: McpCalloutDescriptor;
  rect: { top: number; left: number; width: number; height: number };
  element: HTMLElement;
}

interface McpDemoCalloutOverlayProps {
  surface: 'kid' | 'parent';
}

function isKnownCalloutId(raw: string | null): raw is McpCalloutId {
  return Boolean(raw && Object.prototype.hasOwnProperty.call(MCP_CALLOUT_REGISTRY, raw));
}

export const McpDemoCalloutOverlay: React.FC<McpDemoCalloutOverlayProps> = ({ surface }) => {
  const [enabled, setEnabled] = useState<boolean>(true);
  const [spots, setSpots] = useState<AnchoredSpot[]>([]);
  const [openId, setOpenId] = useState<McpCalloutId | null>(null);
  const [pinnedId, setPinnedId] = useState<McpCalloutId | null>(null);
  const lastReportedKeyRef = useRef<string>('');

  const scanSpots = useCallback(() => {
    if (typeof document === 'undefined') return;
    const nodes = document.querySelectorAll<HTMLElement>('[data-mcp-callout]');
    const found: AnchoredSpot[] = [];
    const seen = new Set<McpCalloutId>();

    nodes.forEach((el) => {
      const id = el.getAttribute('data-mcp-callout');
      if (!isKnownCalloutId(id) || seen.has(id)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 6 || rect.height < 6) return;
      if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
        return;
      }
      // Skip beacons occluded behind a foreground MacWindow or modal sheet
      const cx = Math.max(0, Math.min(window.innerWidth - 1, rect.left + rect.width / 2));
      const cy = Math.max(0, Math.min(window.innerHeight - 1, rect.top + rect.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      if (
        hit &&
        !el.contains(hit) &&
        !hit.contains(el) &&
        !hit.closest('.xplore-mcp-callout-layer')
      ) {
        return;
      }
      seen.add(id);
      found.push({
        id,
        descriptor: MCP_CALLOUT_REGISTRY[id],
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        element: el,
      });
    });

    setSpots(found);

    const key = found.map((f) => f.id).sort().join(',');
    if (key !== lastReportedKeyRef.current) {
      lastReportedKeyRef.current = key;
      postDemoBus({
        type: 'callout_spots',
        surface,
        spotIds: found.map((f) => f.id),
        ts: Date.now(),
      });
    }
  }, [surface]);

  useEffect(() => {
    scanSpots();
    const obs = new MutationObserver(() => scanSpots());
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-mcp-callout', 'class', 'style'] });
    const onLayout = () => scanSpots();
    window.addEventListener('resize', onLayout, { passive: true });
    window.addEventListener('scroll', onLayout, { passive: true, capture: true });
    const timer = window.setInterval(scanSpots, 900);
    return () => {
      obs.disconnect();
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('scroll', onLayout, true);
      window.clearInterval(timer);
    };
  }, [scanSpots]);

  useEffect(() => {
    return subscribeDemoBus((msg) => {
      if (msg.type === 'callout_toggle') {
        setEnabled(msg.enabled);
        if (!msg.enabled) {
          setOpenId(null);
          setPinnedId(null);
        }
      } else if (msg.type === 'callout_focus') {
        if (msg.surface === 'all' || msg.surface === surface) {
          setOpenId(msg.calloutId);
          setPinnedId(msg.calloutId);
        } else {
          setOpenId(null);
          setPinnedId(null);
        }
      } else if (msg.type === 'callout_trigger' && msg.surface === surface) {
        const target = document.querySelector<HTMLElement>(`[data-mcp-callout="${msg.calloutId}"]`);
        target?.click();
      }
    });
  }, [surface]);

  const activeSpot = useMemo(
    () => spots.find((s) => s.id === (pinnedId ?? openId)) ?? null,
    [spots, pinnedId, openId]
  );

  const handleTryAction = useCallback((spot: AnchoredSpot) => {
    spot.element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    spot.element.focus?.();
    spot.element.click();
    setPinnedId(null);
    setOpenId(null);
  }, []);

  if (!enabled || spots.length === 0) return null;

  const popoverStyle = (() => {
    if (!activeSpot) return undefined;
    const popW = Math.min(316, window.innerWidth - 24);
    const preferredLeft = activeSpot.rect.left + activeSpot.rect.width + 12;
    const left =
      preferredLeft + popW > window.innerWidth - 12
        ? Math.max(12, activeSpot.rect.left - popW - 12)
        : Math.max(12, preferredLeft);
    const preferredTop = activeSpot.rect.top;
    const top = Math.max(12, Math.min(window.innerHeight - 280, preferredTop));
    return { left, top, width: popW } as React.CSSProperties;
  })();

  return (
    <div className="xplore-mcp-callout-layer" aria-label="MCP Architecture Callouts">
      {spots.map((spot) => {
        const isParent = spot.descriptor.plane === 'mcp:parent_store';
        const isFocused = activeSpot?.id === spot.id;
        const dotLeft = Math.min(window.innerWidth - 26, spot.rect.left + spot.rect.width - 6);
        const dotTop = Math.max(6, spot.rect.top - 8);
        return (
          <button
            key={spot.id}
            type="button"
            className={`xplore-mcp-beacon ${isParent ? 'is-parent' : 'is-kid'} ${isFocused ? 'is-focused' : ''}`}
            style={{ left: dotLeft, top: dotTop }}
            aria-label={`MCP info: ${spot.descriptor.title}`}
            title={`MCP: ${spot.descriptor.title}`}
            onMouseEnter={() => {
              if (!pinnedId) setOpenId(spot.id);
            }}
            onMouseLeave={() => {
              if (!pinnedId) setOpenId((cur) => (cur === spot.id ? null : cur));
            }}
            onClick={(e) => {
              e.stopPropagation();
              setPinnedId((cur) => (cur === spot.id ? null : spot.id));
              setOpenId(spot.id);
            }}
          >
            <span className="xplore-mcp-beacon-pulse" />
            <span className="xplore-mcp-beacon-q">?</span>
          </button>
        );
      })}

      {activeSpot && popoverStyle && (
        <div
          className={`xplore-mcp-popover ${
            activeSpot.descriptor.plane === 'mcp:parent_store' ? 'is-parent' : 'is-kid'
          }`}
          style={popoverStyle}
          role="dialog"
          aria-label={activeSpot.descriptor.title}
        >
          <div className="xplore-mcp-popover-head">
            <span className="xplore-mcp-plane-badge">{activeSpot.descriptor.plane}</span>
            <button
              type="button"
              className="xplore-mcp-close"
              aria-label="Close MCP popover"
              onClick={() => {
                setPinnedId(null);
                setOpenId(null);
              }}
            >
              ×
            </button>
          </div>
          <h4 className="xplore-mcp-title">{activeSpot.descriptor.title}</h4>
          <div className="xplore-mcp-tools">
            {activeSpot.descriptor.tools.map((tool) => (
              <code key={tool} className="xplore-mcp-tool-chip">
                {tool}
              </code>
            ))}
          </div>
          <div className="xplore-mcp-section">
            <div className="xplore-mcp-label">What Happens If You Click Right Now</div>
            <p className="xplore-mcp-copy">{activeSpot.descriptor.demoActionSummary}</p>
          </div>
          <div className="xplore-mcp-section">
            <div className="xplore-mcp-label">How GrokBot Drives It on Real Hardware</div>
            <p className="xplore-mcp-copy">{activeSpot.descriptor.hardwareBehavior}</p>
          </div>
          <button
            type="button"
            className="xplore-mcp-try-btn"
            onClick={() => handleTryAction(activeSpot)}
          >
            Try This MCP Action →
          </button>
        </div>
      )}
    </div>
  );
};
