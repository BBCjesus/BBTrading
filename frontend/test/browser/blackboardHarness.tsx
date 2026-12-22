import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ParagraphMarkdownEditor } from "../../src/verticals/finance/components/ParagraphMarkdownEditor";
import "../../src/index.css";

const fixture = "## 虚构标题\n\n第一段 **粗体** 与 ==高亮=={blue}\n\n第二段末尾";
const test = window as typeof window & { check: { source: string; reset(source: string): void; paste?: { value: string; start: number; end: number }; toggle(): void } };
const components = { img: () => <span data-test-image>虚构图片</span> };
function Harness() {
  const [value, setValue] = useState(() => sessionStorage.getItem("synthetic-note") ?? fixture);
  const [visible, setVisible] = useState(true);
  function change(source: string) { sessionStorage.setItem("synthetic-note", source); setValue(source); }
  test.check = { ...test.check, source: value, reset: change, toggle: () => setVisible(shown => !shown) };
  return <main style={{ padding: 20, width: 800, height: 650, display: "flex", flexDirection: "column" }}>
    {visible && <ParagraphMarkdownEditor label="虚构决策区" value={value} onChange={change} components={components}
      onPaste={(event, setDraft) => {
        if (!event.clipboardData.files.length) return;
        event.preventDefault();
        const { value, selectionStart: start, selectionEnd: end } = event.currentTarget;
        test.check.paste = { value, start, end };
        setDraft(value.slice(0, start) + "\n![虚构图片](attachment:test)\n" + value.slice(end));
      }} />}
    <button type="button" id="outside">编辑器外</button>
  </main>;
}
createRoot(document.getElementById("root")!).render(<Harness />);
