import { useEffect, useRef, useState } from "react";
import { PanelBottom } from "@/components/PanelBottom";
import { PanelDivider } from "@/components/PanelDivider";
import { compactMarkdownPreviewClassName, MarkdownEditor } from "@/components/MarkdownEditor";
import { storageGet, storageSet } from "@/lib/storage";

const STORE = "bb-investment-workspace:reflection-discipline:v1";
type Content = { reflection: string; discipline: string; reflectionTitle: string; disciplineTitle: string; split: number; height: number };
export type ReflectionTexts = Pick<Content, "reflection" | "discipline">;
const initial: Content = { reflection: "", discipline: "", reflectionTitle: "感悟", disciplineTitle: "纪律", split: 50, height: 320 };

function readContent(): Content {
  try {
    const saved = JSON.parse(storageGet(STORE) ?? "null") as Partial<Content> | null;
    if (!saved || typeof saved !== "object") return initial;
    return {
      reflection: typeof saved.reflection === "string" ? saved.reflection : "",
      discipline: typeof saved.discipline === "string" ? saved.discipline : "",
      reflectionTitle: typeof saved.reflectionTitle === "string" ? saved.reflectionTitle : initial.reflectionTitle,
      disciplineTitle: typeof saved.disciplineTitle === "string" ? saved.disciplineTitle : initial.disciplineTitle,
      split: typeof saved.split === "number" ? Math.min(75, Math.max(25, saved.split)) : initial.split,
      height: typeof saved.height === "number" ? Math.max(220, saved.height) : initial.height,
    };
  } catch { return initial; }
}

export function readReflectionTexts(): ReflectionTexts {
  const { reflection, discipline } = readContent();
  return { reflection, discipline };
}

export function ReflectionDiscipline({ onTextChange }: { onTextChange?: (value: ReflectionTexts) => void }) {
  const [content, setContent] = useState<Content>(readContent);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    storageSet(STORE, JSON.stringify(content));
    onTextChange?.({ reflection: content.reflection, discipline: content.discipline });
  }, [content, onTextChange]);

  return <div className="space-y-1">
    <section ref={panel} aria-label="感悟纪律" className="flex min-h-0 flex-col overflow-hidden rounded border border-border bg-card/30"
      style={{ height: content.height }}>
      <header className="shrink-0 border-b border-border px-3 py-2 text-sm font-semibold">感悟纪律</header>
      <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: content.split + "fr 1px " + (100 - content.split) + "fr" }}>
        <div className="flex min-h-0 min-w-0 flex-col" aria-label="感悟">
          <input aria-label="编辑感悟栏标题" className="shrink-0 border-b border-border/60 bg-transparent px-3 py-2 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/40"
            defaultValue={content.reflectionTitle} onBlur={event => {
              const reflectionTitle = event.currentTarget.value;
              if (reflectionTitle !== content.reflectionTitle) setContent(current => ({ ...current, reflectionTitle }));
            }} />
          <MarkdownEditor label="感悟 Markdown" value={content.reflection}
            onChange={reflection => setContent(current => ({ ...current, reflection }))}
            previewClassName={compactMarkdownPreviewClassName} />
        </div>
        <PanelDivider vertical value={content.split} label="调整感悟和纪律区域宽度"
          onChange={split => setContent(current => ({ ...current, split }))}
          onCommit={split => setContent(current => ({ ...current, split }))} />
        <div className="flex min-h-0 min-w-0 flex-col" aria-label="纪律">
          <input aria-label="编辑纪律栏标题" className="shrink-0 border-b border-border/60 bg-transparent px-3 py-2 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/40"
            defaultValue={content.disciplineTitle} onBlur={event => {
              const disciplineTitle = event.currentTarget.value;
              if (disciplineTitle !== content.disciplineTitle) setContent(current => ({ ...current, disciplineTitle }));
            }} />
          <MarkdownEditor label="纪律 Markdown" value={content.discipline}
            onChange={discipline => setContent(current => ({ ...current, discipline }))}
            previewClassName={compactMarkdownPreviewClassName} />
        </div>
      </div>
    </section>
    <PanelBottom panel={panel} label="调整感悟纪律区域高度"
      onChange={height => setContent(current => ({ ...current, height }))}
      onCommit={height => setContent(current => ({ ...current, height }))} />
  </div>;
}
