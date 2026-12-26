import type { WatchCandidate } from "@/components/WatchSymbolSearch";
import type { Plot } from "@/components/MarketBoard";
import type { EventEvidence, EventHorizon } from "./eventHorizon";
import type { PositionTrade } from "./positionLedger";

export const decisionAreaTitle = "决策区";
export type MarketAnchor = { time: number; price: number; offset?: number };
export type MarketDrawing =
  | { id: string; kind: "text"; anchor: MarketAnchor; text: string; fontSize?: number; color?: string }
  | { id: string; kind: "line" | "ray"; start: MarketAnchor; end: MarketAnchor }
  | { id: string; kind: "fib"; start: MarketAnchor; end: MarketAnchor };
export type DecisionMarket = WatchCandidate & {
  collapsed?: boolean;
  period?: string;
  movingAverages?: number[];
  chartHeight?: number;
  drawings?: Record<string, MarketDrawing[]>;
};
export type DecisionAiContextSelection = {
  includePosition?: boolean;
  includeDecisionNote?: boolean;
  includeChartDrawings?: boolean;
  includeEventHorizon?: boolean;
  includeReflection?: boolean;
  includeDiscipline?: boolean;
  excludedSymbols?: string[];
  excludedEventBranches?: string[];
};

export type Decision = {
  id: string;
  title: string;
  createdAt: number;
  sortOrder?: number;
  completedAt?: number;
  marketSnapshot?: {
    capturedAt: number;
    markets: Record<string, { period: string; plot: Plot; quote?: { price: number | null; change_pct: number | null } }>;
    positionQuote?: { symbol: string; price: number; change: number | null };
  };
  notes: { decision: string };
  images: Record<string, string>;
  split?: { decision: number };
  panelHeight?: number;
  aiPanelHeight?: number;
  aiModeChoice?: "auto" | "direct" | "agent";
  aiMessages?: { role: "user" | "assistant"; content: string; createdAt?: number; executionMode?: "direct" | "agent"; partial?: boolean }[];
  aiContextSelection?: DecisionAiContextSelection;
  decisionAreaTitle?: string;
  markets?: DecisionMarket[];
  eventHorizon?: EventHorizon;
  calendarEvents?: { id: string; date: string; time: string; title: string; priority: "highest" | "high" | "medium" | "low"; notes: string }[];
  positionTrades?: PositionTrade[];
  positionMarket?: Pick<WatchCandidate, "symbol" | "name">;
  positionPlansHeight?: number;
  positionLedgerVersion?: 2;
  positionLedgerWidths?: { trades?: number[]; compactTrades?: number[]; summary?: number[] };
  positionLedgerRowHeights?: Record<string, number>;
  eventHorizonPanelHeight?: number;
  eventHorizonMapWidth?: number;
  eventHorizonContentHeights?: Record<string, number>;
};

export function newDecision(number: number, id = crypto.randomUUID()): Decision {
  return {
    id, title: "决策 " + number, createdAt: Date.now(),
    notes: { decision: "" }, images: {},
  };
}

export function openDecisions(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bb-investment-workspace", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("decisions", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export function listDecisions(db: IDBDatabase): Promise<Decision[]> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("decisions", "readwrite");
    const store = transaction.objectStore("decisions");
    const request = store.getAll();
    let decisions: Decision[] = [];
    request.onsuccess = () => {
      const stored = request.result as (Omit<Decision, "notes"> & { notes: { decision?: string; market?: string; news?: string }; positionPlans?: unknown; positionPlansColumnWidths?: unknown })[];
      decisions = stored.map(decision => {
        const { positionPlans, positionPlansColumnWidths, ...current } = decision;
        const { market, news, ...notes } = decision.notes;
        const resetTrades = current.positionLedgerVersion !== 2 && (current.positionTrades !== undefined || current.positionMarket !== undefined);
        if (resetTrades) {
          delete current.positionTrades;
          delete current.positionMarket;
          current.positionLedgerVersion = 2;
        }
        const images = { ...decision.images };
        for (const id of Object.keys(images)) {
          const link = "attachment:" + id;
          if ((news?.includes(link) || market?.includes(link)) && !notes.decision?.includes(link)) delete images[id];
        }
        const migrated = { ...current, notes: { ...notes, decision: notes.decision ?? "" }, images } as Decision;
        if (resetTrades || Object.hasOwn(decision, "positionPlans") || Object.hasOwn(decision, "positionPlansColumnWidths")
          || Object.hasOwn(decision.notes, "market") || Object.hasOwn(decision.notes, "news")) store.put(migrated);
        return migrated;
      }).sort((a, b) => (a.sortOrder ?? a.createdAt) - (b.sortOrder ?? b.createdAt) || a.createdAt - b.createdAt);
    };
    transaction.onabort = () => reject(transaction.error);
    transaction.oncomplete = () => resolve(decisions);
  });
}

export function saveDecision(db: IDBDatabase, decision: Decision): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("decisions", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.objectStore("decisions").put(decision);
  });
}

export function deleteDecision(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("decisions", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.objectStore("decisions").delete(id);
  });
}

export type CaptureTarget = {
  id: string;
  topic: string;
  title: string;
  branches: { id: string; name: string; entries: { id: string; title: string }[] }[];
};

export function withCapturedExcerpt(decision: Decision, branchId: string, parentId: string, excerpt: EventEvidence): Decision {
  const horizon = decision.eventHorizon;
  const branch = horizon?.branches.find(item => branchId ? item.id === branchId : item.name === "待整理");
  if (!horizon?.topic.trim() || (branchId && !branch)
    || (parentId && !branch?.entries.some(item => item.id === parentId))) {
    throw new Error("目标已变更，请重新选择收藏位置。");
  }
  const branches = branch ? horizon.branches.map(item => {
    if (item.id !== branch.id) return item;
    const entries = parentId ? item.entries.map(entry => entry.id === parentId
      ? { ...entry, children: [...(entry.children ?? []), excerpt] }
      : entry) : [...item.entries, excerpt];
    return { ...item, entries };
  }) : [...horizon.branches, { id: crypto.randomUUID(), name: "待整理", entries: [excerpt] }];
  return { ...decision, eventHorizon: { ...horizon, branches } };
}

export async function listCaptureTargets(): Promise<CaptureTarget[]> {
  const db = await openDecisions();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("decisions").objectStore("decisions").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const decisions = request.result as Decision[];
        resolve(decisions.flatMap(({ id, title, eventHorizon, completedAt }) => {
          if (completedAt !== undefined || !eventHorizon?.topic.trim()) return [];
          return [{
            id, title, topic: eventHorizon.topic,
            branches: eventHorizon.branches.map(branch => ({
              id: branch.id, name: branch.name,
              entries: branch.entries.map(({ id, title }) => ({ id, title })),
            })),
          }];
        }));
      };
    });
  } finally {
    db.close();
  }
}

export async function captureNewsExcerpt(
  decisionId: string, branchId: string, parentId: string, excerpt: EventEvidence,
): Promise<void> {
  const db = await openDecisions();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("decisions", "readwrite");
      const store = transaction.objectStore("decisions");
      const request = store.get(decisionId);
      let missing = false;
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(missing ? new Error("目标已变更，请重新选择收藏位置。") : transaction.error);
      request.onsuccess = () => {
        const decision = request.result as Decision | undefined;
        try {
          if (!decision) throw new Error("目标已变更");
          store.put(withCapturedExcerpt(decision, branchId, parentId, excerpt));
        } catch {
          missing = true;
          transaction.abort();
          return;
        }
      };
    });
  } finally {
    db.close();
  }
}
