import type { AiSend } from "../../../core/ai/useAiChat";
import { backend } from "./backend";
import { sourcesMarkdown } from "./chatSources";
import { bucketLabels, positionLedger, sideLabels, tradeLabels } from "./positionLedger";
import type { Decision, DecisionAiContextSelection } from "./decisionWorkspace";
import { INVESTMENT_LLM_KEY, readAiRuntime } from "./llmStore";
import { maxEntryDepth, type EventEvidence, type EvidenceMetadata } from "./eventHorizon";

const fmt = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 10 });
const trimNote = (value: string, limit = 10_000) => {
  const text = value.replace(/!\[[^\]]*\]\(attachment:[^)]+\)/g, "[卡片图片未随本轮发送]").trim();
  return text.length > limit ? text.slice(0, limit) + "\n[内容过长，后续部分未随本轮发送]" : text;
};

export type AiModeChoice = "auto" | "direct" | "agent";
export type AiExecutionMode = Exclude<AiModeChoice, "auto">;

const AGENT_INTENT = /查(一下|一查|找|看|询|证|证实)|搜索|搜寻|检索|联网|最新|实时|行情|价格|成交量|成交额|涨幅|跌幅|排行|排名|前\s*\d+|股票名单|新闻|资讯|资料|研报|公告|财报|解禁|指数|板块|数据|事件日历|今[天日]|昨[天日]|本周|本月|发生了什么|最新进展|核实来源/u;

export function resolveInvestmentAiMode(message: string, choice: AiModeChoice = "auto"): AiExecutionMode {
  if (choice === "direct" || choice === "agent") return choice;
  return AGENT_INTENT.test(message) ? "agent" : "direct";
}

function currentPositionSummary(decision: Decision): string {
  const trades = decision.positionTrades ?? [];
  const ledger = positionLedger(trades);
  if (ledger.error) return `持仓流水计算失败：${ledger.error}`;
  const open = ledger.positions.filter(position => position.quantity > 0);
  if (!open.length) return `当前没有未平持仓；卡片记录了 ${trades.length} 笔操作`;
  return open.map(position => `${bucketLabels[position.bucket]}${sideLabels[position.side]} ${fmt(position.quantity)}，均价 ${fmt(position.average)}`).join("；");
}

const enabledByDefault = (value: boolean | undefined) => value !== false;

/** Old hidden selections do not opt users into newly restored context. */
export const eventHorizonContextEnabled = (selection: DecisionAiContextSelection) =>
  selection.includeEventHorizon === true && selection.eventHorizonContextVersion === 1;

function eventHorizonContext(decision: Decision, selection: DecisionAiContextSelection): string {
  const horizon = decision.eventHorizon;
  if (!horizon?.topic.trim()) return "事件视界：当前卡片尚未创建主题。";
  const lines = [`事件视界主题：${horizon.topic}`, horizon.detail ? `主题内容：${horizon.detail}` : ""];
  const metadata = (value: EvidenceMetadata) => [value.date && `时间：${value.date}`, value.source && `来源：${value.source}`,
    value.url && `链接：${value.url}`, value.provenance && `核对状态：${value.provenance}`, value.weak && "弱关联"].filter(Boolean).join("；");
  const entries = (items: EventEvidence[], depth: number) => {
    if (depth > maxEntryDepth) { lines.push("[更深层条目未随本轮发送]"); return; }
    for (const item of items) {
      lines.push(`${"  ".repeat(depth)}- ${item.title}`, item.detail, metadata(item));
      if (item.children?.length) entries(item.children, depth + 1);
    }
  };
  for (const branch of horizon.branches) {
    if (selection.excludedEventBranches?.includes(branch.id)) continue;
    lines.push(`分支：${branch.name}`, branch.detail ?? "", metadata(branch));
    entries(branch.entries, 1);
  }
  return trimNote(lines.filter(Boolean).join("\n"));
}

function selectedSymbols(decision: Decision, selection: DecisionAiContextSelection) {
  const symbols = [...new Map([
    ...(decision.positionMarket ? [[decision.positionMarket.symbol, decision.positionMarket.name] as const] : []),
    ...(decision.markets ?? []).map(market => [market.symbol, market.name] as const),
  ]).entries()];
  return symbols.filter(([symbol]) => !selection.excludedSymbols?.includes(symbol));
}

/** 本轮只附加当前决策卡中勾选的模块；不包含其他卡片或浏览器中的图片数据。 */
export function decisionAiContext(
  decision: Decision,
  selection: DecisionAiContextSelection = {},
): string {
  const trades = decision.positionTrades ?? [];
  const ledger = positionLedger(trades);
  const symbols = selectedSymbols(decision, selection);
  const lines = [
    "【本轮附带的当前决策卡数据】",
    `卡片：${decision.title.trim() || "未命名决策"}`,
    `标的：${symbols.length ? symbols.map(([symbol, name]) => name ? `${name}（${symbol}）` : symbol).join("、") : "本轮未选择标的"}`,
  ];
  if (enabledByDefault(selection.includePosition)) {
    lines.push(`持仓标的：${decision.positionMarket?.symbol ?? "未指定"}`);
    lines.push(`当前持仓：${currentPositionSummary(decision)}`);
    lines.push("说明：持仓根据本卡登记的操作流水计算，不是券商实时账户；实时价格和浮动盈亏需另行查询。");
  }
  if (enabledByDefault(selection.includePosition) && trades.length) {
    lines.push("操作流水：");
    const recent = trades.slice(-100);
    if (trades.length > recent.length) lines.push(`较早的 ${trades.length - recent.length} 笔操作未附带；当前持仓汇总仍按全部流水计算。`);
    recent.forEach((trade, index) => {
      const result = ledger.results.get(trade.id);
      const quantity = result?.quantity ?? trade.quantity;
      const parts = [
        `${trades.length - recent.length + index + 1}. ${tradeLabels[trade.kind]}`,
        `${bucketLabels[trade.bucket]}${trade.bucket === "all" ? "" : `/${sideLabels[trade.side]}`}`,
        `成交价 ${fmt(trade.price)}`,
        `数量 ${fmt(quantity)}`,
        `操作 ${trade.kind === "close" ? "清仓" : trade.action === "+" ? "增加" : "减少"}`,
      ];
      if (trade.takeProfit) parts.push(`止盈 ${trade.takeProfit}`);
      if (trade.stopLoss) parts.push(`止损 ${trade.stopLoss}`);
      if (trade.expectedPnl) parts.push(`预计盈亏 ${trade.expectedPnl}`);
      if (trade.rationale.trim()) parts.push(`逻辑：${trimNote(trade.rationale, 1_000)}`);
      if (result && result.realized !== 0) parts.push(`本笔已实现盈亏 ${fmt(result.realized)}`);
      lines.push(parts.join("；"));
    });
  } else if (enabledByDefault(selection.includePosition)) {
    lines.push("操作流水：当前卡片没有登记操作。");
  }
  if (enabledByDefault(selection.includeDecisionNote)) {
    const decisionNote = trimNote(decision.notes.decision);
    if (decisionNote) lines.push(`决策逻辑备注：\n${decisionNote}`);
  }
  if (selection.includeChartDrawings) {
    for (const market of decision.markets ?? []) {
      if (selection.excludedSymbols?.includes(market.symbol)) continue;
      for (const [period, drawings] of Object.entries(market.drawings ?? {})) {
        if (!drawings.length) continue;
        lines.push(`行情标注 ${market.symbol} / ${period}：`);
        for (const drawing of drawings) {
          if (drawing.kind === "text") {
            lines.push(`- 文字：${drawing.text}；位置 ${drawing.anchor.time} / ${fmt(drawing.anchor.price)}`);
          } else {
            lines.push(`- ${drawing.kind === "fib" ? "斐波那契回撤" : drawing.kind === "ray" ? "射线" : "直线"}：${drawing.start.time} / ${fmt(drawing.start.price)} → ${drawing.end.time} / ${fmt(drawing.end.price)}`);
          }
        }
      }
    }
  }
  if (eventHorizonContextEnabled(selection)) lines.push(eventHorizonContext(decision, selection));
  const output: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (length + line.length + 1 > 40_000) {
      output.push("[上下文达到长度上限，后续内容未发送]");
      break;
    }
    output.push(line);
    length += line.length + 1;
  }
  return output.join("\n");
}

export function decisionAiContextSummary(decision: Decision, selection: DecisionAiContextSelection = {}) {
  const symbols = selectedSymbols(decision, selection);
  const trades = decision.positionTrades ?? [];
  const modules = [
    enabledByDefault(selection.includePosition) ? `持仓信息（${trades.length} 笔流水）` : "未附持仓",
    enabledByDefault(selection.includeDecisionNote) && decision.notes.decision.trim() ? "操作图表" : "",
    selection.includeChartDrawings ? "行情标注" : "",
    eventHorizonContextEnabled(selection) ? `事件视界（${decision.eventHorizon?.branches.filter(branch => !selection.excludedEventBranches?.includes(branch.id)).length ?? 0} 个分支）` : "",
  ].filter(Boolean);
  return [
    symbols.length ? `${symbols.length} 个标的` : "未选标的",
    ...modules,
  ].join(" · ");
}


export async function sendInvestmentAi(
  { message, session, signal, executionMode }: Parameters<AiSend>[0],
  context?: string,
) {
  const source = readAiRuntime(INVESTMENT_LLM_KEY).config?.source;
  if (!source) throw new Error("请先接入投研 AI。");
  // 后端按「【问题】」标记区分用户输入与附带页面资料，4000 字限制只应作用于问题。
  const fullMessage = context ? context + "\n【问题】\n" + message : message;
  const response = await backend.chat(fullMessage, session, signal, source, executionMode ?? "agent");
  if (!response.reply.trim()) throw new Error("检索结束但模型未返回正文，请重试。");
  return response.reply + sourcesMarkdown(response);
}
