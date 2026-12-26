import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { backend } from "../../src/verticals/finance/lib/backend";
import { NewsAiSearch } from "../../src/verticals/finance/components/NewsAiSearch";
import { submitNewsSearch } from "../../src/verticals/finance/lib/newsSearchChat";
import "../../src/index.css";

let now = 1_800_000_000_000;
Date.now = () => now;
const pending: (() => void)[] = [];
if (!location.search.includes("http=1")) backend.chat = async (_message, session = "synthetic", signal) => new Promise((resolve, reject) => {
  pending.push(() => resolve({ session, reply: "虚构搜索结果", redacted: 0, duration_ms: 1 }));
  signal?.addEventListener("abort", () => reject(new Error("Synthetic cancellation")), { once: true });
});
localStorage.setItem("bb-investment-llm", JSON.stringify({ provider: "fixture", model: "synthetic", baseURL: "https://invalid.example", apiKey: "SYNTHETIC" }));
const tabs = ["a", "b"].map(id => ({ id: "tab-" + id, query: "主题" + id.toUpperCase(), createdAt: now, runs: [{ id: "run-" + id, createdAt: now }], activeRunId: "run-" + id }));
localStorage.setItem("bb-news-ai-search-tabs:v1", JSON.stringify(tabs));
localStorage.setItem("bb-news-ai-search-active", "tab-a");
void submitNewsSearch("run-a", "虚构A"); now += 7000; void submitNewsSearch("run-b", "虚构B");
Object.assign(window, { check: { advance: (ms: number) => { now += ms; }, calls: () => pending.length, finish: (index: number) => location.search.includes("http=1") ? fetch("/test/finish?index=" + index) : pending[index]?.() } });
function Harness() {
  const [visible, setVisible] = useState(true);
  return <MemoryRouter><button id="switch-column" onClick={() => setVisible(value => !value)}>切换栏目</button>{visible && <NewsAiSearch/>}</MemoryRouter>;
}
createRoot(document.getElementById("root")!).render(<Harness/>);
