export type BlackboardEditor = {
  serialize(): string;
  load(source: string, resetHistory?: boolean): void;
  selection(): { value: string; start: number; end: number };
  replaceSource(source: string, offset?: number): void;
  refresh(): void;
  destroy(): void;
};
export function splitBlocks(source: string): { source: string }[];
export function createBlackboardEditor(editor: HTMLElement, initial: string,
  renderSource: (target: HTMLElement, source: string) => void, label: string): BlackboardEditor;
