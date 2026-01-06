"use client";

import { useEffect, useRef, useState } from "react";
import { useImageWorker } from "../../../lib/workers/useImageWorker";
import { useColorFlowStore } from "../../../lib/store/useColorFlowStore";
import PatternBackground, { PATTERN_BACKGROUND_SPEED } from "../inspira/PatternBackground";
import SleekCursor from "../inspira/SleekCursor";
import ColorCanvas from "../canvas/ColorCanvas";
import ColorPalette from "../palette/ColorPalette";

export default function LandingPage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [k, setK] = useState(24);
  const { ready, processImage, isProcessing, lastError } = useImageWorker();
  const { setSVGMap, setPalette, hydrate } = useColorFlowStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  async function handleFile(file: File) {
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    const res = await processImage(imgData, k);
    const { payload } = res;
    const map = {
      viewBox: payload.viewBox,
      paths: payload.paths.map((p) => ({
        id: p.id,
        colorId: p.colorId,
        area: p.area,
        centroid: p.centroid,
        filled: false,
        d: p.d,
      })),
      svgString: payload.svgString,
    };
    setSVGMap(map);
    setPalette(
      payload.palette.map((c) => ({ ...c, progress: 0, completed: false }))
    );
  }

  return (
    <main className="relative min-h-dvh">
      {/* Inspira Background + Cursor */}
      <PatternBackground
        className="flex h-144 w-full items-center justify-center"
        animate
        direction="bottom"
        variant="big-dot"
        size="md"
        mask="ellipse-top"
        speed={PATTERN_BACKGROUND_SPEED.Slow}
      >
        <p className="relative z-20 bg-linear-to-b from-neutral-200 to-neutral-500 bg-clip-text py-8 text-4xl font-bold text-transparent sm:text-5xl">
          Pattern Background
        </p>
      </PatternBackground>
      <SleekCursor />

      <section className="px-6 py-10 mx-auto max-w-6xl">
        {/* Hero */}
        <header className="mb-8">
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-reveal">
            Color Flow
          </h1>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            Convert images into tranquil, interactive color-by-number puzzles.
          </p>
        </header>

        {/* Controls + Gallery + Upload */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          <div className="md:col-span-2 rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/60 backdrop-blur">
            <div className="p-4 flex items-center justify-between">
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                Preset Gallery
              </span>
              <div className="flex items-center gap-3">
                <label className="text-sm">Colors (K)</label>
                <input
                  type="range"
                  min={10}
                  max={80}
                  value={k}
                  onChange={(e) => setK(parseInt(e.target.value, 10))}
                />
                <span className="text-sm tabular-nums">{k}</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 p-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <button
                  key={i}
                  className="aspect-square rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:ring-2 ring-zinc-400 dark:ring-zinc-600 transition"
                  onClick={() => fileRef.current?.click()}
                  aria-label={`Preset ${i}`}
                />
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/60 backdrop-blur p-4">
            <span className="text-sm text-zinc-600 dark:text-zinc-400 block mb-3">
              Custom Upload
            </span>
            <div className="flex flex-col gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
              <button
                className="rounded-md bg-zinc-900 text-white dark:bg-zinc-200 dark:text-black px-3 py-2 hover:opacity-90 transition"
                onClick={() => fileRef.current?.click()}
                disabled={!ready || isProcessing}
              >
                {isProcessing ? "Processing..." : ready ? "Upload image" : "Loading engine..."}
              </button>
              {lastError && (
                <p className="text-xs text-red-600">Error: {lastError}</p>
              )}
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Tip: Use lighter images for smoother segmentation.
              </p>
            </div>
          </div>
        </div>

        {/* Canvas */}
        <div className="relative rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/60 backdrop-blur h-[65vh]">
          <ColorCanvas className="h-[65vh]" />
          {isProcessing && (
            <div className="absolute inset-0 grid place-items-center bg-black/10 dark:bg-white/5 backdrop-blur-sm">
              <div className="flex items-center gap-3 text-zinc-700 dark:text-zinc-300">
                <span
                  className="inline-block w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin"
                  aria-hidden="true"
                />
                <span>Processing image...</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Bottom palette bar */}
      <ColorPalette />
    </main>
  );
}

async function createImageBitmap(file: File): Promise<ImageBitmap> {
  const blobURL = URL.createObjectURL(file);
  const img = document.createElement("img");
  img.src = blobURL;
  await new Promise((res) => (img.onload = res));
  const bitmap = await (window as any).createImageBitmap(img);
  URL.revokeObjectURL(blobURL);
  return bitmap;
}
