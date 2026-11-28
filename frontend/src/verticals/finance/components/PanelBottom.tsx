import { useRef, type RefObject } from "react";

export function PanelBottom({ panel, label, onChange, onCommit }: {
  panel: RefObject<HTMLDivElement | null>;
  label: string;
  onChange: (height: number) => void;
  onCommit: (height: number) => void;
}) {
  const drag = useRef<{ pointer: number; offset: number; initial: number } | null>(null);
  return <div role="separator" aria-orientation="horizontal" aria-label={label} title={label} tabIndex={0}
    className="relative z-10 -mt-1 h-2 cursor-row-resize touch-none rounded-b border-b border-transparent outline-none hover:border-primary focus-visible:border-primary"
    onPointerDown={event => {
      if (event.button !== 0 || drag.current || !panel.current) return;
      const bounds = panel.current.getBoundingClientRect();
      drag.current = { pointer: event.pointerId, offset: event.clientY - bounds.bottom, initial: bounds.height };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    }}
    onPointerMove={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId || !panel.current) return;
      const height = event.clientY - panel.current.getBoundingClientRect().top - active.offset;
      onChange(Math.max(0, Math.round(height)));
    }}
    onLostPointerCapture={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId) return;
      drag.current = null;
      const height = panel.current?.getBoundingClientRect().height;
      if (height != null && height !== active.initial) onCommit(Math.round(height));
    }}
    onKeyDown={event => {
      if (!panel.current || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const height = panel.current.getBoundingClientRect().height;
      const minimum = Number.parseFloat(getComputedStyle(panel.current).minHeight);
      const next = Math.max(minimum, Math.round(height + (event.key === "ArrowUp" ? -32 : 32)));
      onChange(next);
      onCommit(next);
    }} />;
}
