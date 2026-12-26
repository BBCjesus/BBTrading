// 仅供页面行情使用，不作用于 GPT、后端研究工具或保存的数据。
export const MARKET_ENHANCEMENT_KEY = "bb-market-enhancement:v1";
const basicSymbols = new Set(["sh000001", "bj899050", "sz399001", "sz399006", "sz399673", "sh000688", "sh000680", "sh000300", "hkHSI", "hkHSTECH", "usIXIC", "NDX", "SPX", "usDJI", "N225", "KS200", "GC", "SI", "BZ", "DXY", "TNX"]);

export function isEnhancedSymbol(symbol: string, kind?: string): boolean {
  if (kind === "contract" || /^binance:/i.test(symbol) || /USDT$/i.test(symbol)) return true;
  if (basicSymbols.has(symbol) || /^(?:(?:sh|sz|bj)\d{6}|\d{6}|hk\d{5}|\d{5}\.HK)$/i.test(symbol)) return false;
  return /^(?:us)?[A-Z][A-Z0-9]*(?:[.-][A-Z0-9]{1,4})?$/i.test(symbol);
}

export function visibleMarketSymbols(symbols: string[], enhanced: boolean): string[] {
  return enhanced ? symbols : symbols.filter(symbol => !isEnhancedSymbol(symbol));
}

// 美股 BZ（看准网）等代码可能与内置宏观代号重名；新选择仅在冲突时明确市场。
export function marketQuoteSymbol(symbol: string, market: string): string {
  return market === "US" && basicSymbols.has(symbol) ? "us" + symbol : symbol;
}
