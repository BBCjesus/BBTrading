import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "../../src/verticals/finance/liteRouter";
import { listDecisions, newDecision, openDecisions, saveDecision } from "../../src/verticals/finance/lib/decisionWorkspace";
import { chatSyncOf, persistChat } from "../../src/core/ai/useAiChat";
import { backend } from "../../src/verticals/finance/lib/backend";
import "../../src/index.css";

const sent: string[] = [];
backend.chat = async (message, session = 'synthetic') => {
  sent.push(message);
  return {session,reply:'虚构上下文验证回答',redacted:0,duration_ms:1};
};
localStorage.setItem('bb-investment-llm',JSON.stringify({provider:'fixture',model:'synthetic',baseURL:'https://invalid.example',apiKey:'SYNTHETIC'}));

async function read() {
  const db = await openDecisions();
  try { return await listDecisions(db); } finally { db.close(); }
}
async function main() {
  if (!localStorage.getItem('event-capture-fixture')) {
    const db = await openDecisions();
    await saveDecision(db, { ...newDecision(1,'a'), title:'虚构进行中A', notes:{decision:'虚构黑板摘录'}, markets:[],
      aiMessages:[{role:'user',content:'虚构问题'},{role:'assistant',content:'虚构投研回答'}] });
    await saveDecision(db, { ...newDecision(2,'done'), title:'虚构已完成', completedAt:1,
      eventHorizon:{topic:'已完成主题',branches:[]} });
    await saveDecision(db, { ...newDecision(3,'c'), title:'虚构进行中C', markets:[],
      eventHorizon:{topic:'另一个主题',branches:[{id:'branch',name:'资料',entries:[{id:'parent',title:'原条目',detail:'原文'}]},{id:'omit',name:'排除测试分支',entries:[{id:'hidden',title:'不应随轮发送的条目',detail:'排除内容'}]}]} });
    db.close();
    localStorage.setItem('event-capture-fixture','1');
    localStorage.setItem('bb-news-ai-search-tabs:v1',JSON.stringify([{id:'tab',query:'虚构资讯搜索',createdAt:1,runs:[{id:'run',createdAt:1}],activeRunId:'run'}]));
    localStorage.setItem('bb-news-ai-search-active','tab');
    persistChat('news-ai-search-run',chatSyncOf('news-ai-search-run',[]),[{role:'user',content:'虚构资讯问题'},{role:'assistant',content:'资讯搜索虚构回答\n\n[虚构资料链接](https://example.com/evidence)'}]);
  }
  Object.assign(window,{captureCheck:{read,sent}});
  createRoot(document.getElementById('root')!).render(<RouterProvider router={router}/>);
}
void main();
