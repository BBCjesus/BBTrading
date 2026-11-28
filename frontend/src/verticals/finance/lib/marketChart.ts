import type { ChartPalette } from "./backtestView";
export type MarketBar = (number | null)[];
export function parseMaPeriods(text: string): number[] | null {
 if (!text.trim()) return [];
 const parts = text.trim().split(/[,，\s]+/);
 if (parts.length > 6 || parts.some(p => !/^\d+$/.test(p) || Number(p)<2 || Number(p)>300)) return null;
 return [...new Set(parts.map(Number))];
}
export function movingAverage(bars: MarketBar[], period: number): (number | null)[] {
 return bars.map((_, i) => {
  if (i + 1 < period) return null;
  const values = bars.slice(i + 1 - period, i + 1).map(b=>b[2]);
  return values.every(v=>typeof v === "number" && Number.isFinite(v)) ? (values as number[]).reduce((a,b)=>a+b,0)/period : null;
 });
}
export function intradayAverage(bars: MarketBar[], dates?: string[]): (number | null)[] {
 let sum=0,count=0;
 return bars.map((b,i)=>{if(dates&&i>0&&dates[i]!==dates[i-1]){sum=0;count=0;}const close=b[2];if(typeof close!=="number"||!Number.isFinite(close))return null;sum+=close;count++;return sum/count;});
}
export function fiveDayScale(bars: MarketBar[]) {
 const base=bars[0]?.[1];
 if(typeof base!=="number"||!Number.isFinite(base)||base<=0)return null;
 const prices=bars.map(b=>b[2]).filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 const span=Math.max(.005,...prices.map(v=>Math.abs(v/base-1)))*1.05;
 const bound=Math.ceil(span*1000)/1000;
 return {base,min:base*(1-bound),max:base*(1+bound),interval:base*bound/2};
}
export type ChartZoom = {start:number;end:number};
export function candlePercentScale(bars: MarketBar[], ma: number[], zoom?: ChartZoom | null) {
 const base=bars[0]?.[1];
 if(typeof base!=="number"||!Number.isFinite(base)||base<=0)return null;
 const start=zoom?.start??Math.max(0,100-100*90/bars.length),end=zoom?.end??100;
 const from=Math.max(0,Math.floor(start/100*(bars.length-1))),to=Math.min(bars.length,Math.ceil(end/100*(bars.length-1))+1);
 const values=[...bars.slice(from,to).flatMap(b=>b.slice(1,5)),...ma.flatMap(n=>movingAverage(bars,n).slice(from,to))].filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 if(!values.length)return null;
 const low=Math.min(...values),high=Math.max(...values),pad=Math.max((high-low)*.05,base*.001);
 return {base,min:low-pad,max:high+pad,interval:(high-low+2*pad)/4};
}
export function visiblePriceMarks(bars:MarketBar[],period:string,zoom?:ChartZoom|null) {
 const line=period==="intraday"||period==="five";
 const start=zoom?.start??(line?0:Math.max(0,100-100*90/bars.length)),end=zoom?.end??100;
 const from=Math.max(0,Math.ceil(start/100*(bars.length-1))),to=Math.min(bars.length-1,Math.floor(end/100*(bars.length-1)));
 let high:{index:number;value:number}|null=null,low:{index:number;value:number}|null=null;
 for(let i=from;i<=to;i++){
  const h=bars[i]?.[line?2:4],l=bars[i]?.[line?2:3];
  if(typeof h==="number"&&Number.isFinite(h)&&(!high||h>high.value))high={index:i,value:h};
  if(typeof l==="number"&&Number.isFinite(l)&&(!low||l<low.value))low={index:i,value:l};
 }
 const last=bars.at(-1)?.[2];
 return {high,low,from,to,last:typeof last==="number"&&Number.isFinite(last)?last:null,lastVisible:to===bars.length-1};
}
function minutePriceScale(average: (number | null)[], base: number, marks: ReturnType<typeof visiblePriceMarks>) {
 const values = [marks.low?.value, marks.high?.value, ...average.slice(marks.from, marks.to + 1)]
  .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
 if (!values.length) return null;
 const low = Math.min(...values), high = Math.max(...values);
 const pad = Math.max((high - low) * .08, base * .00005);
 const roughStep = (high - low + 2 * pad) / 5;
 const magnitude = 10 ** Math.floor(Math.log10(roughStep));
 const interval = ([1, 2, 5, 10].find(step => step * magnitude >= roughStep) ?? 10) * magnitude;
 return {base, min: Math.floor((low - pad) / interval) * interval, max: Math.ceil((high + pad) / interval) * interval, interval};
}

export const MA_COLORS = ["#eab308", "#e879f9", "#38bdf8", "#f97316", "#a78bfa", "#34d399"];
export function marketChartOption(bars: MarketBar[], period: string, ma: number[], p: ChartPalette, dates?: string[], zoom?: ChartZoom | null, minute?: { previousClose?: number }) {
 const labels=bars.map(b=>minute ? new Date(Number(b[0])*1000).toLocaleTimeString("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",hour12:false}) : new Date(Number(b[0])*1000).toLocaleString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit",...(["intraday","five","m15","h1","h4"].includes(period)?{hour:"2-digit",minute:"2-digit"}:{})}));
 const axis = { type:"category", data:labels, boundaryGap:true, axisLine:{lineStyle:{color:p.axis}}, axisLabel:{color:p.text}, axisTick:{show:false} };
 const line=period==="intraday"||period==="five";
 const marks=visiblePriceMarks(bars,period,zoom);
 const average=line?intradayAverage(bars,dates):[];
 const previousClose=minute?.previousClose;
 const minuteBase=previousClose??bars[0]?.[2];
 const scale=minute&&typeof minuteBase==="number"&&Number.isFinite(minuteBase)&&minuteBase>0
  ? minutePriceScale(average,minuteBase,marks)
  : period==="five"?fiveDayScale(bars):["day","week","month"].includes(period)?candlePercentScale(bars,ma,zoom):null;
 const percentAxis=scale&&(!minute||previousClose!==undefined);
 const priceText=(value:number)=>value.toLocaleString("zh-CN",{maximumFractionDigits:3});
 const points=[marks.high,marks.low].flatMap(point=>{
  if(!point)return [];
  const right=point.index<(marks.from+marks.to)/2;
  return [{coord:[point.index,point.value],value:point.value,symbol:"rect",symbolSize:[18,1],symbolOffset:[right?9:-9,0],label:{position:right?"right":"left",distance:3,align:right?"left":"right"}}];
 });
 const markPoint={silent:true,itemStyle:{color:p.text},label:{show:true,color:p.strong,fontSize:11,formatter:(params:{value:number})=>priceText(params.value)},data:points};
 const guides=[...(period==="five"?labels.flatMap((_,i)=>i>0&&dates&&dates[i]!==dates[i-1]?[{xAxis:i}]:[]):[]),...(scale&&(period==="five"||(previousClose!==undefined&&previousClose>=scale.min&&previousClose<=scale.max))?[{yAxis:scale.base}]:[]),...(marks.lastVisible&&marks.last!==null?[{yAxis:marks.last,lineStyle:{color:p.text,type:"dashed",opacity:.5},label:{show:true,position:"end",distance:6,color:p.strong,backgroundColor:p.tooltipBg,borderColor:p.strong,borderWidth:1.5,borderRadius:5,padding:[4,7],fontSize:12,opacity:1,formatter:priceText(marks.last)}}]:[])];
 const markLine={symbol:"none",silent:true,label:{show:false},lineStyle:{color:p.axis,type:"dashed"},data:guides};
 return {
  animation:false,
  legend:{top:0,textStyle:{color:p.text},data:[line?"价格":"K线",...(line?["分时均值（采样）"]:ma.map(n=>`MA${n}`)),"成交量"]},
  tooltip:{trigger:"axis",showContent:false,axisPointer:{type:"cross"}},
  axisPointer:{link:[{xAxisIndex:"all"}],snap:true},
  grid:[{left:64,right:percentAxis?142:100,top:52,height:"54%"},{left:64,right:percentAxis?142:100,top:"72%",height:"16%"}],
  xAxis:[{...axis,axisLabel:{show:false}},{...axis,gridIndex:1,axisLabel:{color:p.text,hideOverlap:true}}],
  yAxis:[{type:"value",scale:true,...(scale?{min:scale.min,max:scale.max,interval:scale.interval}:{}),axisLabel:{color:p.text,formatter:(v:number)=>v.toLocaleString("zh-CN",{maximumFractionDigits:minute?Math.max(2,Math.min(6,Math.ceil(-Math.log10(scale?.interval??1)))):2})},splitLine:{lineStyle:{color:p.axis,opacity:0.8,width:1}}},{type:"value",gridIndex:1,splitNumber:2,name:"成交量（源单位）",nameTextStyle:{color:p.text},axisLabel:{color:p.text,formatter:(v:number)=>Math.abs(v)>=1e8?`${(v/1e8).toFixed(1)}亿`:Math.abs(v)>=1e4?`${(v/1e4).toFixed(1)}万`:String(v)},splitLine:{show:false}},...(percentAxis?[{type:"value",gridIndex:0,position:"right",offset:78,min:scale.min,max:scale.max,interval:scale.interval,splitLine:{show:false},axisLabel:{formatter:(v:number)=>{const change=(v/scale.base-1)*100;const flat=Math.abs(change)<.00001;return `{${flat?"flat":change>0?"up":"down"}|${flat?"0.00":`${change>0?"+":""}${change.toFixed(2)}`}%}`;},rich:{up:{color:p.rise},down:{color:p.fall},flat:{color:p.text}}},axisPointer:{label:{formatter:(params:{value:number})=>`${((params.value/scale.base-1)*100).toFixed(2)}%`}}}]:[])],
  dataZoom:[{type:"inside",xAxisIndex:[0,1],start:zoom?.start??(line?0:Math.max(0,100-100*90/bars.length)),end:zoom?.end??100},{type:"slider",xAxisIndex:[0,1],left:64,right:percentAxis?142:100,bottom:0,height:26,showDataShadow:false,showDetail:true,brushSelect:false,start:zoom?.start??(line?0:Math.max(0,100-100*90/bars.length)),end:zoom?.end??100,fillerColor:"rgba(100,116,139,.22)",borderColor:p.axis,handleStyle:{color:p.text,borderColor:p.axis},moveHandleSize:5}],
  series:[line?{name:"价格",type:"line",showSymbol:false,data:bars.map(b=>b[2]),lineStyle:{width:1.5,color:"#38bdf8"},itemStyle:{color:"#38bdf8"},markPoint,markLine}:{name:"K线",type:"candlestick",data:bars.map(b=>b.slice(1,5)),itemStyle:{color:p.rise,color0:p.fall,borderColor:p.rise,borderColor0:p.fall},markPoint,markLine},
   ...(line?[{name:"分时均值（采样）",type:"line",showSymbol:false,connectNulls:false,data:average,lineStyle:{width:1.5,color:"#eab308"},itemStyle:{color:"#eab308"}}]:ma.map((n,i)=>({name:`MA${n}`,type:"line",showSymbol:false,connectNulls:false,data:movingAverage(bars,n),lineStyle:{width:1.4,color:MA_COLORS[i%MA_COLORS.length]},itemStyle:{color:MA_COLORS[i%MA_COLORS.length]}}))),
   {name:"成交量",type:"bar",xAxisIndex:1,yAxisIndex:1,data:bars.map(b=>({value:typeof b[5]==="number"&&Number.isFinite(b[5])&&b[5]>=0?b[5]:null,itemStyle:{color:Number(b[2])>=Number(b[1])?p.rise:p.fall}}))}]
 };
}

/** Normalize closing prices over the full loaded range; missing values break the line. */
export function navigatorSegments(values:(number|null)[],height:number):string[] {
 const valid=values.filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 if(!valid.length)return [];
 const lo=Math.min(...valid),hi=Math.max(...valid),segments:string[]=[];let points:string[]=[];
 values.forEach((v,i)=>{
  if(typeof v!=="number"||!Number.isFinite(v)){if(points.length)segments.push(points.join(" "));points=[];return;}
  const x=values.length>1?i/(values.length-1)*1000:500;
  const y=hi===lo?height/2:height-4-(v-lo)/(hi-lo)*(height-8);
  points.push(`${x},${y}`);
 });
 if(points.length)segments.push(points.join(" "));
 return segments;
}
