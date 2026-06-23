'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

type Rect = { left: number; top: number; width: number; height: number };

type Handle =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se';

interface CropOverlayProps {
  /** the image's on-screen position (px, viewport coords) */
  rect: Rect;
  /** crop reported as FRACTIONS 0..1 of the image */
  onConfirm: (crop: Rect) => void;
  onCancel: () => void;
}

const PURPLE = 'var(--et-accent)';
const MIN_SIZE = 24; // minimum crop size in px

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

/**
 * Crop-rectangle editor rendered as a fixed full-viewport overlay over a canvas
 * image. Fully self-contained — all geometry comes via `rect`, results reported
 * back as fractions (0..1) relative to that rect via `onConfirm`.
 */
export default function CropOverlay({ rect, onConfirm, onCancel }: CropOverlayProps) {
  // The crop region in viewport px. Starts as the full image rect.
  const [crop, setCrop] = useState<Rect>(() => ({ ...rect }));

  // Active drag descriptor. Stored in a ref so the window listeners always read
  // the latest values without re-binding.
  const dragRef = useRef<{
    handle: Handle;
    startX: number;
    startY: number;
    startCrop: Rect;
  } | null>(null);

  // If the source rect changes (image moved/zoomed), reset the crop region.
  useEffect(() => {
    setCrop({ ...rect });
  }, [rect.left, rect.top, rect.width, rect.height]);

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const s = drag.startCrop;

      const boundL = rect.left;
      const boundT = rect.top;
      const boundR = rect.left + rect.width;
      const boundB = rect.top + rect.height;

      if (drag.handle === 'move') {
        const left = clamp(s.left + dx, boundL, boundR - s.width);
        const top = clamp(s.top + dy, boundT, boundB - s.height);
        setCrop({ left, top, width: s.width, height: s.height });
        return;
      }

      // Edge positions of the starting crop.
      let left = s.left;
      let top = s.top;
      let right = s.left + s.width;
      let bottom = s.top + s.height;

      const h = drag.handle;

      if (h.includes('w')) {
        left = clamp(s.left + dx, boundL, right - MIN_SIZE);
      }
      if (h.includes('e')) {
        right = clamp(s.left + s.width + dx, left + MIN_SIZE, boundR);
      }
      if (h.includes('n')) {
        top = clamp(s.top + dy, boundT, bottom - MIN_SIZE);
      }
      if (h.includes('s')) {
        bottom = clamp(s.top + s.height + dy, top + MIN_SIZE, boundB);
      }

      setCrop({
        left,
        top,
        width: right - left,
        height: bottom - top,
      });
    },
    [rect.left, rect.top, rect.width, rect.height]
  );

  const onMouseUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [onMouseMove, onMouseUp]);

  const startDrag = (handle: Handle) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const confirm = () => {
    const left = clamp((crop.left - rect.left) / rect.width, 0, 1);
    const top = clamp((crop.top - rect.top) / rect.height, 0, 1);
    const width = clamp(crop.width / rect.width, 0, 1 - left);
    const height = clamp(crop.height / rect.height, 0, 1 - top);
    onConfirm({ left, top, width, height });
  };

  // Eight resize handles: corners + edge midpoints.
  const handles: { key: Handle; cx: number; cy: number; cursor: string }[] = [
    { key: 'nw', cx: 0, cy: 0, cursor: 'nwse-resize' },
    { key: 'n', cx: 0.5, cy: 0, cursor: 'ns-resize' },
    { key: 'ne', cx: 1, cy: 0, cursor: 'nesw-resize' },
    { key: 'e', cx: 1, cy: 0.5, cursor: 'ew-resize' },
    { key: 'se', cx: 1, cy: 1, cursor: 'nwse-resize' },
    { key: 's', cx: 0.5, cy: 1, cursor: 'ns-resize' },
    { key: 'sw', cx: 0, cy: 1, cursor: 'nesw-resize' },
    { key: 'w', cx: 0, cy: 0.5, cursor: 'ew-resize' },
  ];

  const HANDLE = 10;

  // Toolbar floats just above the image rect (clamped to viewport top).
  const toolbarTop = Math.max(8, rect.top - 48);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 300,
        cursor: 'default',
      }}
    >
      {/* Dim layer with a "hole" cut out for the crop region, built from four
          rectangles around the crop so the crop interior stays fully clear. */}
      {(() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 99999;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 99999;
        const dim = 'rgba(0,0,0,.55)';
        return (
          <>
            {/* top */}
            <div style={{ position: 'fixed', left: 0, top: 0, width: vw, height: crop.top, background: dim }} />
            {/* bottom */}
            <div style={{ position: 'fixed', left: 0, top: crop.top + crop.height, width: vw, height: Math.max(0, vh - (crop.top + crop.height)), background: dim }} />
            {/* left */}
            <div style={{ position: 'fixed', left: 0, top: crop.top, width: crop.left, height: crop.height, background: dim }} />
            {/* right */}
            <div style={{ position: 'fixed', left: crop.left + crop.width, top: crop.top, width: Math.max(0, vw - (crop.left + crop.width)), height: crop.height, background: dim }} />
          </>
        );
      })()}

      {/* Crop region: draggable body + border */}
      <div
        onMouseDown={startDrag('move')}
        style={{
          position: 'fixed',
          left: crop.left,
          top: crop.top,
          width: crop.width,
          height: crop.height,
          border: `1.5px solid ${PURPLE}`,
          boxSizing: 'border-box',
          cursor: 'move',
          // subtle thirds-grid for composition feel
          backgroundImage:
            'linear-gradient(rgba(var(--et-ink-rgb),.18) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--et-ink-rgb),.18) 1px, transparent 1px)',
          backgroundSize: `${crop.width / 3}px ${crop.height / 3}px`,
        }}
      >
        {handles.map((hh) => (
          <div
            key={hh.key}
            onMouseDown={startDrag(hh.key)}
            style={{
              position: 'absolute',
              left: hh.cx * crop.width - HANDLE / 2,
              top: hh.cy * crop.height - HANDLE / 2,
              width: HANDLE,
              height: HANDLE,
              background: '#fff',
              border: `1.5px solid ${PURPLE}`,
              borderRadius: 2,
              boxShadow: '0 1px 3px rgba(0,0,0,.4)',
              cursor: hh.cursor,
            }}
          />
        ))}
      </div>

      {/* Floating toolbar */}
      <div
        style={{
          position: 'fixed',
          left: clamp(rect.left, 8, (typeof window !== 'undefined' ? window.innerWidth : 9999) - 220),
          top: toolbarTop,
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          padding: '8px 10px',
          background: 'var(--et-surface)',
          border: '1px solid rgba(var(--et-ink-rgb),.1)',
          borderRadius: 10,
          boxShadow: '0 6px 24px rgba(0,0,0,.5)',
        }}
      >
        <button
          onClick={onCancel}
          style={{
            padding: '6px 14px',
            fontSize: 13,
            color: '#cfcfe6',
            background: 'transparent',
            border: '1px solid rgba(var(--et-ink-rgb),.18)',
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          取消
        </button>
        <button
          onClick={confirm}
          style={{
            padding: '6px 14px',
            fontSize: 13,
            fontWeight: 600,
            color: '#fff',
            background: PURPLE,
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          确认裁剪
        </button>
      </div>
    </div>
  );
}
