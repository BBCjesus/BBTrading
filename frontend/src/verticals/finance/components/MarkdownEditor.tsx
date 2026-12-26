import { useEffect, useRef, useState, type ClipboardEvent, type ComponentProps, type KeyboardEvent } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { noRemoteImages } from "../../../core/ai/noRemoteImages";

export const compactMarkdownPreviewClassName = "[&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h4]:text-sm [&_p]:text-[13px] [&_p]:whitespace-pre-wrap [&_li]:text-[13px] [&_li]:whitespace-pre-wrap [&_blockquote]:text-[13px]";

type HighlightNode = { type: string; tagName?: string; value?: string; properties?: { dataColor: string }; children?: HighlightNode[] };
const highlightColors = {
  yellow: "bg-amber-300/40 dark:bg-amber-300/30",
  green: "bg-emerald-300/40 dark:bg-emerald-300/30",
  blue: "bg-sky-300/40 dark:bg-sky-300/30",
  pink: "bg-pink-300/40 dark:bg-pink-300/30",
  red: "bg-red-300/40 dark:bg-red-300/30",
} as const;

function rehypeHighlight() {
  return (tree: HighlightNode) => {
    function visit(node: HighlightNode) {
      if (!node.children || node.tagName === "code" || node.tagName === "pre") return;
      node.children = node.children.flatMap(child => {
        if (child.type !== "text" || !child.value?.includes("==")) {
          visit(child);
          return [child];
        }
        const parts: HighlightNode[] = [];
        const pattern = /==([^=\r\n]+)==(?:\{(yellow|green|blue|pink|red)\})?/g;
        let start = 0;
        for (const match of child.value.matchAll(pattern)) {
          const index = match.index;
          if (index > start) parts.push({ type: "text", value: child.value.slice(start, index) });
          parts.push({ type: "element", tagName: "mark", properties: { dataColor: match[2] ?? "yellow" }, children: [{ type: "text", value: match[1] }] });
          start = index + match[0].length;
        }
        if (!parts.length) return [child];
        if (start < child.value.length) parts.push({ type: "text", value: child.value.slice(start) });
        return parts;
      });
    }
    visit(tree);
  };
}

export type MarkdownEditorProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  components?: Components;
  urlTransform?: ComponentProps<typeof ReactMarkdown>["urlTransform"];
  onPaste?: (event: ClipboardEvent<HTMLTextAreaElement>, setDraft: (value: string) => void) => void;
  onPreviewPaste?: ComponentProps<"div">["onPaste"];
  previewClassName?: string;
};

export function MarkdownPreview({ value, components = noRemoteImages, urlTransform }: Pick<MarkdownEditorProps, "value" | "components" | "urlTransform">) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}
    components={{ ...noRemoteImages, ...components, mark: ({ node, children }) => {
      const color = String(node?.properties?.dataColor ?? "yellow");
      return <mark className={highlightColors[color as keyof typeof highlightColors] ?? highlightColors.yellow}>{children}</mark>;
    } }} urlTransform={urlTransform}>{value}</ReactMarkdown>;
}

export function MarkdownEditor({ label, value, onChange, components = noRemoteImages, urlTransform, onPaste, onPreviewPaste, previewClassName = "" }: MarkdownEditorProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const editor = useRef<HTMLTextAreaElement>(null);
  const undo = useRef<{ text: string; start: number; end: number }[]>([]);
  const redo = useRef<{ text: string; start: number; end: number }[]>([]);
  const lastTyping = useRef(0);
  useEffect(() => {
    if (!editing) {
      if (draft !== value) {
        undo.current = [];
        redo.current = [];
      }
      setDraft(value);
    }
  }, [editing, value]);
  useEffect(() => {
    if (!editing || !editor.current) return;
    editor.current.focus({ preventScroll: true });
    editor.current.setSelectionRange(value.length, value.length);
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    const leaveCapture = (event: PointerEvent) => {
      if (document.activeElement === editor.current || !(event.target instanceof Element)
        || event.target === editor.current || event.target.closest("[data-event-capture-menu]")) return;
      if (draft !== value) onChange(draft);
      setEditing(false);
    };
    document.addEventListener("pointerdown", leaveCapture);
    return () => document.removeEventListener("pointerdown", leaveCapture);
  }, [editing, draft, value, onChange]);

  function restoreSelection(start: number, end: number) {
    requestAnimationFrame(() => {
      const field = editor.current;
      if (!field) return;
      field.focus({ preventScroll: true });
      field.setSelectionRange(start, end);
    });
  }

  function recordEdit(field: HTMLTextAreaElement, groupTyping = false) {
    const now = Date.now();
    if (!groupTyping || now - lastTyping.current > 750 || !undo.current.length) {
      undo.current.push({ text: draft, start: Math.min(field.selectionStart, draft.length), end: Math.min(field.selectionEnd, draft.length) });
      if (undo.current.length > 100) undo.current.shift();
    }
    lastTyping.current = groupTyping ? now : 0;
    redo.current = [];
  }

  function changeDraft(event: Parameters<NonNullable<ComponentProps<"textarea">["onChange"]>>[0]) {
    const next = event.currentTarget.value;
    if (next === draft) return;
    const inputType = (event.nativeEvent as InputEvent).inputType;
    recordEdit(event.currentTarget, inputType === "insertText" || inputType === "deleteContentBackward");
    setDraft(next);
  }

  function boldSelection(event: KeyboardEvent<HTMLTextAreaElement>) {
    const modifier = (event.ctrlKey || event.metaKey) && !event.altKey;
    if (modifier && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
      event.preventDefault();
      const undoing = event.key.toLowerCase() === "z" && !event.shiftKey;
      const source = undoing ? undo.current : redo.current;
      const target = undoing ? redo.current : undo.current;
      const previous = source.pop();
      if (previous) {
        const field = event.currentTarget;
        target.push({ text: draft, start: field.selectionStart, end: field.selectionEnd });
        setDraft(previous.text);
        restoreSelection(previous.start, previous.end);
      }
      lastTyping.current = 0;
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "b") return;
    event.preventDefault();
    const field = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = field;
    if (start === end) return;
    const selected = draft.slice(start, end);
    let next: string;
    let nextStart: number;
    let nextEnd: number;
    if (selected.startsWith("**") && selected.endsWith("**") && selected.length > 4) {
      next = draft.slice(0, start) + selected.slice(2, -2) + draft.slice(end);
      nextStart = start;
      nextEnd = end - 4;
    } else if (draft.slice(start - 2, start) === "**" && draft.slice(end, end + 2) === "**") {
      next = draft.slice(0, start - 2) + selected + draft.slice(end + 2);
      nextStart = start - 2;
      nextEnd = end - 2;
    } else {
      next = draft.slice(0, start) + "**" + selected + "**" + draft.slice(end);
      nextStart = start + 2;
      nextEnd = end + 2;
    }
    recordEdit(field);
    setDraft(next);
    restoreSelection(nextStart, nextEnd);
  }

  return editing
    ? <textarea ref={editor} aria-label={label} className="min-h-0 w-full flex-1 resize-none bg-transparent p-3 text-sm leading-7 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/40"
        value={draft} onChange={changeDraft} onPaste={event => {
          const field = event.currentTarget;
          onPaste?.(event, next => { if (next !== draft) { recordEdit(field); setDraft(next); } });
        }} onKeyDown={boldSelection}
        onBlur={event => {
          if (event.relatedTarget instanceof Element && event.relatedTarget.closest("[data-event-capture-menu]")) return;
          if (draft !== value) onChange(draft);
          setEditing(false);
        }} />
    : <div aria-label={label} role="textbox" aria-multiline="true" tabIndex={0}
        className={"prose prose-sm min-h-0 max-w-none flex-1 cursor-text overflow-auto break-words p-3 leading-7 dark:prose-invert [&_mark]:rounded-sm [&_mark]:px-0.5 [&_mark]:text-inherit " + previewClassName}
        onPaste={onPreviewPaste} onClick={() => setEditing(true)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setEditing(true); } }}>
        {value.trim() ? <MarkdownPreview value={value} components={components} urlTransform={urlTransform} /> : null}
      </div>;
}
