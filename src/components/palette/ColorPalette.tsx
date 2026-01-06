"use client";

import { useColorFlowStore } from "@/lib/store/useColorFlowStore";
import { useMemo } from "react";

export default function ColorPalette() {
  const { palette, selectedColorId, setSelectedColor } = useColorFlowStore();

  const sorted = useMemo(() => {
    const completed = palette.filter((c) => c.completed);
    const active = palette.filter((c) => !c.completed);
    return [...active, ...completed];
  }, [palette]);

  return (
    <div className="fixed bottom-0 left-0 right-0 px-4 pb-4">
      <div className="mx-auto max-w-5xl rounded-lg bg-white/80 dark:bg-black/60 backdrop-blur border border-black/10 dark:border-white/10">
        <div className="flex gap-2 overflow-x-auto p-3">
          {sorted.map((c) => {
            const isSelected = selectedColorId === c.id;
            const size = 40;
            const stroke = 4;
            const r = (size - stroke) / 2;
            const circ = 2 * Math.PI * r;
            const dash = Math.max(0.001, Math.min(0.999, c.progress)) * circ;

            return (
              <button
                key={c.id}
                onClick={() => setSelectedColor(c.id)}
                className={[
                  "shrink-0 rounded-full border transition-all",
                  isSelected
                    ? "border-zinc-900 dark:border-zinc-200 ring-2 ring-zinc-400 dark:ring-zinc-600"
                    : "border-black/10 dark:border-white/15",
                ].join(" ")}
                style={{ width: size + 10, height: size + 10 }}
                aria-label={`Color ${c.id + 1}`}
              >
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                  <defs>
                    <linearGradient
                      id={`grad-${c.id}`}
                      x1="0"
                      y1="0"
                      x2="1"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={c.hex} stopOpacity={0.6} />
                      <stop offset="100%" stopColor={c.hex} stopOpacity={1} />
                    </linearGradient>
                  </defs>
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill={`url(#grad-${c.id})`}
                  />
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={stroke}
                    opacity={0.25}
                  />
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${circ - dash}`}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  />
                </svg>
                <div className="grid place-items-center -mt-9">
                  {c.completed ? (
                    <span className="text-[10px] text-white dark:text-black">
                      ✓
                    </span>
                  ) : (
                    <span className="text-[10px] text-white dark:text-black">
                      {c.id + 1}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
