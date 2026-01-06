import { create } from "zustand";

export type ColorItem = {
    id: number;
    hex: string;
    label?: string;
    progress: number; // 0..1
    completed: boolean;
};

export type PathMeta = {
    id: string; // "c-<colorId>-p-<pathIndex>"
    colorId: number;
    area: number;
    centroid: { x: number; y: number };
    filled: boolean;
    d: string;
};

type SVGMap = {
    viewBox: string;
    paths: PathMeta[];
    svgString: string;
};

type StoreState = {
    palette: ColorItem[];
    selectedColorId: number | null;
    paths: Record<string, PathMeta>;
    svgMap: SVGMap | null;
    isComplete: boolean;

    setPalette: (items: ColorItem[]) => void;
    setSelectedColor: (id: number | null) => void;
    setSVGMap: (map: SVGMap) => void;
    markFilled: (pathId: string, filled?: boolean) => void;
    recomputeProgress: () => void;
    reset: () => void;
    hydrate: () => void;
};

const STORAGE_KEY = "colorflow_state_v1";

export const useColorFlowStore = create<StoreState>((set, get) => ({
    palette: [],
    selectedColorId: null,
    paths: {},
    svgMap: null,
    isComplete: false,

    setPalette: (items) =>
      set(() => {
        const seen = new Set<number>();
        const unique = items.filter((c) => {
          if (seen.has(c.id)) return false;
          seen.add(c.id);
          return true;
        });
        return { palette: unique };
      }),
    setSelectedColor: (id) => set({ selectedColorId: id }),

    setSVGMap: (map) =>
        set(() => {
            const nextPaths: Record<string, PathMeta> = {};
            map.paths.forEach((p) => {
                nextPaths[p.id] = { ...p };
            });
            return { svgMap: map, paths: nextPaths };
        }),

    markFilled: (pathId, filled = true) =>
        set((state) => {
            const path = state.paths[pathId];
            if (!path) return {};
            const nextPaths = { ...state.paths, [pathId]: { ...path, filled } };
            return { paths: nextPaths };
        }),

    recomputeProgress: () =>
        set((state) => {
            const paintable = Object.values(state.paths).filter((p) => p.colorId >= 0);
            const total = paintable.length;
            const filledCount = paintable.filter((p) => p.filled).length;
            const isComplete = total > 0 && filledCount === total;

            const countsByColor: Record<number, { total: number; filled: number }> = {};
            paintable.forEach((p) => {
                countsByColor[p.colorId] ??= { total: 0, filled: 0 };
                countsByColor[p.colorId].total += 1;
                if (p.filled) countsByColor[p.colorId].filled += 1;
            });

            const nextPalette = state.palette.map((c) => {
                const stats = countsByColor[c.id] ?? { total: 0, filled: 0 };
                const progress = stats.total ? stats.filled / stats.total : 0;
                const completed = progress === 1;
                return { ...c, progress, completed };
            });

            return { palette: nextPalette, isComplete };
        }),

    reset: () =>
        set({
            palette: [],
            selectedColorId: null,
            paths: {},
            svgMap: null,
            isComplete: false,
        }),

    hydrate: () => {
        if (typeof window === "undefined") return;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            set(parsed);
        } catch {
            // ignore
        }
    },
}));

if (typeof window !== "undefined") {
    useColorFlowStore.subscribe((state) => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // ignore
        }
    });
}