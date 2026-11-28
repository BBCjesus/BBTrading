export type EventEvidence = {
  nodeWidth?: number;
  nodeHeight?: number;
  id: string;
  title: string;
  detail: string;
  date?: string;
  source?: string;
  url?: string;
  children?: EventEvidence[];
  weak?: boolean;
  provenance?: "已读取网页" | "仅搜索摘要" | "来源未核对";
};

export type EvidenceMetadata = Pick<EventEvidence, "date" | "source" | "url" | "weak" | "provenance" | "nodeWidth" | "nodeHeight">;
export type EventBranch = EvidenceMetadata & {
  id: string;
  name: string;
  detail?: string;
  entries: EventEvidence[];
};

export type EventHorizon = { topic: string; nodeWidth?: number; nodeHeight?: number; detail?: string; branches: EventBranch[] };
export const emptyHorizon: EventHorizon = { topic: "", branches: [] };

export const maxEntryDepth = 6;

export function evidencePath(entries: EventEvidence[], id: string): EventEvidence[] {
  if (!id) return [];
  for (const entry of entries) {
    if (entry.id === id) return [entry];
    const path = entry.children ? evidencePath(entry.children, id) : [];
    if (path.length) return [entry, ...path];
  }
  return [];
}

export function changeEvidenceList(
  entries: EventEvidence[], parentId: string, change: (siblings: EventEvidence[]) => EventEvidence[],
): EventEvidence[] {
  if (!parentId) return change(entries);
  return entries.map(entry => {
    if (entry.id === parentId) return { ...entry, children: change(entry.children ?? []) };
    return entry.children?.length
      ? { ...entry, children: changeEvidenceList(entry.children, parentId, change) }
      : entry;
  });
}

export function reorderSiblings<T extends { id: string }>(items: T[], from: string, to: string, after: boolean): T[] {
  const item = items.find(entry => entry.id === from);
  if (!item || from === to || !items.some(entry => entry.id === to)) return items;
  const reordered = items.filter(entry => entry.id !== from);
  const index = reordered.findIndex(entry => entry.id === to);
  reordered.splice(index + Number(after), 0, item);
  return reordered;
}

export type DropPosition = "before" | "after" | "child";

export function moveEvidence(entries: EventEvidence[], from: string, to: string, position: DropPosition): EventEvidence[] {
  const source = evidencePath(entries, from);
  const target = evidencePath(entries, to);
  const item = source.at(-1);
  if (!item || (to && !target.length) || target.some(entry => entry.id === from)) return entries;
  const owner = position === "child" ? target.at(-1) : target.at(-2);
  const parentDepth = position === "child" ? target.length : target.length - 1;
  function depth(entry: EventEvidence): number {
    return 1 + Math.max(0, ...(entry.children ?? []).map(depth));
  }
  if (parentDepth + depth(item) > maxEntryDepth) return entries;
  const without = changeEvidenceList(entries, source.at(-2)?.id ?? "", siblings => siblings.filter(entry => entry.id !== from));
  return changeEvidenceList(without, owner?.id ?? "", siblings => {
    if (position === "child") return [...siblings, item];
    const index = siblings.findIndex(entry => entry.id === to) + Number(position === "after");
    return [...siblings.slice(0, index), item, ...siblings.slice(index)];
  });
}

export function moveEvidenceBetweenBranches(
  branches: EventBranch[], fromBranch: string, from: string, toBranch: string, to: string, position: DropPosition,
): EventBranch[] {
  const source = branches.find(branch => branch.id === fromBranch);
  const destination = branches.find(branch => branch.id === toBranch);
  if (!source || !destination) return branches;
  if (source === destination) {
    const entries = moveEvidence(source.entries, from, to, position);
    return entries === source.entries ? branches : branches.map(branch => branch === source ? { ...branch, entries } : branch);
  }
  const path = evidencePath(source.entries, from);
  const item = path.at(-1);
  if (!item || evidencePath(destination.entries, from).length) return branches;
  const combined = [...destination.entries, item];
  const entries = moveEvidence(combined, from, to, position);
  if (entries === combined) return branches;
  const remaining = changeEvidenceList(source.entries, path.at(-2)?.id ?? "", siblings => siblings.filter(entry => entry.id !== from));
  return branches.map(branch => {
    if (branch === source) return { ...branch, entries: remaining };
    if (branch === destination) return { ...branch, entries };
    return branch;
  });
}

export function promoteEvidence(branches: EventBranch[], sourceId: string, entryId: string, anchorId = sourceId, after = true): EventBranch[] {
  const source = branches.find(branch => branch.id === sourceId);
  const anchor = branches.findIndex(branch => branch.id === anchorId);
  const path = source ? evidencePath(source.entries, entryId) : [];
  const entry = path.at(-1);
  if (!source || !entry || anchor < 0 || branches.some(branch => branch.id === entryId)) return branches;
  const { title, children, ...metadata } = entry;
  const promoted: EventBranch = { ...metadata, name: title, entries: children ?? [] };
  const entries = changeEvidenceList(source.entries, path.at(-2)?.id ?? "", siblings => siblings.filter(item => item.id !== entryId));
  const next = branches.map(branch => branch === source ? { ...branch, entries } : branch);
  next.splice(anchor + Number(after), 0, promoted);
  return next;
}

export function publicLink(value: string): string {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}
