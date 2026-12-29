import json,sys,time,concurrent.futures,requests,re,math
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.parse import urlsplit
sys.path.insert(0, str(Path(__file__).resolve().parent))
from domestic_market import domestic_quote, global_chart, eastmoney_history, bse50_history, sina_minute_chart
SPECS=[
('sh000001','上证指数','A股','000001.SS'),('sz399001','深证成指','A股','399001.SZ'),('sz399006','创业板指','A股','399006.SZ'),('sz399673','创业板50','A股','399673.SZ'),('sh000688','科创50','A股','000688.SS'),('sh000680','科创综指','A股','000680.SS'),('bj899050','北证50','A股',''),('sh000300','沪深300','A股','000300.SS'),
('hkHSI','恒生指数','港股','^HSI'),('hkHSTECH','恒生科技','港股','HSTECH.HK'),('usIXIC','纳斯达克综合','美股','^IXIC'),('NDX','纳斯达克100','美股','^NDX'),('SPX','标普500','美股','^GSPC'),('usDJI','道琼斯','美股','^DJI'),('N225','日经225','海外','^N225'),('KS200','韩国KOSPI200','海外','^KS200'),('GC','COMEX黄金期货','商品宏观','GC=F'),('SI','COMEX白银期货','商品宏观','SI=F'),('BZ','布伦特原油期货','商品宏观','BZ=F'),('DXY','美元指数','商品宏观','DX-Y.NYB'),('TNX','美债10年期收益率','商品宏观','^TNX'),('QQQUSDT','QQQUSDT','币安合约',''),('SQQQUSDT','SQQQUSDT','币安合约',''),('XAGUSDT','XAGUSDT','币安合约','')]
def resolve_spec(key):
 known=next((s for s in SPECS if s[0]==key),None)
 if known:return known
 if re.fullmatch(r'us[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?',key):
  code=key[2:];return (key,code,'美股',code.replace('.','-'))
 if re.fullmatch(r'binance:[A-Z0-9]{2,20}USDT',key):
  code=key.split(':')[1];return (code,code,'币安合约','')
 if re.fullmatch(r'\d{6}',key):
  prefix='sh' if key.startswith(('5','6','9')) else 'bj' if key.startswith(('4','8')) else 'sz'
  return (prefix+key,key,'A股',key+('.SS' if prefix=='sh' else '.SZ'))
 if re.fullmatch(r'\d{5}\.HK',key):
  return ('hk'+key[:5],key,'港股',str(int(key[:5])).zfill(4)+'.HK')
 if re.fullmatch(r'[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?',key):return ('us'+key,key,'美股',key.replace('.','-'))
 raise ValueError('invalid symbol')

HEAD={'User-Agent':'Mozilla/5.0'}
DIRECT_MARKET_HOSTS = frozenset(('qt.gtimg.cn', 'web.ifzq.gtimg.cn', 'searchapi.eastmoney.com', 'push2.eastmoney.com', 'push2his.eastmoney.com', 'datacenter-web.eastmoney.com', 'hq.sinajs.cn', 'finance.sina.com.cn', 'gi.finance.sina.com.cn', 'stock2.finance.sina.com.cn', 'money.finance.sina.com.cn', 'quotes.sina.cn', 'stock.naver.com', 'api.stock.naver.com'))

def contract_catalog(raw):
 return [{'symbol':s['symbol'],'base':s.get('baseAsset',''),'name':s['symbol']} for s in raw['symbols'] if re.fullmatch(r'[A-Z0-9]{2,20}USDT',s['symbol']) and s.get('quoteAsset')=='USDT' and s.get('contractType') in ('PERPETUAL','TRADIFI_PERPETUAL') and s.get('status')=='TRADING']
def get(url):
 headers={**HEAD, **({'Referer':'https://finance.sina.com.cn/'} if 'sina' in url else {})}
 if urlsplit(url).hostname in DIRECT_MARKET_HOSTS:
  # 只对国内行情源直连，不修改进程环境、增强备源或 GPT 的代理行为。
  with requests.Session() as session:
   session.trust_env=False
   r=session.get(url,headers=headers,timeout=(2,3))
 else:
  r=requests.get(url,headers=headers,timeout=(2,3))
 r.raise_for_status();return r

def dd373_coin_trend():
 # 首页七日走势图使用的安徽2区和游戏币标识。
 response=requests.get(
  'https://order.dd373.com/Api/Order/UserCenter/GetCommodityRatioList',
  params={'lastId':'4d853c3f-3fed-4f0f-9452-60619f9f9e8b','goodsTypeId':'739b5eb8-3d96-4b09-9a06-5a8983a6adf4'},
  headers={**HEAD,'Referer':'https://www.dd373.com/'},timeout=12,
 )
 response.raise_for_status()
 envelope=response.json()
 payload=envelope['StatusData']
 if str(envelope['StatusCode'])!='0' or str(payload['ResultCode'])!='0':
  raise ValueError('DD373 trend unavailable')
 points={}
 for row in payload['ResultData']:
  date=datetime.strptime(row['Date'],'%Y/%m/%d').date().isoformat()
  value=row['Count']
  if row['Unit']!='万金币' or type(value) not in (int,float) or not math.isfinite(value) or value<0:
   raise ValueError('Unexpected DD373 trend data')
  points[date]=value if value>0 else None
 if not any(value is not None for value in points.values()):
  raise ValueError('No DD373 observations')
 result={'points':[{'date':date,'ratio':points[date]} for date in sorted(points)[-7:]]}
 try:
  response=requests.get(
   'https://goods.dd373.com/Api/Goods/UserCenter/ApiGetShopList',
   params={
    'gameid':'7100fe84-ef8a-4f0a-8547-a8682a78e555',
    'GameOtherId':'220800af-60c2-410b-bc75-7b4ca58fc27a_4d853c3f-3fed-4f0f-9452-60619f9f9e8b',
    'GameShopTypeId':'739b5eb8-3d96-4b09-9a06-5a8983a6adf4',
   },
   headers={**HEAD,'Referer':'https://www.dd373.com/'},timeout=12,
  )
  response.raise_for_status()
  envelope=response.json()
  payload=envelope['StatusData']
  if str(envelope['StatusCode'])=='0' and str(payload['ResultCode'])=='0':
   ratios=[]
   for row in payload['ResultData']:
    if row.get('unit')!='万金币':continue
    amount=float(row['amount']);price=float(row['price'])
    if math.isfinite(amount) and math.isfinite(price) and amount>0 and price>0:
     ratios.append(amount/price)
   if ratios:result['quote']={'ratio':max(ratios)}
 except (requests.RequestException,KeyError,TypeError,ValueError,ZeroDivisionError):pass
 return result

def eastmoney_chart(secid,period):
 limit=1500 if period=='five' else 300
 klt={'day':'101','week':'102','month':'103','intraday':'5','five':'5','m15':'15','h1':'60'}[period]
 url='https://push2his.eastmoney.com/api/qt/stock/kline/get?'+requests.compat.urlencode({'secid':secid,'klt':klt,'fqt':0,'beg':'0','end':'20500101','lmt':limit,'fields1':'f1,f2,f3,f4,f5,f6','fields2':'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'})
 raw=(get(url).json().get('data') or {}).get('klines',[])[-limit:]
 bars=[]
 for line in raw:
  x=line.split(',');t=datetime.fromisoformat(x[0]).replace(tzinfo=ZoneInfo('Asia/Seoul' if secid=='100.KOSPI200' else 'Asia/Shanghai')).timestamp()
  bars.append([t,float(x[1]),float(x[2]),float(x[4]),float(x[3]),float(x[5])])
 return {'bars':bars,'source':'东方财富','period':period}

def ks200_chart(period):
 # 东方财富目前可能只返回一根K线；Naver Stock 的 KPI200 日/周/月K作为历史备源。
 try:
  result=eastmoney_chart('100.KOSPI200',period)
  if len(result['bars'])>1:return result
 except (requests.RequestException,ValueError,TypeError,KeyError):pass
 naver_period={'day':'dayCandle','week':'weekCandle','month':'monthCandle'}.get(period)
 if naver_period:
  data=get('https://api.stock.naver.com/chart/domestic/index/KPI200?periodType='+naver_period).json()
  if data.get('code')!='KPI200' or data.get('infoType')!='index' or data.get('periodType')!=naver_period:raise ValueError('Not matching KOSPI 200 history')
  bars=[]
  for item in data.get('priceInfos',[]):
   try:
    date=datetime.strptime(item['localDate'],'%Y%m%d').replace(tzinfo=ZoneInfo('Asia/Seoul'))
    values=[float(item[k]) for k in ('openPrice','closePrice','lowPrice','highPrice')]
    volume=item.get('accumulatedTradingVolume')
    volume=float(volume) if volume is not None else None
    if not all(math.isfinite(v) and v>0 for v in values):continue
    bars.append([date.timestamp(),*values,volume if volume is None or math.isfinite(volume) else None])
   except (KeyError,TypeError,ValueError):continue
  if len(bars)>1:return {'bars':bars,'source':'Naver Finance（KPI200）','period':period}
 raise ValueError('KOSPI 200 history unavailable')

def eastmoney_intraday(key, group):
 if group=='A股':
  secid=('1.' if key.startswith('sh') else '0.')+key[2:]
 else:
  secid={'hkHSI':'100.HSI','hkHSTECH':'124.HSTECH'}.get(key,'116.'+key[2:])
 params={'secid':secid,'ndays':1,
         'fields1':'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13',
         'fields2':'f51,f52,f53,f54,f55,f56'}
 url='https://push2.eastmoney.com/api/qt/stock/trends2/get?'+requests.compat.urlencode(params)
 data=get(url).json().get('data') or {}
 bars={}
 zone=ZoneInfo('Asia/Shanghai')
 morning_end, afternoon_start, close=(1130,1300,1500) if group=='A股' else (1200,1300,1600)
 for row in data.get('trends') or []:
  try:
   stamp, open_, last, high, low, volume=row.split(',')
   local=datetime.fromisoformat(stamp)
   minute=local.hour*100+local.minute
   if not (930<=minute<=morning_end or afternoon_start<=minute<=close):continue
   prices=list(map(float,(open_,last,low,high)))
   if not all(math.isfinite(v) and v>0 for v in prices):continue
   amount=float(volume) if volume not in ('','-') else None
   bars[local.replace(tzinfo=zone).timestamp()]=[*prices,amount if amount is not None and math.isfinite(amount) and amount>=0 else None]
  except ValueError:continue
 result={'bars':[[stamp,*bars[stamp]] for stamp in sorted(bars)],'source':'东方财富','period':'intraday','interval_minutes':1}
 try:
  previous=float(data.get('preClose'))
  if math.isfinite(previous) and previous>0:result['previous_close']=previous
 except (ValueError,TypeError):pass
 return result

def _chart(spec,period,quote_only=False):
 key,name,group,sym=spec
 limit=1500 if period=='five' else 300
 if group=='币安合约':
  if quote_only and period=='day':limit=2
  interval={'day':'1d','week':'1w','month':'1M','intraday':'5m','five':'5m','m15':'15m','h1':'1h','h4':'4h'}[period]
  raw=get('https://fapi.binance.com/fapi/v1/klines?symbol='+key+'&interval='+interval+'&limit='+str(limit)).json()
  return {'bars':[[int(x[0])/1000,*map(float,[x[1],x[4],x[3],x[2],x[5]])] for x in raw],'source':'币安 USDⓈ-M','period':period}
 if key in ('usIXIC','usDJI','SPX','NDX','N225','DXY','GC','SI','BZ','TNX'):
  return global_chart(spec,period,get)
 if period=='h4':return {'bars':[],'period':period,'error':'当前参考行情源暂不支持原生4小时K线，请使用1小时或日K；币安合约支持4小时。'}
 if key == 'KS200':
  if period not in ('day','week','month'):return {'bars':[],'error':'KOSPI200 当前仅核验日/周/月历史，暂不提供未经核对的分钟走势。'}
  try:
   result=ks200_chart(period)
   if len(result['bars'])>1:return result
  except Exception:pass
 if group in ('A股','港股'):
  if period in ('day','week','month'):
   try:
    j=get('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+key+','+period+',,,300,qfq').json()['data'][key]
    raw=j.get('qfq'+period) or j.get(period) or []
    bars=[[datetime.strptime(x[0],'%Y-%m-%d').replace(tzinfo=ZoneInfo('Asia/Shanghai')).timestamp(),float(x[1]),float(x[2]),float(x[4]),float(x[3]),float(x[5])] for x in raw][-300:]
    if len(bars)>1:return {'bars':bars,'source':'腾讯财经','period':period}
   except Exception:pass
  try:
   secid='124.HSTECH' if key=='hkHSTECH' else ('1.' if key.startswith('sh') else '0.')+key[2:]
   klt={'day':'101','week':'102','month':'103','intraday':'5','five':'5','m15':'15','h1':'60'}[period]
   url='https://push2his.eastmoney.com/api/qt/stock/kline/get?'+requests.compat.urlencode({'secid':secid,'klt':klt,'fqt':(0 if key.startswith(('sh000','sz399')) or key=='bj899050' or key in ('hkHSI','hkHSTECH') else 1),'beg':'0','end':'20500101','lmt':limit,'fields1':'f1,f2,f3,f4,f5,f6','fields2':'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'})
   raw=(get(url).json().get('data') or {}).get('klines',[])[-limit:]
   bars=[]
   for line in raw:
    x=line.split(',');t=datetime.fromisoformat(x[0]).replace(tzinfo=ZoneInfo('Asia/Shanghai')).timestamp()
    bars.append([t,float(x[1]),float(x[2]),float(x[4]),float(x[3]),float(x[5])])
   if len(bars)>1:return {'bars':bars,'source':'东方财富（历史/分钟备源）','period':period}
  except Exception:pass
 if key=='bj899050' and period in ('day','week','month'):
  try:return bse50_history(period,get)
  except (requests.RequestException,ValueError,TypeError,KeyError):pass
 if group in ('A股','港股'):
  if group=='A股' and period in ('intraday','five','m15','h1'):
   try:return sina_minute_chart(spec,period,get)
   except (requests.RequestException,ValueError,TypeError,KeyError,IndexError):pass
  return {'bars':[],'error':'国内历史来源暂不可用；未请求海外备源。'}
 if group=='美股':
  try:
   return eastmoney_history(spec,period,get)
  except Exception:pass
 interval,rng={'day':('1d','1y'),'week':('1wk','5y'),'month':('1mo','10y'),'intraday':('5m','1d'),'five':('5m','5d'),'m15':('15m','1mo'),'h1':('60m','1mo')}[period]
 if quote_only:rng='5d'
 j=get('https://query1.finance.yahoo.com/v8/finance/chart/'+requests.utils.quote(sym,safe='')+'?interval='+interval+'&range='+rng).json()['chart']['result'][0]
 q=j['indicators']['quote'][0];bars=[]
 for i,t in enumerate(j.get('timestamp',[])):
  values=[q.get(f,[None]*len(j['timestamp']))[i] for f in ['open','close','low','high','volume']]
  if all(v is not None for v in values[:4]):bars.append([t,*values])
 m=j['meta'];return {'bars':bars[-limit:],'source':'Yahoo Finance（可能延迟）','period':period,'meta':m}

def latest_session(bars,timezone):
 if not bars:return []
 zone=ZoneInfo(timezone)
 day=datetime.fromtimestamp(max(b[0] for b in bars),zone).date()
 return [b for b in bars if datetime.fromtimestamp(b[0],zone).date()==day]

def chart(spec,period,quote_only=False):
 key,_,group,_=spec
 result=None
 if period=='intraday' and group in ('A股','港股'):
  try:
   minute=eastmoney_intraday(key,group)
   if minute['bars']:result=minute
  except (requests.RequestException,ValueError,TypeError):pass
 if result is None:
  result=_chart(spec,period,quote_only)
  if period=='intraday':result.setdefault('interval_minutes',5)
 if period in ('intraday','five'):
  timezone=result.get('session_timezone') or (result.get('meta') or {}).get('exchangeTimezoneName') or ('Asia/Seoul' if key=='KS200' else 'Asia/Tokyo' if key=='N225' else 'America/New_York' if group=='美股' else 'Asia/Shanghai')
  bars=result.get('bars',[])
  zone=ZoneInfo(timezone)
  dates=[datetime.fromtimestamp(b[0],zone).date().isoformat() for b in bars]
  sessions=sorted(set(dates))[-(5 if period=='five' else 1):]
  result['bars']=[b for b,d in zip(bars,dates) if d in sessions]
  result['session_dates']=[d for d in dates if d in sessions]
  if period=='five':result['coverage_note']=f'已取得{len(sessions)}个交易日，5分钟采样；不足5日不补造。'
  result['session_timezone']=timezone
 return result

def volume_comparison(bars):
 if len(bars)<2:return {}
 current,previous=bars[-1],bars[-2]
 volume,prev=current[5],previous[5]
 if volume is None or prev is None or prev<=0:return {}
 return {'volume':volume,'previous_volume':prev,'volume_change_pct':(volume/prev-1)*100,'volume_date':current[0],'previous_volume_date':previous[0]}

def watch_quote(spec):
 row=quote(spec)
 if row['price'] is None:return row
 try:
  history=_chart(spec,'day',quote_only=True)
  row.update(volume_comparison(history.get('bars',[])))
  row.update(volume_source=history.get('source',''),volume_unit=spec[0].removesuffix('USDT') if spec[2]=='币安合约' else '手' if spec[0].startswith(('sh','sz')) and '腾讯' in history.get('source','') else '源单位',volume_note='UTC自然日累计 / 上一UTC日全日；不是滚动24小时量' if spec[2]=='币安合约' else '最近交易日累计 / 上一交易日全日；非昨日同一时刻比较')
 except Exception:row['volume_note']='成交量数据暂不可用，不影响报价'
 return row

def quote(spec):
 key,name,group,sym=spec
 row={'key':key,'name':name,'group':group,'price':None,'change_pct':None,'change':None,'source':'','quote_time':None,'fetched_at':int(time.time()),'note':''}
 try:
  if group=='币安合约':
   j=get('https://fapi.binance.com/fapi/v1/ticker/24hr?symbol='+key).json();p=get('https://fapi.binance.com/fapi/v1/premiumIndex?symbol='+key).json()
   row.update(price=float(j['lastPrice']),change=float(j['priceChange']),change_pct=float(j['priceChangePercent']),quote_time=int(j['closeTime'])/1000,source='币安 USDⓈ-M',mark_price=float(p['markPrice']),funding_rate=float(p['lastFundingRate'])*100,next_funding=int(p['nextFundingTime'])/1000,note='24小时涨跌幅')
  else:
   row.update(domestic_quote(spec,get))
 except Exception:
  row.update(price=None,change=None,change_pct=None,note='行情暂不可用，请稍后刷新；未以其他品种替代')
 return row

if __name__=='__main__':
 mode=sys.argv[1];arg=sys.argv[2]
 if mode=='dd373':
  try:result=dd373_coin_trend()
  except (requests.RequestException,ValueError,TypeError,KeyError):
   result={'points':[],'error':'DD373 游戏币走势暂不可用，请稍后刷新。'}
 elif mode=='contracts':
  try:
   raw=get('https://fapi.binance.com/fapi/v1/exchangeInfo').json()
   result={'items':contract_catalog(raw)}
  except Exception:
   result={'items':[],'error':'无法连接币安获取合约目录，请检查网络后重试；这不代表合约不存在。'}
 elif mode=='catalog':
  result={'items':[{'symbol':s[0],'name':s[1],'group':s[2]} for s in SPECS if s[2]!='币安合约']}
 elif mode=='watch':
  keys=json.loads(arg)
  def one(key):
   r=watch_quote(resolve_spec(key));r['key']=key;return r
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:result={'items':list(pool.map(one,keys))}
 elif mode=='quotes':
  specs=[x for x in SPECS if x[2]==arg]
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool: result={'items':list(pool.map(quote,specs))}
 else:
  spec=resolve_spec(arg)
  try:result=chart(spec,sys.argv[3]);result.pop('meta',None)
  except Exception:result={'bars':[],'error':'该品种此周期数据暂不可用，请尝试其他周期。'}
 print(json.dumps(result,ensure_ascii=True,allow_nan=False))
