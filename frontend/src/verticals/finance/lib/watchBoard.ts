export type WatchItem={symbol:string;name:string;kind:"stock"|"index"|"contract";groups:string[]};
export type WatchGroup={id:string;name:string};
export type WatchBoardState={revision:number;initialized?:boolean;groups:WatchGroup[];items:WatchItem[]};
export type WatchColorMode="market"|"red-up"|"green-up";
export function watchPriceTone(item:WatchItem,change:number|null|undefined,mode:WatchColorMode="market"):string {
 if(change==null||change===0)return "text-foreground";
 if(mode==="red-up")return change>0?"text-danger":"text-success";
 if(mode==="green-up")return change>0?"text-success":"text-danger";
 const greenUp=item.kind==="contract"||item.symbol.startsWith("binance:")||(!/^\d{6}$|^\d{5}\.HK$|^(sh|sz|hk)/.test(item.symbol)&&item.kind==="stock")||["usIXIC","NDX","SPX","usDJI","N225","KS200","GC","SI","BZ","DXY","TNX"].includes(item.symbol);
 return (change>0)===greenUp?"text-success":"text-danger";
}
export function normalizeWatchBoard(state:WatchBoardState):WatchBoardState {
 let result={...state,items:[] as WatchItem[]};
 for(const item of state.items){const code=item.symbol.replace(/^binance:/i,"").toUpperCase();const contract=item.kind==="contract"||/^binance:/i.test(item.symbol)||["QQQUSDT","SQQQUSDT","XAGUSDT"].includes(code);result=putItem(result,contract?{...item,symbol:`binance:${code}`,kind:"contract"}:item);}
 return result;
}
export function removeGroup(state:WatchBoardState,id:string):WatchBoardState {
 return {...state,groups:state.groups.filter(g=>g.id!==id),items:state.items.map(i=>({...i,groups:i.groups.filter(g=>g!==id)}))};
}
export function putItem(state:WatchBoardState,item:WatchItem):WatchBoardState {
 const old=state.items.find(i=>i.symbol===item.symbol);
 return {...state,items:old?state.items.map(i=>i===old?{...i,groups:[...new Set([...i.groups,...item.groups])]}:i):[...state.items,item]};
}
