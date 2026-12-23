export function About() {
  return <section className="mx-auto max-w-3xl space-y-6 py-6">
    <div><p className="text-xs text-muted-foreground">个人投研工作台</p>
      <h1 className="mt-2 text-3xl font-semibold">BBTrading</h1>
      <p className="mt-3 text-sm text-muted-foreground">在一个工作台中查看行情、整理资讯、维护决策卡与研究记录。</p></div>
    <div className="rounded-lg border border-border p-5 space-y-3">
      <h2 className="text-lg font-medium">本机数据</h2>
      <p className="text-sm text-muted-foreground">业务文件保存在本机正式实例中。决策卡与部分对话保存在当前浏览器，请通过设置中的“数据与备份”保存和恢复。</p>
    </div>
  </section>;
}
