import { navigatorSegments } from "@/lib/marketChart";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import * as echarts from "echarts/core";
import { LineChart, BarChart, HeatmapChart, CandlestickChart, CustomChart } from "echarts/charts";
import {
  GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkPointComponent,
  VisualMapContinuousComponent, DataZoomInsideComponent, DataZoomSliderComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

// 按需注册：全量 echarts 约 1MB，这里只打包用到的折线 / 柱状 / 热力图 / K 线与基础组件。
// 热力图要配连续型 visualMap；长序列（回测净值、K 线）要配缩放条。
echarts.use([
  LineChart, BarChart, HeatmapChart, CandlestickChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkPointComponent,
  VisualMapContinuousComponent, DataZoomInsideComponent, DataZoomSliderComponent, CanvasRenderer,
]);

type PlotPoint = [index: number, price: number, offset: number];
const priceAxes = { xAxisIndex: 0, yAxisIndex: 0 };

function pixelToPoint(chart: echarts.ECharts, pixel: [number, number], allowOutside = false): PlotPoint | undefined {
  if (!allowOutside && !chart.containPixel({ gridIndex: 0 }, pixel)) return;
  const [index, price] = chart.convertFromPixel(priceAxes, pixel);
  if (index === undefined || price === undefined || !Number.isFinite(index) || !Number.isFinite(price)) return;
  // Keep the nearest candle index as the anchor, and store the in-between x position
  // as an offset. Requiring an integer data coordinate made drawings snap back unless
  // the pointer landed exactly on a candle center.
  const anchorIndex = Math.round(index);
  const center = chart.convertToPixel(priceAxes, [anchorIndex, price])[0];
  const next = chart.convertToPixel(priceAxes, [anchorIndex + 1, price])[0];
  if (center === undefined || next === undefined) return;
  const step = next - center;
  return [anchorIndex, price, step ? (pixel[0] - center) / step : 0];
}

export type PlotCoordinates = {
  toData: (pixel: [number, number]) => PlotPoint | undefined;
  toPixel: (point: PlotPoint) => [number, number] | undefined;
};

interface Props {
  coordinates?: Ref<PlotCoordinates>;
  option: echarts.EChartsCoreOption;
  height?: number;
  navigator?: {values:(number|null)[];left:number;right:number;height:number};
  onZoomPercent?: (zoom: {start:number;end:number}) => void;
  onDrawingSelect?: (id: string | undefined, edit: boolean) => void;
  onDrawingMove?: (id: string, part: "text" | "start" | "end" | "line", point: PlotPoint) => boolean;
  onPlotClick?: (index: number, price: number) => void;
  onAxisIndex?: (index: number) => void;
}

// 轻量 ECharts 容器：初始化 / 跟随窗口 resize / 卸载时 dispose。
// 主题策略：容器本身不感知亮暗色。调用方要么在 option 里用两种模式都可读的颜色，
// 要么像回测图表那样读 CSS 颜色令牌、主题切换时重算 option。
export function EChart({ option, height = 300, onAxisIndex, onZoomPercent, navigator, onPlotClick, onDrawingMove, coordinates, onDrawingSelect }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const moveDrawing = useRef(onDrawingMove);
  const selectDrawing = useRef(onDrawingSelect);
  useEffect(() => { moveDrawing.current = onDrawingMove; }, [onDrawingMove]);
  useEffect(() => { selectDrawing.current = onDrawingSelect; }, [onDrawingSelect]);
  const drawingDragEnabled = Boolean(onDrawingMove);
  useImperativeHandle(coordinates, () => ({
    toData(pixel) {
      if (inst.current) return pixelToPoint(inst.current, pixel);
    },
    toPixel([index, price, offset]) {
      const chart = inst.current;
      if (!chart) return;
      const [center, y] = chart.convertToPixel(priceAxes, [index, price]);
      const next = chart.convertToPixel(priceAxes, [index + 1, price])[0];
      if (center === undefined || y === undefined || next === undefined) return;
      const x = center + offset * (next - center);
      if (chart.containPixel({ gridIndex: 0 }, [x, y])) return [x, y];
    },
  }), []);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current);
    // ResizeObserver 而非 window.resize：侧栏收起/展开改变容器宽度时
    // 并不触发窗口 resize 事件，只监听 window 会让图表保持旧尺寸被裁切
    const ro = new ResizeObserver(() => inst.current?.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      inst.current?.dispose();
      inst.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = inst.current;
    if (!chart || !onDrawingSelect) return;
    const renderer = chart.getZr();
    type DrawingTarget = { name?: string; parent?: DrawingTarget | null };
    function pick(target: DrawingTarget | undefined, edit: boolean, offsetX: number, offsetY: number) {
      let element = target;
      while (element) {
        const id = /^(?:market-text|market-drawing|market-line-hit|market-line|market-endpoint:(?:start|end)):(.+)$/.exec(element.name ?? "")?.[1];
        if (id) { onDrawingSelect?.(id, edit); return; }
        element = element.parent ?? undefined;
      }
      if (chart?.containPixel({ gridIndex: 0 }, [offsetX, offsetY])) {
        // Axis pointers and other chart graphics may win the regular hit test.
        const hit = renderer.storage.getDisplayList().slice().reverse().find(item =>
          /^(?:market-text|market-line-hit|market-endpoint:(?:start|end)):/u.test(item.name ?? "") && item.contain(offsetX, offsetY));
        if (hit) { pick(hit, edit, offsetX, offsetY); return; }
      }
      if (!edit) onDrawingSelect?.(undefined, false);
    }
    type DrawingClick = { target?: DrawingTarget; offsetX: number; offsetY: number };
    const click = (event: DrawingClick) => pick(event.target, false, event.offsetX, event.offsetY);
    const doubleClick = (event: DrawingClick) => pick(event.target, true, event.offsetX, event.offsetY);
    renderer.on("click", click);
    renderer.on("dblclick", doubleClick);
    return () => { renderer.off("click", click); renderer.off("dblclick", doubleClick); };
  }, [onDrawingSelect]);
  useEffect(() => {
    const chart = inst.current;
    if (!chart || !onAxisIndex) return;
    const handler = (event: unknown) => {
      const axes = (event as { axesInfo?: { value?: unknown; seriesDataIndices?: { dataIndex?: number }[] }[] }).axesInfo;
      const axis = axes?.[0];
      const index = axis?.seriesDataIndices?.[0]?.dataIndex ?? axis?.value;
      if (typeof index === "number" && Number.isInteger(index) && index >= 0) onAxisIndex(index);
    };
    chart.on("updateAxisPointer", handler);
    return () => { chart.off("updateAxisPointer", handler); };
  }, [onAxisIndex]);

  useEffect(() => {
    const chart = inst.current;
    if (!chart || !onPlotClick) return;
    const renderer = chart.getZr();
    const click = ({ offsetX, offsetY }: { offsetX: number; offsetY: number }) => {
      const pixel = [offsetX, offsetY];
      if (!chart.containPixel({ gridIndex: 0 }, pixel)) return;
      const [index, price] = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, pixel);
      if (index !== undefined && price !== undefined && Number.isInteger(index) && Number.isFinite(price)) onPlotClick(index, price);
    };
    renderer.on("click", click);
    return () => { renderer.off("click", click); };
  }, [onPlotClick]);

  useEffect(() => {
    const chart = inst.current;
    if (!chart || !drawingDragEnabled) return;
    const renderer = chart.getZr();
    type DrawingElement = { name?: string; parent?: DrawingElement | null; x?: number; y?: number; draggable?: boolean; cursor?: string; attr: (attrs: { x: number; y: number }) => void; transformCoordToGlobal: (x: number, y: number) => number[] };
    type PointerEvent = { target?: DrawingElement; offsetX: number; offsetY: number; stop?: () => void };
    let drawingDrag: { id: string; part: "text" | "start" | "end"; element: DrawingElement; x: number; y: number; startX: number; startY: number; moved: boolean } | undefined;
    const findDragTarget = (target?: DrawingElement) => {
      let element = target;
      while (element) {
        const text = /^market-text:(.+)$/.exec(element.name ?? "");
        if (text) return { id: text[1]!, part: "text" as const };
        const endpoint = /^market-endpoint:(start|end):(.+)$/.exec(element.name ?? "");
        if (endpoint) return { id: endpoint[2]!, part: endpoint[1] as "start" | "end" };
        element = element.parent ?? undefined;
      }
    };
    const pointerDown = (event: PointerEvent) => {
      const target = findDragTarget(event.target);
      const element = event.target;
      if (!target || !element) return;
      drawingDrag = { ...target, element, x: event.offsetX, y: event.offsetY, startX: element.x ?? event.offsetX, startY: element.y ?? event.offsetY, moved: false };
      event.stop?.();
    };
    const pointerMove = (event: PointerEvent) => {
      if (!drawingDrag) return;
      drawingDrag.moved ||= Math.abs(event.offsetX - drawingDrag.x) + Math.abs(event.offsetY - drawingDrag.y) > 2;
      if (!drawingDrag.moved) return;
      drawingDrag.element.attr({ x: drawingDrag.startX + event.offsetX - drawingDrag.x, y: drawingDrag.startY + event.offsetY - drawingDrag.y });
      event.stop?.();
    };
    const pointerUp = (event: PointerEvent) => {
      const drag = drawingDrag;
      if (!drag) return;
      drawingDrag = undefined;
      if (!drag.moved) { selectDrawing.current?.(drag.id, false); event.stop?.(); return; }
      // Text may sit in a transformed custom-series group. Endpoints use the
      // pointer's canvas position so overlapping chart graphics cannot alter it.
      const [x, y] = drag.part === "text" ? drag.element.transformCoordToGlobal(0, 0) : [event.offsetX, event.offsetY];
      const point = Number.isFinite(x) && Number.isFinite(y) ? pixelToPoint(chart, [x, y] as [number, number], true) : undefined;
      if (!point || !moveDrawing.current?.(drag.id, drag.part, point)) {
        drag.element.attr({ x: drag.startX, y: drag.startY });
      }
      event.stop?.();
    };
    renderer.on("mousedown", pointerDown);
    renderer.on("mousemove", pointerMove);
    renderer.on("mouseup", pointerUp);
    const attach = () => {
      renderer.storage.traverse(element => {
        const textId = /^market-text:(.+)$/.exec(element.name ?? "")?.[1];
        const endpoint = /^market-endpoint:(start|end):(.+)$/.exec(element.name ?? "");
        const lineId = /^market-line:(.+)$/.exec(element.name ?? "")?.[1];
        const id = textId ?? endpoint?.[2] ?? lineId;
        if (textId || endpoint) {
          element.draggable = false;
          if ("cursor" in element) element.cursor = "move";
          return;
        }
        if (!id || element.draggable) return;
        const part = endpoint?.[1] === "start" ? "start" : endpoint ? "end" : lineId ? "line" : "text";
        let origin = [element.x, element.y];
        element.draggable = true;
        element.attr({ silent: false });
        if ("cursor" in element) element.cursor = "move";
        element.ondragstart = () => { origin = [element.x, element.y]; };
        element.ondragend = () => {
          const pixel: [number, number] = [element.x, element.y];
          if (pixel[0] === origin[0] && pixel[1] === origin[1]) return;
          const point = pixelToPoint(chart, pixel);
          if (!point || !moveDrawing.current?.(id, part, point)) {
            element.attr({ x: origin[0], y: origin[1] });
          }
        };
      });
    };
    chart.on("rendered", attach);
    attach();
    return () => {
      chart.off("rendered", attach);
      renderer.off("mousedown", pointerDown);
      renderer.off("mousemove", pointerMove);
      renderer.off("mouseup", pointerUp);
    };
  }, [drawingDragEnabled]);

  useEffect(() => {
    const chart=inst.current;
    if(!chart||!onZoomPercent)return;
    const handler=(event:unknown)=>{
      const e=event as {start?:number;end?:number;batch?:{start?:number;end?:number}[]};
      const z=e.batch?.[0]??e;
      if(typeof z.start==="number"&&typeof z.end==="number")onZoomPercent({start:z.start,end:z.end});
    };
    chart.on("datazoom",handler);
    return()=>{chart.off("datazoom",handler);};
  },[onZoomPercent]);

  useEffect(() => {
    // notMerge=true：整份替换，避免旧 series 残留（刷新后型号增减时）
    // 配置有误时 ECharts 会同步抛错；在 effect 里不接住会让 React 卸掉整页，只剩一片空白
    try {
      inst.current?.setOption(option, true);
      setFailed(false);
    } catch (e) {
      console.error("图表渲染失败", e);
      setFailed(true);
    }
  }, [option]);

  return (
    <div className="relative" style={{ height }}>
      <div ref={ref} style={{ height }} />
      {navigator && <svg aria-label="全部已加载历史的收盘价缩略图" role="img" viewBox={`0 0 1000 ${navigator.height}`} preserveAspectRatio="none" className="pointer-events-none absolute" style={{left:navigator.left,right:navigator.right,bottom:0,width:`calc(100% - ${navigator.left+navigator.right}px)`,height:navigator.height}}>
        {navigatorSegments(navigator.values,navigator.height).map((points,i)=><polyline key={i} points={points} fill="none" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" className="text-sky-400/70"/>)}
      </svg>}
      {failed && <p className="absolute inset-0 grid place-items-center text-xs text-muted-foreground">这张图没有画出来，数据见报告正文</p>}
    </div>
  );
}
