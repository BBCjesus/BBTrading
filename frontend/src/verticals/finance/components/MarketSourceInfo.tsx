const rows = [
  ["A 股报价、指数", "腾讯财经 → 东方财富", "报价时间以来源为准，不承诺逐笔实时。"],
  ["A 股、港股历史走势", "腾讯财经 → 东方财富", "股票日/周/月按前复权；指数不复权。分钟覆盖视品种而定，分时单独注明口径。"],
  ["A 股分时与分钟K线", "东方财富 → 新浪财经分钟备源", "新浪备用提供1分钟分时、5分钟采样及15分钟、1小时K线，均不复权；保留来源时间和成交量单位，不拼接其他来源。不足5个交易日不补造。"],
  ["北证50历史走势", "腾讯 → 东方财富 → 新浪 bj899050 日K备用", "指数不复权；新浪最多读取1023条日K，周/月按同源日K聚合，不拼接其他来源。不以ETF代替指数。"],
  ["全球主要指数", "腾讯报价；新浪、东方财富历史；韩国KOSPI200可用Naver原生备源", "按指数代码匹配，不以纳斯达克100替代纳斯达克综合；目前核验日/周/月走势，不提供未经核对的分钟口径。"],
  ["日经225", "东方财富报价 → 新浪 b_NKY；历史东财 → 新浪 NKY", "新浪为延迟参考报价，保留来源日期与时钟；不使用无日期的旧日经接口，不替换为日经期货。"],
  ["韩国KOSPI200", "东方财富 → Naver KPI200 报价与日/周/月历史", "Naver 为韩国数据源，采用直连，不要求 VPN；当前网络已验证，不保证所有地区可达。严格区分 KOSPI200 与首尔综合指数，报价时间含韩国时区。"],
  ["美元指数", "东方财富；新浪DINIW报价备用", "报价与历史各自独立；历史接口不可用时明确提示，不以美元 ETF 或其他指数代替。"],
  ["黄金、白银、原油", "东方财富优先；新浪参考报价与日频历史备用", "期货为数据商连续参考序列，非现货或 ETF。来源切换不拼接K线，需核对各自滚动口径；不以不同品种替代。"],
  ["美债10年收益率", "东方财富·中美国债收益率", "日频观测，单位为%；涨跌为百分点。不构造日内实时数据。"],
  ["美股个股（增强）", "腾讯 → 东方财富 → 新浪；历史东财优先、Yahoo 后备", "需开启行情增强；部分来源有延迟，失败仅影响对应标的。"],
  ["币安合约（增强）", "币安 USDⓈ-M", "使用对应永续合约；24小时涨跌幅、标记价和资金费率分别展示，不以其他交易所或现货替代。"],
];

const newsRows = [
  ["快讯", "财联社、华尔街见闻", "并列聚合，保留来源及发布时间。"],
  ["A 股公告", "巨潮资讯及原公告", "公告与媒体报道分别标注，以原公告核对。"],
  ["个股新闻、新股与解禁", "东方财富", "媒体报道不等同于公司公告。"],
  ["研报索引", "新浪", "机构观点分别标注，不将转述当作公告。"],
  ["经济日历", "华尔街见闻", "按页面所选日期查看与刷新。"],
];

export function MarketSourceInfo() {
  return <section aria-label="行情与资讯来源说明" className="space-y-4 rounded-lg border border-border p-4 text-sm">
    <h2 className="font-semibold">行情与资讯来源说明（只读）</h2>
    <p className="text-muted-foreground">以下为程序固定的国内优先选源策略，暂不支持手动修改。每次报价和图表的实际来源、数据时间请查看对应页面；获取时间不等于报价时间，也不保证每种网络都能连接。</p>
    <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead><tr className="border-b border-border">{["数据", "主备来源", "口径与限制"].map(title=><th key={title} className="p-2">{title}</th>)}</tr></thead>
      <tbody>{rows.map(([name, sources, note])=><tr key={name} className="border-b border-border/50"><th className="p-2 align-top font-medium">{name}</th><td className="p-2 align-top">{sources}</td><td className="p-2 text-muted-foreground">{note}</td></tr>)}</tbody></table></div>
    <p>来源失败时保留已有数据及其原始时间，明确提示更新失败；没有数据时显示缺失，不填零或演示价格，不把不同品种拼成同一走势。</p>
    <div className="space-y-2 border-t border-border pt-3">
      <h3 className="font-medium">资讯来源</h3>
      <div className="overflow-x-auto"><table aria-label="资讯来源" className="w-full min-w-[640px] text-left text-xs"><thead><tr className="border-b border-border">{["数据", "来源", "说明"].map(title=><th key={title} scope="col" className="p-2">{title}</th>)}</tr></thead>
        <tbody>{newsRows.map(([name, sources, note])=><tr key={name} className="border-b border-border/50"><th scope="row" className="p-2 align-top font-medium">{name}</th><td className="p-2 align-top">{sources}</td><td className="p-2 text-muted-foreground">{note}</td></tr>)}
          <tr className="border-b border-border/50"><th scope="row" className="p-2 align-top font-medium">港股公告原文</th><td className="p-2 align-top"><a href="https://www.hkexnews.hk/index_c.htm" target="_blank" rel="noreferrer" className="text-primary underline">港交所披露易</a></td><td className="p-2 text-muted-foreground">仅提供原文核对入口，尚未自动抓取港股公告列表。</td></tr>
        </tbody></table></div>
      <p className="text-muted-foreground">资讯、宏观日历与A股自选公告均采用国内来源直连，不受行情增强开关影响。打开栏目时按需获取，可手动刷新；报纸支持手动出刊及默认关闭的自动计划，只有用户启用计划后才按周期调用出刊AI。来源失败或覆盖不完整不代表“没有消息”。</p>
    </div>
    <p className="text-muted-foreground">美股个股与币安合约增强开关位于行情页“管理标的”，默认关闭。它只控制页面行情入口和自动取数，投研 GPT 仍可查询相关资料，也不会替你更换 AI 模型。</p>
  </section>;
}
