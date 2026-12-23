import { createRoot } from "react-dom/client";
import { MarketBoard } from "../../src/verticals/finance/components/MarketBoard";
import "../../src/index.css";
// Synthetic responses only: no application backend, external quotes, or user data.
const groups: Record<string,string[]> = { "A股": ["sh000001","sh000300","sz399673","sh000688"], "港股": ["hkHSI"], "海外": ["N225","KS200"], "美股": ["usIXIC","NDX","SPX"], "币安合约": ["SQQQUSDT"], "商品宏观": ["GC"] };
const names: Record<string,string> = { sh000300: "沪深300", NDX: "纳斯达克100", sz399673: "创业板50", sh000688: "科创50" };
const quote = (key: string) => ({key,name:names[key]??key,price:100,change:1,change_pct:1,quote_time:"虚构时间",source:"虚构数据",note:""});
window.fetch = async input => {
 const url = new URL(String(input), location.href);
 if (url.pathname !== "/api/board") return Response.json({ok:true,result:{matches:[{symbol:"600092",name:"S*ST精密",market:"CN",kind:"stock"}]}});
 const mode = url.searchParams.get("mode");
 if (mode === "dd373") return Response.json({points:[]});
 if (mode === "catalog") return Response.json({items:[]});
 if (mode === "contracts") return Response.json({items:[{symbol:"MINIMAXUSDT",base:"MINIMAX",name:"MINIMAXUSDT"}]});
 if (mode === "watch") return Response.json({items:JSON.parse(url.searchParams.get("symbols")??"[]").map(quote)});
 return Response.json({items:(groups[url.searchParams.get("group")??""]??[]).map(quote)});
};
createRoot(document.getElementById("root")!).render(<><p>独立测试 · 全部为虚构行情，不连接正式数据</p><MarketBoard /></>);
