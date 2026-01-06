"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useColorFlowStore } from "../../../lib/store/useColorFlowStore";

type Props = { className?: string };

export default function ColorCanvas({ className }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number } | null>(
    null
  );
  const [hoveredPathId, setHoveredPathId] = useState<string | null>(null);

  const {
    svgMap,
    paths,
    selectedColorId,
    markFilled,
    recomputeProgress,
    isComplete,
    palette,
  } = useColorFlowStore();

  useEffect(() => {
    recomputeProgress();
  }, [paths, recomputeProgress]);

  const pathList = useMemo(() => Object.values(paths), [paths]);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.001);
    const next = Math.min(8, Math.max(0.4, scale * factor));
    setScale(next);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    setIsPanning(true);
    setPanStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
    (e.target as Element).setPointerCapture?.((e as any).pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!isPanning || !panStart) return;
    setOffset({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
  };
  const onPointerUp = () => {
    setIsPanning(false);
    setPanStart(null);
  };

  const onPathClick = (pathId: string, colorId: number) => {
    if (selectedColorId == null || selectedColorId !== colorId) return;
    markFilled(pathId, true);
  };

  const areaThreshold = 80;
  const transform = `translate(${offset.x}, ${offset.y}) scale(${scale})`;

  return (
    <div
      className={[
        "relative w-full h-full overflow-hidden rounded-lg",
        className,
      ].join(" ")}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {svgMap ? (
        <svg
          ref={svgRef}
          className={`w-full h-full select-none transition-colors`}
          viewBox={svgMap.viewBox}
        >
          <g
            transform={transform}
            style={{ transition: "transform 160ms ease-out" }}
          >
            <defs>
              <pattern
                id="hint-pattern"
                patternUnits="userSpaceOnUse"
                width="6"
                height="6"
              >
                <rect width="6" height="6" fill="rgba(127,127,127,0.15)" />
                <path
                  d="M0 0 L6 6 M6 0 L0 6"
                  stroke="rgba(127,127,127,0.25)"
                  strokeWidth={0.5}
                />
              </pattern>
              {palette.map((c) => (
                <linearGradient
                  id={`fill-${c.id}`}
                  key={c.id}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                >
                  <stop offset="0%" stopColor={c.hex} stopOpacity={1} />
                  <stop offset="100%" stopColor={c.hex} stopOpacity={1} />
                </linearGradient>
              ))}
            </defs>

            {pathList.map((p) => {
              const filled = p.filled;
              const isSelected = selectedColorId === p.colorId;
              const isOverlay =
                p.colorId < 0 || p.id.startsWith("gap-") || p.id.startsWith("frame-");
              const shouldHint = isSelected && !filled; // highlight instantly on select

              return (
                <g key={p.id}>
                  <path
                    id={p.id}
                    d={p.d}
                    fill={
                      isOverlay
                        ? "none"
                        : filled
                        ? `url(#fill-${p.colorId})`
                        : shouldHint
                        ? "url(#hint-pattern)"
                        : "none"
                    }
                    stroke="currentColor"
                    strokeWidth={isOverlay ? 0.6 : 0.8}
                    style={{
                      opacity: isOverlay ? 0.8 : 0.7,
                      pointerEvents: isOverlay ? "none" : isSelected ? "all" : "none",
                      cursor: isSelected ? "pointer" : "default",
                    }}
                    onMouseEnter={isOverlay ? undefined : () => setHoveredPathId(p.id)}
                    onMouseLeave={isOverlay ? undefined : () => setHoveredPathId(null)}
                    onClick={isOverlay ? undefined : () => onPathClick(p.id, p.colorId)}
                  />
                  {!isComplete && p.area >= areaThreshold && !isOverlay && (
                    <text
                      x={p.centroid.x}
                      y={p.centroid.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fill="currentColor"
                      opacity={0.55}
                      style={{ pointerEvents: "none" }}
                    >
                      {p.colorId + 1}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      ) : (
        <div className="grid place-items-center w-full h-full text-zinc-500">
          <p className="text-reveal">Upload an image to begin your flow.</p>
        </div>
      )}
    </div>
  );
}
