export const tradeLabels = { initial: "初始建仓", build: "建仓", profit: "止盈", stop: "止损", close: "清仓" } as const;
export const bucketLabels = { core: "核心仓", tactical: "机动仓", all: "全部" } as const;
export const sideLabels = { long: "做多", short: "做空" } as const;
export type PositionTrade = {
  id: string;
  kind: keyof typeof tradeLabels;
  bucket: keyof typeof bucketLabels;
  side: keyof typeof sideLabels;
  action: "+" | "-";
  price: number;
  quantity: number;
  rationale: string;
  takeProfit?: string;
  stopLoss?: string;
  expectedPnl?: string;
};

const buckets = ["core", "tactical"] as const;
const sides = ["long", "short"] as const;

export function positionLedger(trades: PositionTrade[]) {
  const positions = buckets.flatMap(bucket => sides.map(side => ({ bucket, side, quantity: 0, average: 0 })));
  const results = new Map<string, { quantity: number; realized: number }>();
  const lots = new Map<string, { bucket: PositionTrade["bucket"]; side: PositionTrade["side"]; price: number; remaining: number }>();
  let realized = 0;
  for (const [index, trade] of trades.entries()) {
    const fail = (reason: string) => ({ positions, results, realized, lots, error: `第 ${index + 1} 笔：${reason}` });
    if (!Number.isFinite(trade.price) || trade.price <= 0) return fail("请输入大于零的成交价");
    const targets = positions.filter(position => (trade.kind === "close" && trade.bucket === "all") ||
      (position.side === trade.side && position.bucket === trade.bucket));
    if (!targets.length) return fail("请选择仓位类型");
    let quantity = 0;
    let gain = 0;
    if (trade.kind === "close") {
      for (const position of targets) {
        for (const lot of lots.values()) {
          if (lot.bucket === position.bucket && lot.side === position.side) lot.remaining = 0;
        }
        quantity += position.quantity;
        gain += (trade.price - position.average) * position.quantity * (position.side === "long" ? 1 : -1);
        position.quantity = 0;
        position.average = 0;
      }
      if (!quantity) return fail("没有可清仓的持仓");
    } else {
      const position = targets[0]!;
      quantity = trade.quantity;
      if (!Number.isFinite(quantity) || quantity <= 0) return fail("请输入大于零的成交数量");
      if (trade.kind === "initial" && position.quantity > 0) return fail("该仓位已有持仓，请选择建仓");
      if ((trade.kind === "build" && trade.action === "+") || trade.kind === "initial") {
        const total = position.quantity + quantity;
        position.average += (trade.price - position.average) * (quantity / total);
        position.quantity = total;
        lots.set(trade.id, { bucket: trade.bucket, side: trade.side, price: trade.price, remaining: quantity });
      } else {
        const tolerance = Number.EPSILON * Math.max(position.quantity, quantity) * 8;
        if (!position.quantity || quantity - position.quantity > tolerance) return fail("减仓数量超过剩余仓位");
        if (Math.abs(quantity - position.quantity) <= tolerance) quantity = position.quantity;
        gain = (trade.price - position.average) * quantity * (trade.side === "long" ? 1 : -1);
        const remainingRatio = (position.quantity - quantity) / position.quantity;
        for (const lot of lots.values()) {
          if (lot.bucket === position.bucket && lot.side === position.side) lot.remaining *= remainingRatio;
        }
        position.quantity -= quantity;
        if (!position.quantity) position.average = 0;
      }
      if (!Number.isFinite(position.average) || !Number.isFinite(position.quantity)) return fail("数量或价格超出计算范围");
    }
    realized += gain;
    if (!Number.isFinite(realized)) return fail("盈亏超出计算范围");
    results.set(trade.id, { quantity, realized: gain });
  }
  return { positions, results, realized, lots, error: "" };
}
