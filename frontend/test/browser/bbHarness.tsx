import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { NoteArea } from "../../src/verticals/finance/pages/DecisionWorkspace";
import { DecisionCalendar } from "../../src/verticals/finance/components/DecisionCalendar";
import { captureNewsExcerpt, listDecisions, newDecision, openDecisions, saveDecision, type Decision } from "../../src/verticals/finance/lib/decisionWorkspace";
import { decisionAiContext } from "../../src/verticals/finance/lib/investmentAi";
import "../../src/index.css";

const fixture: Decision = { ...newDecision(1, "synthetic-bb-card"), notes: { decision: "前段\n\n图片段\n\n后段" },
  eventHorizon: { topic: "虚构主题", branches: [] }, calendarEvents: [{ id: "synthetic-event", date: "2026-12-16", time: "12:00", title: "虚构日历", priority: "high", notes: "虚构摘录文字" }] };
let pending = Promise.resolve();
const read = async () => { await pending; const db = await openDecisions(); try { return (await listDecisions(db))[0]!; } finally { db.close(); } };
function Harness() {
  const [decision, setDecision] = useState<Decision>();
  useEffect(() => { void (async () => { const db = await openDecisions(); const records = await listDecisions(db); if (!records.length) await saveDecision(db, fixture); db.close(); setDecision(await read()); })(); }, []);
  if (!decision) return null;
  function update(change: (current: Decision) => Decision) {
    setDecision(current => { const next = change(current!); pending = pending.then(async () => { const db = await openDecisions(); try { await saveDecision(db, next); } finally { db.close(); } }); return next; });
  }
  (window as any).bbcheck = { read, context: () => decisionAiContext(decision, { includeEventHorizon: true, includeDecisionNote: true }, { reflection: "虚构感悟", discipline: "虚构纪律" }) };
  return <main>
    <div style={{ height: 380, display: "flex", flexDirection: "column" }}><NoteArea decision={decision} update={update} /></div>
    <button id="outside">编辑器外</button>
    <DecisionCalendar events={decision.calendarEvents!} reveal={{ date: "2026-12-16", request: 1, decisionId: decision.id } as any}
      onChange={calendarEvents => update(current => ({ ...current, calendarEvents }))}
      onCapture={async (...args) => { await pending; await captureNewsExcerpt(...args); setDecision(await read()); }} />
  </main>;
}
createRoot(document.getElementById("root")!).render(<Harness />);
