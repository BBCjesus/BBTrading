"""Bounded, read-only news adapters for the local news screen; no disk archive."""
import concurrent.futures
import hashlib
import html
import json
import math
import re
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
import requests
from urllib.parse import urlsplit

TZ = ZoneInfo('Asia/Shanghai')
SOURCE_ROOT = Path(__file__).resolve().parents[2] / 'research/skills/data-access/scripts'
sys.path.insert(0, str(SOURCE_ROOT))

def json_safe(value):
 if isinstance(value,float) and not math.isfinite(value):return None
 if isinstance(value,dict):return {k:json_safe(v) for k,v in value.items()}
 if isinstance(value,list):return [json_safe(v) for v in value]
 return value

def plain(value, limit=1800):
 return html.unescape(re.sub(r'<[^>]*>', '', str(value or ''))).strip()[:limit]

def safe_url(value):
 value=str(value or '')
 return value if value.startswith(('https://','http://')) else ''

def item(title, body, stamp, source, url, kind='flash', important=False, symbol='', identity=''):
 title, body = plain(title,240), plain(body)
 return {'id':hashlib.sha256(f'{source}|{identity or url}|{stamp}|{title}'.encode()).hexdigest()[:24], 'title':title or body[:100], 'body':body,'time':stamp,'source':source,'url':safe_url(url),'kind':kind,'important':bool(important),'symbol':symbol}

DIRECT_NEWS_HOSTS = frozenset(('m.cls.cn', 'api-one-wscn.awtmt.com', 'www.cninfo.com.cn'))

def request(url, params=None, data=None):
 host=urlsplit(url).hostname
 if host not in DIRECT_NEWS_HOSTS:raise ValueError('Unsupported news host')
 referer='https://www.cls.cn/' if host=='m.cls.cn' else 'https://wallstreetcn.com/' if host=='api-one-wscn.awtmt.com' else 'https://www.cninfo.com.cn/new/disclosure'
 with requests.Session() as session:
  session.trust_env=False
  response=session.request('POST' if data is not None else 'GET',url,params=params,data=data,headers={'User-Agent':'Mozilla/5.0','Referer':referer},timeout=(4,10))
 response.raise_for_status()
 return response

def get(url,params=None):
 return request(url,params).json()


def flash_cls():
 response=request('https://m.cls.cn/telegraph')
 response.raise_for_status()
 page=response.content.decode('utf-8')
 state=re.search(r'__NEXT_DATA__\s*=\s*',page)
 if not state:raise ValueError('missing telegraph data')
 payload,_=json.JSONDecoder().raw_decode(page,state.end())
 rows=payload['props']['initialState']['roll_data']
 if not isinstance(rows,list) or not rows:raise ValueError('empty feed')
 result=[]
 for r in rows:
  if not r.get('ctime'):continue
  result.append(item(r.get('title'),r.get('content') or r.get('brief'),datetime.fromtimestamp(r['ctime'],TZ).isoformat(),'财联社',f"https://www.cls.cn/detail/{r['id']}" if r.get('id') else 'https://www.cls.cn/telegraph',important=r.get('level') in ('A','B'),identity=str(r.get('id',''))))
 return result

def flash_wscn():
 rows=get('https://api-one-wscn.awtmt.com/apiv1/content/lives',{'channel':'global-channel','limit':80})['data']['items']
 if not rows:raise ValueError('empty feed')
 return [item(r.get('title'),r.get('content_text'),datetime.fromtimestamp(r['display_time'],TZ).isoformat(),'华尔街见闻',r.get('uri'),important=(r.get('score') or 0)>=2,identity=str(r.get('id',''))) for r in rows]

def unique(rows):
 seen=set();out=[]
 for r in sorted(rows,key=lambda r:r.get('time',''),reverse=True):
  key=re.sub(r'\s+','',r['title'])
  if key and key not in seen:seen.add(key);out.append(r)
 return out[:160]

def flash():
 rows=[];states=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
  tasks=[('财联社',pool.submit(flash_cls)),('华尔街见闻',pool.submit(flash_wscn))]
  for source,task in tasks:
   try:
    got=task.result();rows.extend(got);states.append({'source':source,'ok':True,'count':len(got)})
   except Exception:states.append({'source':source,'ok':False,'message':'连接或解析失败，请稍后重试；不代表没有消息'})
 return {'items':unique(rows),'sources':states,'note':'公开快讯摘要，按来源发布时间排序；重要标记沿用来源。当前批次有数量上限，非完整历史归档。'}

def calendar(day):
 start=datetime.strptime(day,'%Y-%m-%d').replace(tzinfo=TZ)
 end=start+timedelta(days=7)
 data=get('https://api-one-wscn.awtmt.com/apiv1/finance/macrodatas',{'start':int(start.timestamp()),'end':int(end.timestamp())-1})
 rows=(data.get('data') or {}).get('items')
 if data.get('code')!=20000 or not isinstance(rows,list):raise ValueError('Invalid calendar response')
 if not rows and start.date()<=datetime.now(TZ).date():raise ValueError('Unexpected empty calendar week')
 items=[]
 for row in rows:
  stamp=row.get('public_date');level=row.get('importance')
  if isinstance(stamp,bool) or not isinstance(stamp,(int,float)) or not row.get('id'):raise ValueError('Missing calendar time or ID')
  when=datetime.fromtimestamp(stamp,TZ)
  if not start<=when<end or isinstance(level,bool) or level not in (1,2,3,4):raise ValueError('Mismatched calendar range or importance')
  kind={'FD':'data','FE':'event'}.get(row.get('calendar_type'))
  if not kind:continue
  n=item(row.get('title'),row.get('event'),when.isoformat(),'华尔街见闻','https://wallstreetcn.com/calendar','calendar',level>=3,identity=str(row['id']))
  n.update({key:None if row.get(key) in (None,'') else row.get(key) for key in ('country','actual','forecast','previous','revised','unit','period')})
  n.update(calendar_kind=kind,importance=level)
  items.append(n)
 return {'items':sorted(items,key=lambda n:n['time']),'sources':[{'source':'华尔街见闻','ok':True,'count':len(items)}],'note':f'{start.date()} 至 {(end-timedelta(days=1)).date()}，北京时间；预期和前值不是实际结果。'}


def announcements(symbol,category):
 rows=get('https://www.cninfo.com.cn/new/data/szse_stock.json').get('stockList')
 if not isinstance(rows,list):raise ValueError('Missing stock mapping')
 org=next((r.get('orgId') for r in rows if r.get('code')==symbol),None)
 if not org:raise ValueError('Stock not in official mapping')
 payload={'stock':f'{symbol},{org}','tabName':'fulltext','pageSize':'30','pageNum':'1','column':'','category':'','plate':'','seDate':'','searchkey':'','secid':'','sortName':'','sortType':'','isHLtitle':'true'}
 data=request('https://www.cninfo.com.cn/new/hisAnnouncement/query',data=payload).json()
 if 'announcements' not in data or data.get('announcements') is not None and not isinstance(data['announcements'],list):raise ValueError('Invalid announcements response')
 result=[]
 for row in data.get('announcements') or []:
  if row.get('secCode')!=symbol:raise ValueError('Wrong announcement stock')
  stamp=row.get('announcementTime')
  if not isinstance(stamp,(int,float)) or isinstance(stamp,bool) or not row.get('announcementId'):raise ValueError('Missing announcement identity/time')
  title=plain(row.get('announcementTitle'));major=bool(re.search('重大|重组|收购|减持|增持|诉讼|停牌|复牌|业绩|分红|合同|回购',title))
  if category=='major' and not major:continue
  result.append(item(title,'',datetime.fromtimestamp(stamp/1000,TZ).date().isoformat(),'巨潮资讯·公司公告',f"https://www.cninfo.com.cn/new/disclosure/detail?annoId={row['announcementId']}",'announcement',major,symbol,identity=str(row['announcementId'])))
 return {'items':result,'sources':[{'source':'巨潮资讯·公司公告','ok':True,'count':len(result)}],'note':'最近30条公告索引；日期为披露日，非精确发布时间，请核对原公告。'}


def stock(symbol,category):
 if not re.fullmatch(r'\d{6}',symbol):return {'items':[],'sources':[],'note':'第一版逐只公告、问答和研报覆盖A股；指数、港美股及币安合约尚未接入，不替换成其他标的。'}
 if category in ('announcements','major'):
  return announcements(symbol,category)
 if category=='questions':
  if symbol.startswith(('6','9')):
   from sources.astock_ported import sse_e_interaction
   result=sse_e_interaction(code=symbol,kind='answered',page=1,page_size=20)
   rows=result.to_dict('records')
   out=[item(r.get('question'),f"公司回复：{r.get('answer') or '暂未提供回复'}",str(r.get('answer_time') or r.get('question_time') or '').replace(' ','T')+':00+08:00','上证e互动','https://sns.sseinfo.com/','question',False,symbol,identity=str(r.get('id',''))) for r in rows]
   return {'items':out,'sources':[{'source':'上证e互动','ok':True,'count':len(out)}],'note':'沪市最近已回复问答，首次定位公司可能较慢；时间优先为回复时间。公司回复不等于事项已实现。'}
  from sources.cninfo import cninfo_irm
  rows=cninfo_irm(symbol,page_size=20)
  out=[item(r.get('question'),f"公司回复：{r.get('answer') or '暂未提供回复'}",str(r.get('ask_time','')).replace(' ','T')+':00+08:00' if r.get('ask_time') else '', '巨潮互动易','https://irm.cninfo.com.cn/','question',False,symbol) for r in rows if str(r.get('code',''))==symbol]
  return {'items':out,'sources':[{'source':'巨潮互动易','ok':True,'count':len(out)}],'note':'时间为提问时间，非回复时间；公司回复不等于事项已实现。交易所覆盖取决于源接口，空列表不能据此认定没有问答。'}
 if category=='reports':
  from sources.astock_ported import sina_research_reports
  result=sina_research_reports(code=symbol,page=1)
  rows=result.to_dict('records') if hasattr(result,'to_dict') else result
  out=[item(r.get('title'),f"机构：{r.get('org') or '未提供'} · 类型：{r.get('type') or '未提供'}",str(r.get('date',''))[:10],'新浪·机构研报',r.get('url'),'report',False,symbol) for r in rows]
  return {'items':out,'sources':[{'source':'新浪·机构研报','ok':True,'count':len(out)}],'note':'外部机构研报列表，包含来源提供的周报；仅标题索引，不下载全文，不生成虚构周报。'}
 if category=='news':
  from sources.eastmoney import eastmoney_stock_news
  rows=eastmoney_stock_news(symbol,page_size=20)
  out=[item(r.get('title'),r.get('content'),str(r.get('date') or r.get('time') or ''),'东方财富·个股新闻',r.get('url'),'stock_news',False,symbol) for r in rows]
  return {'items':out,'sources':[{'source':'东方财富·个股新闻','ok':True,'count':len(out)}],'note':'媒体报道与解读，不等于公司公告；仅作为信息线索。'}
 raise ValueError('unsupported category')

def ipo_events():
 from sources.astock_ported import ipo_calendar
 rows=ipo_calendar(limit=40).to_dict('records')
 today=datetime.now(TZ).date().isoformat()
 items=[]
 for row in rows:
  for field,label in [('apply_date','网上申购'),('listing_date','上市交易')]:
   day=row.get(field)
   if not isinstance(day,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',day) or day<today:continue
   items.append(item(f"{row['name']} · {label}",row.get('board'),day,'东方财富·沪深京新股日历',
                     'https://data.eastmoney.com/xg/xg/default.html','ipo',False,row['code']))
 return {'items':sorted(items,key=lambda n:n['time']),'sources':[{'source':'东方财富·沪深京新股日历','ok':True,'count':len(items)}],
         'note':'申购和上市分别列出。仅展示数据源有日期的未来安排，最终以发行及上市公告为准。'}

def lockup_events():
 from sources.eastmoney import eastmoney_datacenter
 today=datetime.now(TZ).date()
 end=today+timedelta(days=30)
 source='东方财富·限售股解禁'
 url='https://data.eastmoney.com/dxf/marketStatistics.html'
 rows=eastmoney_datacenter('RPT_LIFT_STAGE',
     filter_str=f"(FREE_DATE>='{today}')(FREE_DATE<='{end}')(ABLE_FREE_SHARES>=5000)",
     page_size=20,sort_columns='ABLE_FREE_SHARES',sort_types='-1')
 items=[]
 for row in rows:
  day=str(row.get('FREE_DATE') or '')[:10]
  shares=row.get('ABLE_FREE_SHARES')
  if not today.isoformat()<=day<=end.isoformat() or not isinstance(shares,(int,float)) or shares<5000:continue
  code=str(row.get('SECURITY_CODE') or '')
  name=row.get('SECURITY_NAME_ABBR') or row.get('SECURITY_NAME') or code
  note=f'预计可流通 {shares:,.2f} 万股。实际数量与日期以公司公告为准。'
  items.append(item(f'{name} · 限售股解禁',note,day,source,url,'lockup',True,code,
                    identity=f"{code}|{row.get('FREE_SHARES_TYPE')}|{shares}"))
 return {'items':sorted(items,key=lambda n:n['time']),'sources':[{'source':source,'ok':True,'count':len(items)}],
         'note':'未来30天，按预计可流通数量取较大批次，门槛为5000万股，最多20条。'}

def run(mode,arg,category):
 try:
  result=flash() if mode=='flash' else calendar(arg) if mode=='calendar' else ipo_events() if mode=='ipo' else lockup_events() if mode=='lockup' else stock(arg,category)
 except Exception:
  result={'items':[],'sources':[{'source':{'calendar':'华尔街见闻','watch':'巨潮资讯·公司公告' if category in ('announcements','major') else '自选资讯来源','ipo':'东方财富·沪深京新股日历','lockup':'东方财富·限售股解禁'}.get(mode,'资讯来源'),'ok':False,'message':'当前来源连接或解析失败，请稍后重试；没有用演示内容替代。'}],'note':'取数未完成，不能据此认定没有资讯。'}
 result['fetched_at']=int(time.time());return json_safe(result)

if __name__=='__main__':
 print(json.dumps(run(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else '',sys.argv[3] if len(sys.argv)>3 else ''),ensure_ascii=True,allow_nan=False,default=lambda x:None))
