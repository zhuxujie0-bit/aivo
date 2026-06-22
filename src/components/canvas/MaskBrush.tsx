'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

type Rect = { left: number; top: number; width: number; height: number };

interface MaskBrushProps {
  /** image on-screen position (px, viewport coords) */
  rect: Rect;
  /** source image natural pixel width (output mask resolution) */
  naturalWidth: number;
  /** source image natural pixel height */
  naturalHeight: number;
  /** PNG mask at naturalWidth×naturalHeight: white where painted, black elsewhere */
  onConfirm: (maskBlob: Blob) => void;
  onCancel: () => void;
}

const PURPLE = 'var(--et-accent)';
const PAINT_RGBA = 'rgba(var(--et-accent-rgb),1)'; // opaque on overlay; overlay element is alpha'd via CSS opacity

/**
 * Brush-mask painter rendered as a fixed overlay covering a canvas image.
 * The user paints a region (shown as semi-transparent purple); on confirm we
 * export a black/white PNG mask at the source image's natural resolution.
 * Self-contained — no page/canvas state, everything via props.
 */
export default function MaskBrush({
  rect,
  naturalWidth,
  naturalHeight,
  onConfirm,
  onCancel,
}: MaskBrushProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [brushSize, setBrushSize] = useState(48);
  const [erasing, setErasing] = useState(false);
  const [hasPaint, setHasPaint] = useState(false);

  // Mutable drawing state kept in refs so window listeners read fresh values.
  const paintingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const brushRef = useRef(brushSize);
  const eraseRef = useRef(erasing);

  useEffect(() => {
    brushRef.current = brushSize;
  }, [brushSize]);
  useEffect(() => {
    eraseRef.current = erasing;
  }, [erasing]);

  // The drawing canvas internal resolution == rect px (1:1 with screen for
  // smooth painting). We scale rect → natural only at export time.
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));

  // Convert a viewport point to canvas-local coords.
  const toLocal = (clientX: number, clientY: number) => ({
    x: clientX - rect.left,
    y: clientY - rect.top,
  });

  const drawStroke = useCallback(
    (from: { x: number; y: number } | null, to: { x: number; y: number }) => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      const size = brushRef.current;
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (eraseRef.current) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = PAINT_RGBA;
        ctx.fillStyle = PAINT_RGBA;
      }

      // dot at the target (covers single clicks)
      ctx.beginPath();
      ctx.arc(to.x, to.y, size / 2, 0, Math.PI * 2);
      ctx.fill();

      // connect from previous point for continuous strokes
      if (from) {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
    []
  );

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    paintingRef.current = true;
    const p = toLocal(e.clientX, e.clientY);
    lastPtRef.current = p;
    drawStroke(null, p);
    setHasPaint(true);
  };

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!paintingRef.current) return;
      const p = toLocal(e.clientX, e.clientY);
      drawStroke(lastPtRef.current, p);
      lastPtRef.current = p;
    },
    [drawStroke, rect.left, rect.top]
  );

  const onMouseUp = useCallback(() => {
    paintingRef.current = false;
    lastPtRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [onMouseMove, onMouseUp]);

  const clearAll = () => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, cvs.width, cvs.height);
    setHasPaint(false);
  };

  const confirm = () => {
    const src = canvasRef.current;
    if (!src) return;

    // Build a black/white mask at natural resolution.
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(naturalWidth));
    out.height = Math.max(1, Math.round(naturalHeight));
    const octx = out.getContext('2d');
    if (!octx) return;

    // black background
    octx.fillStyle = '#000';
    octx.fillRect(0, 0, out.width, out.height);

    // Read painted alpha from the source overlay, paint white where painted.
    const sctx = src.getContext('2d');
    if (!sctx) return;
    const srcData = sctx.getImageData(0, 0, src.width, src.height);

    // Create a white/transparent layer at source size, then scale to natural.
    const tmp = document.createElement('canvas');
    tmp.width = src.width;
    tmp.height = src.height;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    const whiteData = tctx.createImageData(src.width, src.height);
    const sp = srcData.data;
    const wp = whiteData.data;
    for (let i = 0; i < sp.length; i += 4) {
      if (sp[i + 3] > 10) {
        // painted pixel → opaque white
        wp[i] = 255;
        wp[i + 1] = 255;
        wp[i + 2] = 255;
        wp[i + 3] = 255;
      }
    }
    tctx.putImageData(whiteData, 0, 0);

    // Scale the white layer up to natural resolution onto the black bg.
    octx.imageSmoothingEnabled = true;
    octx.drawImage(tmp, 0, 0, src.width, src.height, 0, 0, out.width, out.height);

    out.toBlob((blob) => {
      if (blob) onConfirm(blob);
    }, 'image/png');
  };

  // Toolbar floats below the rect (clamped into viewport).
  const vw = typeof window !== 'undefined' ? window.innerWidth : 9999;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 9999;
  const toolbarTop = Math.min(rect.top + rect.height + 10, vh - 56);
  const toolbarLeft = clampNum(rect.left, 8, vw - 380);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
      {/* Dim everything except the image region so focus is on the paint area. */}
      {(() => {
        const dim = 'rgba(0,0,0,.45)';
        return (
          <>
            <div style={{ position: 'fixed', left: 0, top: 0, width: vw, height: Math.max(0, rect.top), background: dim }} />
            <div style={{ position: 'fixed', left: 0, top: rect.top + rect.height, width: vw, height: Math.max(0, vh - (rect.top + rect.height)), background: dim }} />
            <div style={{ position: 'fixed', left: 0, top: rect.top, width: Math.max(0, rect.left), height: rect.height, background: dim }} />
            <div style={{ position: 'fixed', left: rect.left + rect.width, top: rect.top, width: Math.max(0, vw - (rect.left + rect.width)), height: rect.height, background: dim }} />
          </>
        );
      })()}

      {/* Paint canvas exactly over the image */}
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        onMouseDown={onMouseDown}
        style={{
          position: 'fixed',
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          opacity: 0.45, // painted purple shows as semi-transparent marker
          border: `1.5px solid ${PURPLE}`,
          boxSizing: 'border-box',
          cursor: 'crosshair',
          touchAction: 'none',
        }}
      />

      {/* Floating toolbar */}
      <div
        style={{
          position: 'fixed',
          left: toolbarLeft,
          top: toolbarTop,
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          padding: '8px 12px',
          background: 'var(--et-surface)',
          border: '1px solid rgba(var(--et-ink-rgb),.1)',
          borderRadius: 10,
          boxShadow: '0 6px 24px rgba(0,0,0,.5)',
          maxWidth: 'calc(100vw - 16px)',
          flexWrap: 'wrap',
        }}
      >
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cfcfe6' }}>
          笔刷
          <input
            type="range"
            min={10}
            max={120}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            style={{ width: 90, accentColor: PURPLE }}
          />
          <span style={{ width: 30, textAlign: 'right', color: '#9a9ab8' }}>{brushSize}</span>
        </label>

        <button
          onClick={() => setErasing((v) => !v)}
          style={{
            padding: '6px 12px',
            fontSize: 13,
            color: erasing ? '#fff' : '#cfcfe6',
            background: erasing ? PURPLE : 'transparent',
            border: `1px solid ${erasing ? PURPLE : 'rgba(var(--et-ink-rgb),.18)'}`,
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          橡皮
        </button>

        <button
          onClick={clearAll}
          style={{
            padding: '6px 12px',
            fontSize: 13,
            color: '#cfcfe6',
            background: 'transparent',
            border: '1px solid rgba(var(--et-ink-rgb),.18)',
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          清空
        </button>

        <div style={{ width: 1, height: 22, background: 'rgba(var(--et-ink-rgb),.12)' }} />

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
          disabled={!hasPaint}
          style={{
            padding: '6px 14px',
            fontSize: 13,
            fontWeight: 600,
            color: '#fff',
            background: hasPaint ? PURPLE : 'rgba(var(--et-accent-rgb),.4)',
            border: 'none',
            borderRadius: 8,
            cursor: hasPaint ? 'pointer' : 'not-allowed',
          }}
        >
          确认重绘
        </button>
      </div>
    </div>
  );
}

function clampNum(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
