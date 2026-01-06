"use client";

export const PATTERN_BACKGROUND_SPEED = {
  Slow: 20000,
  Normal: 12000,
  Fast: 6000,
} as const;

export type BaseProps = {
  animate?: boolean;
  direction?: "bottom" | "top" | "left" | "right";
  variant?: "big-dot" | "dot" | "grid" | "grid-small";
  size?: "sm" | "md" | "lg";
  mask?: "none" | "ellipse-top" | "ellipse-bottom" | "radial-center";
  speed?: typeof PATTERN_BACKGROUND_SPEED[keyof typeof PATTERN_BACKGROUND_SPEED];
  className?: string;
  children?: React.ReactNode;
};

export default function PatternBackground({
  animate = true,
  direction = "bottom",
  variant = "big-dot",
  size = "md",
  mask = "ellipse-top",
  speed = PATTERN_BACKGROUND_SPEED.Slow,
  className,
  children,
}: BaseProps) {
  // Map Inspira variants to @inspira-ui/plugins utilities:
  // bg-grid, bg-grid-small, bg-dot (see npm package docs)
  const variantClass =
    variant === "grid"
      ? "bg-grid"
      : variant === "grid-small"
      ? "bg-grid-small"
      : "bg-dot"; // big-dot and dot both use bg-dot

  const sizeMap = { sm: "18px", md: "24px", lg: "36px" } as const;
  const distanceMap = { sm: "120px", md: "180px", lg: "240px" } as const;

  const maskClass =
    mask === "ellipse-top"
      ? "mask-ellipse-top"
      : mask === "ellipse-bottom"
      ? "mask-ellipse-bottom"
      : mask === "radial-center"
      ? "mask-radial-center"
      : "";

  const animateClass = animate ? `pattern-animate pattern-animate--${direction}` : "";

  return (
    <div
      className={[
        "fixed inset-0 -z-10 pointer-events-none",
        variantClass,
        animateClass,
        maskClass,
        "opacity-60 dark:opacity-40",
        className || "",
      ].join(" ")}
      style={{
        backgroundSize: sizeMap[size],
        animationDuration: animate ? `${speed}ms` : undefined,
        // used by keyframes in globals.css
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore CSS var
        ["--pattern-scroll-distance" as any]: distanceMap[size],
      }}
    >
      {/* Children are rendered above the pattern */}
      {children ? <div className="relative z-20">{children}</div> : null}
    </div>
  );
}