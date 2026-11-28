import type { Decision } from "./decisionWorkspace.ts";

export type CalendarEvent = NonNullable<Decision["calendarEvents"]>[number];
export type CalendarDraft = Omit<CalendarEvent, "id">;
export const calendarIntent = /日历|日程|经济事件|重要事件|大事|填入|填上|加入日历/;
export const calendarInstructions = `【日历生成约定】
用户要求整理日历、经济事件或填入日历时，先用实际可用的检索工具核实来源，再正常回答；不得声称已经写入页面。
在回答末尾附一个 calendar-json 代码块，内容为 JSON 数组，每项字段：date（YYYY-MM-DD，必须含年份）、time（北京时间 HH:mm，不确定留空）、title、priority（highest/high/medium/low）、notes（Markdown，包含来源名称和链接、关注理由、待核实说明，可用 ==文字=={blue} 高亮）。
只收录已查证日期的事件；日期不明、公司身份或解禁前提无法确认的内容在正文说明，不编造进数组。没有可用检索工具时明确说明，用户提供的日程可整理但须在备注标为“用户提供，未核实”。不得把猜测作为已经查证的事实。
示例格式：\n\`\`\`calendar-json\n[{"date":"2026-12-01","time":"","title":"示例事件","priority":"medium","notes":"来源与说明"}]\n\`\`\``;

export function parseCalendarAnswer(answer: string): { events: CalendarDraft[]; error: string } {
  const blocks = [...answer.matchAll(/```calendar-json\s*([\s\S]*?)```/g)];
  if (!blocks.length) return { events: [], error: "回答中还没有可导入日历。请让 AI 按日历格式重新整理。" };
  try {
    const events: CalendarDraft[] = [];
    for (const block of blocks) {
      const rows: unknown = JSON.parse(block[1]!);
      if (!Array.isArray(rows) || rows.length > 200) throw new Error();
      for (const row of rows) {
        if (!row || typeof row !== "object") throw new Error();
        const { date, time, title, priority, notes } = row as Record<string, unknown>;
        if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
          || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date
          || typeof time !== "string" || (time !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
          || typeof title !== "string" || !title.trim() || title.length > 500
          || typeof priority !== "string" || !["highest", "high", "medium", "low"].includes(priority)
          || typeof notes !== "string" || notes.length > 20000) throw new Error();
        events.push({ date, time, title: title.trim(), priority: priority as CalendarDraft["priority"], notes });
      }
    }
    return { events, error: events.length ? "" : "AI 没有给出可导入的已确认事件。" };
  } catch { return { events: [], error: "日历格式或日期时间不正确，未导入任何内容。请让 AI 重新整理。" }; }
}

export function mergeCalendarEvents(existing: CalendarEvent[], drafts: CalendarDraft[]): CalendarEvent[] {
  // 同日同名视为重复；不覆盖用户的时间、等级和备注。
  const key = (event: CalendarDraft) => event.date + "|" + event.title.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const seen = new Set(existing.map(key));
  const result = [...existing];
  for (const draft of drafts) {
    if (seen.has(key(draft))) continue;
    seen.add(key(draft));
    result.push({ ...draft, id: crypto.randomUUID() });
  }
  return result;
}
