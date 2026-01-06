"use client";

import { useEffect, useRef } from "react";

export default function SleekCursor() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<{ x: number; y: number; t: number }[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const prefersReduced =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return () => {
        window.removeEventListener("resize", resize);
      };
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      pointsRef.current.push({ x, y, t: performance.now() });
      if (pointsRef.current.length > 60) pointsRef.current.shift();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const draw = () => {
      const pts = pointsRef.current;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (pts.length >= 2) {
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";

        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        grad.addColorStop(0, "rgba(99,102,241,0.9)"); // indigo-500
        grad.addColorStop(1, "rgba(167,139,250,0.9)"); // violet-400
        ctx.strokeStyle = grad;

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const mx = (p0.x + p1.x) / 2;
          const my = (p0.y + p1.y) / 2;
          ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
        }
        ctx.stroke();

        const now = performance.now();
        pointsRef.current = pts.filter((p) => now - p.t < 350);
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="sleek-cursor fixed inset-0 -z-0 pointer-events-none"
    />
  );
}