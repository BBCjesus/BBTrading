// BBLife paragraph editor adaptation; see LICENSE-BBLIFE.txt and THIRD_PARTY_NOTICES.md.
import { useLayoutEffect, useRef, type ClipboardEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createBlackboardEditor, type BlackboardEditor } from "@/lib/blackboard/editor.js";
import { MarkdownPreview, type MarkdownEditorProps } from "./MarkdownEditor";
import "./paragraphMarkdown.css";

export function ParagraphMarkdownEditor(props: MarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<BlackboardEditor | null>(null);
  const latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    const editor = host.current;
    if (!editor) return;
    const instance = createBlackboardEditor(editor, latest.current.value, (target, source) => {
      // ReactMarkdown escapes source HTML and applies the existing attachment/URL policy.
      target.innerHTML = renderToStaticMarkup(<MarkdownPreview value={source}
        components={latest.current.components} urlTransform={latest.current.urlTransform} />);
    }, latest.current.label);
    controller.current = instance;
    return () => { instance.destroy(); controller.current = null; };
  }, []);
  useLayoutEffect(() => {
    const instance = controller.current;
    if (instance && instance.serialize() !== props.value) instance.load(props.value);
  }, [props.value]);
  useLayoutEffect(() => { controller.current?.refresh(); }, [props.components, props.urlTransform]);

  function paste(event: ClipboardEvent<HTMLDivElement>) {
    const instance = controller.current;
    if (!instance || !(event.target instanceof HTMLTextAreaElement)) {
      props.onPreviewPaste?.(event);
      return;
    }
    const selected = instance.selection();
    // Existing image paste code expects offsets within the entire note, not just this paragraph.
    const adapted = { ...event, clipboardData: event.clipboardData,
      preventDefault: () => event.preventDefault(),
      currentTarget: { value: selected.value, selectionStart: selected.start, selectionEnd: selected.end },
    } as ClipboardEvent<HTMLTextAreaElement>;
    props.onPaste?.(adapted, next => {
      if (controller.current !== instance) return;
      instance.replaceSource(next, selected.end + next.length - selected.value.length);
    });
  }

  return <div ref={host} aria-label={props.label} onPaste={paste}
    onInput={event => {
      if ((event.nativeEvent as InputEvent).isComposing) return;
      const value = controller.current?.serialize();
      if (value !== undefined && value !== latest.current.value) latest.current.onChange(value);
    }}
    className={"prose prose-sm min-h-0 max-w-none flex-1 overflow-auto break-words p-3 text-sm leading-7 dark:prose-invert [&_mark]:rounded-sm [&_mark]:px-0.5 [&_mark]:text-inherit " + (props.previewClassName ?? "")} />;
}
