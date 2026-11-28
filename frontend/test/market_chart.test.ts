import test from "node:test";
import assert from "node:assert/strict";
import { movingAverage, parseMaPeriods, marketChartOption } from "../src/verticals/finance/lib/marketChart.ts";
import { readPalette } from "../src/verticals/finance/components/ui/chartPalette.ts";
test("均线不足周期不输出，缺失收盘价不按零计算",()=>{
 const bars=[1,2,3,4,5].map((x,i)=>[i,x,x,x,x,10]);
 assert.deepEqual(movingAverage(bars,3),[null,null,2,3,4]);
 bars[2]![2]=NaN;assert.deepEqual(movingAverage(bars,3),[null,null,null,null,null]);
});
test("自定义均线允许清空、中文逗号和去重，拒绝无效或过多周期",()=>{
 assert.deepEqual(parseMaPeriods("5，10,20,5"),[5,10,20]);assert.deepEqual(parseMaPeriods(""),[]);
 for(const text of ["0,5","1","301","5.5","5,x","2,3,4,5,6,7,8"])assert.equal(parseMaPeriods(text),null);
});
test("价格与成交量共用缩放，缺失成交量不伪装为零",()=>{
 const option=marketChartOption([[0,1,2,1,2,10],[1,2,1,1,2,null]],"day",[5],readPalette()) as any;
 assert.deepEqual(option.dataZoom[0].xAxisIndex,[0,1]);
 assert.equal(option.series[2].data[0].value,10);assert.equal(option.series[2].data[1].value,null);
 assert.notEqual(option.series[2].data[0].itemStyle.color,option.series[2].data[1].itemStyle.color);
});
import { intradayAverage } from "../src/verticals/finance/lib/marketChart.ts";
test("分时仅显示价格和累计采样均值两条主图线，不混入K线均线",()=>{
 const bars=[[0,1,2,1,2,10],[300,2,4,2,4,20],[600,4,6,4,6,30]];
 assert.deepEqual(intradayAverage(bars),[2,3,4]);
 const option=marketChartOption(bars,"intraday",[5,10,20],readPalette()) as any;
 assert.deepEqual(option.series.filter((s:any)=>s.type==="line").map((s:any)=>s.name),["价格","分时均值（采样）"]);
 assert.equal(option.dataZoom[0].start,0);
 assert.equal(option.series.at(-1).name,"成交量");
});
test("五日分时按交易日重置均值，不混入前一日采样",()=>{
 const bars=[[0,1,2,1,2,10],[300,2,4,2,4,20],[86400,10,12,10,12,30]];
 const dates=["2026-11-05","2026-11-05","2026-11-06"];
 assert.deepEqual(intradayAverage(bars,dates),[2,3,12]);
 const option=marketChartOption(bars,"five",[5,10,20],readPalette(),dates) as any;
 assert.equal(option.series.filter((s:any)=>s.type==="line").length,2);
 assert.deepEqual(option.series[0].markLine.data.slice(0,2),[{xAxis:2},{yAxis:1}]);
});
import { fiveDayScale } from "../src/verticals/finance/lib/marketChart.ts";
test("五日左右坐标同范围，以起点开盘为0%，缺失基准不生成百分比",()=>{
 const bars=[[0,100,102,99,103,10],[1,102,98,97,104,20]];
 const scale=fiveDayScale(bars)!;
 assert.equal(scale.base,100);assert.ok(scale.min<=98&&scale.max>=102);
 assert.ok(Math.abs((scale.min+scale.max)/2-100)<1e-10);
 const option=marketChartOption(bars,"five",[],readPalette()) as any;
 assert.equal(option.yAxis[0].min,option.yAxis[2].min);assert.equal(option.yAxis[0].max,option.yAxis[2].max);
 assert.match(option.yAxis[2].axisLabel.formatter(100),/0.00/);assert.match(option.yAxis[2].axisLabel.formatter(102),/\+2.00/);
 assert.equal(fiveDayScale([[0,null,1,1,1,1]]),null);
});
import { candlePercentScale } from "../src/verticals/finance/lib/marketChart.ts";
test("日周月K百分比和价格坐标一致，缩放调整范围但不改变基准",()=>{
 const bars=[[0,100,105,90,110,10],[1,105,120,100,130,20],[2,120,125,115,140,30]];
 for(const period of ["day","week","month"]){
  const option=marketChartOption(bars,period,[],readPalette()) as any;
  assert.equal(option.yAxis[0].min,option.yAxis[2].min);assert.equal(option.yAxis[0].max,option.yAxis[2].max);
  assert.match(option.yAxis[2].axisLabel.formatter(120),/\+20.00/);
 }
 const all=candlePercentScale(bars,[],{start:0,end:100})!;
 const tail=candlePercentScale(bars,[],{start:100,end:100})!;
 assert.equal(tail.base,all.base);assert.ok(tail.min>all.min);assert.ok(tail.min<115&&tail.max>140);
});
import { navigatorSegments } from "../src/verticals/finance/lib/marketChart.ts";
test("缩略图按收盘价全范围归一化，下跌向下且缺失数据断开",()=>{
 const points=navigatorSegments([200,150,100],36)[0]!.split(" ").map(p=>p.split(",").map(Number));
 assert.equal(points[0]![1],4);assert.equal(points[2]![1],32);
 assert.equal(navigatorSegments([1,null,2],36).length,2);
 assert.deepEqual(navigatorSegments([null],36),[]);
});
import { visiblePriceMarks } from "../src/verticals/finance/lib/marketChart.ts";
test("高低点随可见区更新，分时使用采样价，末价保持最新收盘",()=>{
 const bars=[[0,100,105,90,110,1],[1,105,120,100,130,1],[2,120,115,99,125,1]];
 const all=visiblePriceMarks(bars,"day",{start:0,end:100});
 assert.deepEqual(all.high,{index:1,value:130});assert.deepEqual(all.low,{index:0,value:90});assert.equal(all.last,115);
 const early=visiblePriceMarks(bars,"day",{start:0,end:0});assert.equal(early.high?.value,110);assert.equal(early.lastVisible,false);
 const sampled=visiblePriceMarks(bars,"five");assert.equal(sampled.high?.value,120);assert.equal(sampled.low?.value,105);
 for(const period of ["intraday","five","m15","h1","h4","day","week","month"]){
  const option=marketChartOption(bars,period,[],readPalette()) as any;
  assert.equal(option.series[0].markPoint.data.length,2);
  assert.ok(option.series[0].markLine.data.some((x:any)=>x.label?.formatter==="115"));
 }
});

test("一分钟分时保留细小波动，较远的昨收不挤压价格区间",()=>{
 const start=Date.parse("2026-11-09T09:30:00+08:00")/1000;
 const bars=[12.30,12.31,12.29].map((price,i)=>[start+i*60,price,price,price,price,10]);
 const option=marketChartOption(bars,"intraday",[],readPalette(),undefined,null,{previousClose:12.85}) as any;
 const [priceAxis,,percentAxis]=option.yAxis;
 assert.ok(priceAxis.min<12.29 && priceAxis.max>12.31);
 assert.ok(priceAxis.max-priceAxis.min<0.1);
 assert.equal(percentAxis.min,priceAxis.min);
 assert.ok(!option.series[0].markLine.data.some((line:{yAxis:number})=>line.yAxis===12.85));
 assert.deepEqual(option.xAxis[1].data,["09:30","09:31","09:32"]);
});
