export type CalendarEntry = {
  id: string;
  day: string;
  time?: string;
  kind: "data" | "event";
  region: string;
  title: string;
  source: string;
  url: string;
  keywords?: string[];
  result?: string;
  detail?: string;
};

const bls = "https://blsmon1.bls.gov/schedule/2026/home.htm";
const fed = "https://www.federalreserve.gov/newsevents/2026-november.htm";
const jin10 = "https://xnews.jin10.com/details/234641";

export const newspaperFollowups: CalendarEntry[] = [
  { id: "goolsbee", day: "2026-11-09", time: "23:00", kind: "event", region: "美国", title: "芝加哥联储主席古尔斯比讲话", source: "金十财经日历", url: jin10, keywords: ["美联储", "Goolsbee"] },
  { id: "ny-fed-inflation", day: "2026-11-10", time: "00:00", kind: "data", region: "美国", title: "纽约联储公布一年期通胀预期", source: "金十财经日历", url: jin10 },
  { id: "tariff-extension", day: "2026-11-10", time: "13:01", kind: "event", region: "中国", title: "对美部分加征关税延续暂停措施生效", source: "税则委员会公告", url: "https://gss.mof.gov.cn/gzdt/zhengcefabu/202611/t20261109_4004260.htm" },
];

export const calendarEntries: CalendarEntry[] = [
  ...newspaperFollowups,
  {
    id: "delijia-unlock",
    day: "2026-11-09",
    kind: "event",
    region: "中国",
    title: "德力佳（603092）限售股解禁",
    source: "德力佳上市流通公告",
    url: "https://money.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12687913&stockid=603092",
    keywords: ["锁定期","限售","A股"],
    detail: "约 2.14 亿股首发前股份及战略配售股份上市流通，原限售期届满日遇非交易日，顺延至 11 月 9 日。",
  },
  {
    id: "sien-unlock",
    day: "2026-11-10",
    kind: "event",
    region: "中国",
    title: "芯联集成（688469）限售股解禁",
    source: "芯联集成上市流通公告",
    url: "https://www.cfi.net.cn/p20261030005469.html",
    keywords: ["锁定期","限售","A股"],
    detail: "11.52 亿股上市流通，占总股本约 13.74%。",
  },
  {
    id: "softbank-group",
    day: "2026-11-10",
    time: "14:30",
    kind: "event",
    region: "日本",
    title: "软银集团（9984）公布财报",
    source: "软银集团投资者关系",
    url: "https://group.softbank/en/event/earnings_2026q2",
    keywords: ["业绩","SoftBank Group"],
    detail: "截至 2026 年 9 月 30 日的半年业绩，公告计划于日本时间 15:30 发布。",
  },
  {
    id: "zyp-unlock",
    day: "2026-11-13",
    kind: "event",
    region: "中国",
    title: "中邮科技（688648）限售股解禁",
    source: "中邮科技上市流通公告",
    url: "https://epaper.cs.com.cn/zgzqb/html/2026-11/06/nw.D110000zgzqb_20261106_4-B030.htm",
    keywords: ["锁定期","限售","A股"],
    detail: "控股股东所持 66,471,076 股首发前股份上市流通，占总股本 48.88%，原限售期 36 个月。",
  },
  { id: "us-jobs", day: "2026-11-06", time: "21:30", kind: "data", region: "美国", title: "美国 10 月非农就业报告", source: "美国劳工统计局发布日程", url: bls, result: "新增就业 16.5 万人，失业率 4.1%" },
  { id: "cn-prices", day: "2026-11-09", time: "09:30", kind: "data", region: "中国", title: "中国 10 月 CPI、PPI", source: "国家统计局", url: "https://www.stats.gov.cn/sj/sjjd/202611/t20261109_1965796.html", result: "CPI 同比 +0.7%，PPI 同比 +5.7%" },
  { id: "softbank-corp", day: "2026-11-09", kind: "event", region: "日本", title: "日本软银公司（SoftBank Corp.）公布财报", source: "软银公司公告", url: "https://www.softbank.jp/en/corp/news/press/sbkk/2026/20261109_01/", result: "已发布截至 9 月 30 日的财务结果" },
  { id: "waller", day: "2026-11-10", time: "17:00", kind: "event", region: "美国", title: "美联储理事沃勒谈经济前景", source: "美联储官方日历", url: fed, keywords: ["Waller", "利率"] },
  { id: "us-cpi", day: "2026-11-10", time: "21:30", kind: "data", region: "美国", title: "美国 10 月 CPI", source: "美国劳工统计局", url: "https://www.bls.gov/news.release/CPI.htm", keywords: ["通胀"] },
  { id: "eia-steo", day: "2026-11-11", time: "01:00", kind: "event", region: "美国", title: "EIA 短期能源展望", source: "EIA 发布日程（通常在 01:00–01:15）", url: "https://www.eia.gov/outlooks/steo/release_schedule.php", keywords: ["原油", "油价"] },
  { id: "uk-gdp", day: "2026-11-12", time: "15:00", kind: "data", region: "英国", title: "英国第三季度 GDP 初值", source: "英国国家统计局", url: "https://www.ons.gov.uk/releasecalendar?keywords=GDP&release-type=type-upcoming&sort=date-newest" },
  { id: "us-ppi", day: "2026-11-13", time: "21:30", kind: "data", region: "美国", title: "美国 10 月 PPI", source: "美国劳工统计局发布日程", url: bls, keywords: ["通胀"] },
  { id: "nvidia-earnings", day: "2026-11-18", time: "06:00", kind: "event", region: "美国", title: "英伟达第三财季财报电话会", source: "英伟达投资者关系", url: "https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Sets-Conference-Call-for-Third-Quarter-Financial-Results/default.aspx", keywords: ["NVIDIA", "NVDA"] },
  { id: "fomc-minutes", day: "2026-11-19", time: "03:00", kind: "event", region: "美国", title: "美联储公布 10 月议息会议纪要", source: "美联储官方日历", url: fed, keywords: ["FOMC", "加息", "降息"] },
];
