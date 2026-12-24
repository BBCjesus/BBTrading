import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {News} from '../../src/verticals/finance/pages/News';
import '../../src/index.css';
const test={requests:[] as string[]};(window as any).newsTest=test;
window.fetch=async input=>{const url=String(input);test.requests.push(url);if(url.includes('/news-watch'))return Response.json({items:[]});if(url.includes('/news-hub?'))return Response.json({items:[{id:'fixture',title:'虚构独立资讯',body:'测试',time:new Date().toISOString(),source:'虚构来源',url:'https://example.com',kind:'flash',symbol:'',important:true}],sources:[{source:'虚构来源',ok:true,count:1}],fetched_at:Date.now()/1000,note:'虚构数据'});throw Error('Unexpected request: '+url);};
createRoot(document.getElementById('root')!).render(<BrowserRouter><News/></BrowserRouter>);
