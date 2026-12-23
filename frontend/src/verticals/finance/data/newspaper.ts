import { newspaperFollowups, type CalendarEntry } from "./calendarEntries";

export type Edition = "hourly" | "daily" | "weekly";

type Story = {
  eventId: string;
  time: string;
  title: string;
  facts: string;
  market?: { text: string; source?: { label: string; url: string } };
  reading: string;
  source: { label: string; url: string };
  backgroundSources?: { label: string; url: string }[];
};

export type NewspaperIssue = {
  generatedAt?: string;
  writer?: { provider: string; model: string };
  id: string;
  edition: Edition;
  publishedAt: string;
  label: string;
  window: string;
  stories: Story[];
  summary: string;
  followup?: string;
  coverage?: string;
  upcoming?: CalendarEntry[];
};

export const newspaperIssues: NewspaperIssue[] = [
  {
    id: "2026-11-09-16",
    edition: "hourly",
    publishedAt: "2026-11-09T16:00:00+08:00",
    label: "11月9日 16:00 刊",
    window: "11月9日 12:00–16:00",
    stories: [
      {
        eventId: "hormuz",
        time: "15:59",
        title: "伊朗外交部重申霍尔木兹海峡重开方案",
        facts: "财联社 11 月 9 日 15:59 转引央视国际时讯称，伊朗外交部发言人巴加埃重申，美方先履行相关措施，随后海峡恢复通航。伊朗外长已于 11 月 1 日公开谈及这项“两日计划”。",
        market: {
          text: "14:16，布伦特原油 2027 年 1 月合约报 96.92 美元/桶，日内跌 1.42%。这笔报价早于 15:59 的快讯。16:00 截稿时，尚未核实发布后同一合约或相关股票的报价。",
          source: { label: "油价盘中报道", url: "https://finance.sina.cn/usstock/mggd/2026-11-09/detail-iniycmtu6264350.d.html?cid=76556&node_id=76556&vt=4&wm=3186_a111" },
        },
        reading: "下一期先看同一布伦特合约较消息前继续下跌还是回稳，再看仍在交易的油气股和航空股是否出现分化。若通航恢复预期升温，油价走低可能压低油企的收入预期，同时缓解航空公司的燃油成本压力。美方回应和实际通航仍待确认。",
        source: { label: "财联社转央视国际时讯 · 11月9日 15:59", url: "https://m.cls.cn/telegraph?id=1233295" },
        backgroundSources: [{ label: "方案前情 · 央视新闻 11月2日", url: "https://news.cri.cn/20261102/41c19161-f0b4-4100-94c9-4372b771ff75.html" }],
      },
      {
        eventId: "cn-market-2026-11-09",
        time: "15:00",
        title: "A 股午后转弱，创业板翻绿",
        facts: "午间创业板指涨 0.56%，约 2,700 只个股下跌。到收盘，沪指涨 0.32%，深成指和创业板指均跌 0.27%，下跌个股增至超过 3,100 只。煤炭和 PCB（印制电路板）仍有相对强势表现。",
        reading: "午间的板块活跃没有扩散成更广泛的上涨。沪指虽然收红，创业板午后翻绿、下跌家数增加，都显示盘面走弱。接下来观察强势板块能否带动更多个股上涨，以及成交能否回升。",
        source: { label: "A 股收评", url: "https://www.fx168news.com/article/1113701" },
        backgroundSources: [
          { label: "同花顺午间行情", url: "https://m.10jqka.com.cn/20261109/c681599440.shtml" },
          { label: "财联社板块午报", url: "https://www.cls.cn/detail/2528716" },
        ],
      },
      {
        eventId: "us-tariffs-2026-11",
        time: "12:04",
        title: "对美部分加征关税延续暂停两个月",
        facts: "11月10日 13:01 起，原 24% 的对美加征关税继续暂停两个月，10% 的加征税率保留。",
        reading: "政策已有明确生效时间，后续重点看两个月窗口临近时有无新公告。",
        source: { label: "国务院关税税则委员会公告", url: "https://gss.mof.gov.cn/gzdt/zhengcefabu/202611/t20261109_4004260.htm" },
      },
    ],
    summary: "伊方重申海峡通航方案，国内市场则从午间普遍收红转向收盘分化。接下来重点看通航安排有无双方确认，以及国内市场的上涨范围能否扩大。",
    upcoming: newspaperFollowups,
  },
  {
    id: "2026-11-09-12",
    edition: "hourly",
    publishedAt: "2026-11-09T12:00:00+08:00",
    label: "11月9日 12:00 刊",
    window: "11月9日 08:00–12:00",
    stories: [
      {
        eventId: "nvidia-board-review",
        time: "09:00",
        title: "英伟达董事会启动调查，股价夜盘跌逾 3%",
        facts: "黄仁勋承认婚外情后，英伟达董事会启动调查。公司称他将继续担任 CEO。",
        market: { text: "09:00，财联社报道英伟达美股夜盘跌逾 3%。这是消息公开后观察到的夜盘走势，具体跌幅受多种因素影响。" },
        reading: "后续关注董事会调查的范围和新增披露，以及常规交易时段的股价表现。",
        source: { label: "财联社夜盘快讯", url: "https://news.sina.com.cn/w/2026-11-09/doc-iniyauwh6684619.shtml" },
      },
      {
        eventId: "cn-prices-2026-10",
        time: "09:30",
        title: "中国 10 月 CPI 同比上涨 0.7%，PPI 上涨 5.7%",
        facts: "国家统计局公布，10 月 CPI 环比持平，PPI 环比上涨 0.7%。",
        reading: "消费端和生产端的价格变化幅度差距较大。后续跟踪上涨是否扩散到更多行业，以及核心 CPI 的变化。",
        source: { label: "国家统计局解读", url: "https://www.stats.gov.cn/sj/sjjd/202611/t20261109_1965796.html" },
      },
      {
        eventId: "cn-market-2026-11-09",
        time: "11:30",
        title: "A 股三大指数午间收红，个股表现分化",
        facts: "午间沪指涨 0.46%，创业板指涨 0.56%。同花顺统计约 2,650 只个股上涨、约 2,700 只下跌。",
        reading: "指数走强时，个股上涨范围有限。午后看强势板块能否带动更多股票上涨。",
        source: { label: "同花顺午间行情", url: "https://m.10jqka.com.cn/20261109/c681599440.shtml" },
      },
    ],
    summary: "上午值得继续跟踪的是英伟达的治理事件、国内价格数据的分化，以及 A 股午后的市场广度。",
  },
];
