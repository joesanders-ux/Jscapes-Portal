"use client";
import { useRef, useState } from "react";

const W = 800;
const H = 280;

/**
 * A box to sign in with a finger, stylus or mouse. The drawing is sent with the form as a PNG in a hidden field named
 * `name` (empty until something has been drawn). "Clear" starts again. The picture is always 800 x 280 whatever size
 * the box is shown at, so a signature looks the same everywhere it is displayed.
 */
export function SignaturePad({ name, label }: { name: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  // Pointer position in the picture's own pixels (the box on screen is smaller or larger than 800 x 280).
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };
  const pen = (c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d");
    if (ctx) { ctx.lineWidth = 4.5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#282D30"; }
    return ctx;
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = pen(e.currentTarget);
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.01, p.y + 0.01); // a tap leaves a dot
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = pen(e.currentTarget);
    if (!ctx) return;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    if (hidden.current) hidden.current.value = e.currentTarget.toDataURL("image/png");
    setSigned(true);
  };
  const clear = () => {
    const c = canvas.current;
    c?.getContext("2d")?.clearRect(0, 0, W, H);
    if (hidden.current) hidden.current.value = "";
    setSigned(false);
  };

  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <canvas
        ref={canvas}
        width={W}
        height={H}
        role="img"
        aria-label={`${label}: draw your signature here`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ touchAction: "none", aspectRatio: `${W} / ${H}` }}
        className="w-full cursor-crosshair rounded border border-line bg-white"
      />
      <input ref={hidden} type="hidden" name={name} />
      <div className="flex items-center gap-3 text-sm text-ink-muted">
        <button type="button" onClick={clear} className="btn-sm">Clear</button>
        <span>{signed ? "Signed." : "Sign in the box above."}</span>
      </div>
    </div>
  );
}
