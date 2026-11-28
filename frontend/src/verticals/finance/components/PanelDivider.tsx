import { useRef } from "react";

export function PanelDivider({ vertical, value, label, onChange, onCommit, className = "" }: {
  vertical: boolean;
  value: number;
  label: string;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  className?: string;
}) {
  const drag = useRef<{ pointer: number; start: number; size: number; initial: number; latest: number } | null>(null);
  const clamp = (next: number) => Math.min(75, Math.max(25, Math.round(next)));
  return <div role="separator" tabIndex={0} title={label} aria-label={label} aria-orientation={vertical ? "vertical" : "horizontal"}
    aria-valuemin={25} aria-valuemax={75} aria-valuenow={value}
    className={className + " relative z-10 touch-none bg-border outline-none before:absolute before:content-[''] hover:bg-primary focus-visible:bg-primary " +
      (vertical ? "cursor-col-resize before:inset-y-0 before:-inset-x-2" : "cursor-row-resize before:inset-x-0 before:-inset-y-2")}
    onPointerDown={event => {
      if (event.button !== 0 || drag.current) return;
      const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
      drag.current = {
        pointer: event.pointerId, start: vertical ? event.clientX : event.clientY,
        size: vertical ? bounds.width : bounds.height, initial: value, latest: value,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
    }}
    onPointerMove={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId) return;
      const position = vertical ? event.clientX : event.clientY;
      active.latest = clamp(active.initial + 100 * (position - active.start) / active.size);
      onChange(active.latest);
    }}
    onLostPointerCapture={event => {
      const active = drag.current;
      if (!active || active.pointer !== event.pointerId) return;
      drag.current = null;
      if (active.latest !== active.initial) onCommit(active.latest);
    }}
    onKeyDown={event => {
      const decrease = vertical ? "ArrowLeft" : "ArrowUp";
      const increase = vertical ? "ArrowRight" : "ArrowDown";
      if (![decrease, increase, "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = clamp(event.key === "Home" ? 25 : event.key === "End" ? 75 : value + (event.key === decrease ? -5 : 5));
      onChange(next);
      onCommit(next);
    }} />;
}
