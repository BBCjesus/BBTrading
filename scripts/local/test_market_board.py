import unittest,importlib.util,os,json
from unittest.mock import patch
from types import SimpleNamespace
s=importlib.util.spec_from_file_location('board','scripts/local/market_board.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class BoardTests(unittest.TestCase):
 def test_a_share_minute_fallback_uses_only_sina_and_preserves_real_interval(self):
  rows=[{'day':'2026-12-25 15:00:00','open':10,'close':11,'high':12,'low':9,'volume':100},
        {'day':'2026-12-28 09:31:00','open':11,'close':12,'high':13,'low':10,'volume':200},
        {'day':'2026-12-28 09:32:00','open':12,'close':13,'high':14,'low':11,'volume':300}]
  def get(url):
   if 'quotes.sina.cn/' not in url:raise m.requests.ConnectionError()
   return SimpleNamespace(text='=('+json.dumps(rows)+');')
  with patch.object(m,'get',side_effect=get):
   for period,scale in [('intraday',1),('five',5),('m15',15),('h1',60)]:
    result=m.chart(m.resolve_spec('sh000001'),period)
    self.assertEqual(result['interval_minutes'],scale);self.assertIn('新浪',result['source'])
    self.assertEqual(len(result['bars']),2 if period=='intraday' else 3)
 def test_minute_failure_returns_missing_not_synthetic_candles(self):
  with patch.object(m,'get',side_effect=m.requests.ConnectionError()):
   result=m.chart(m.resolve_spec('sh000001'),'h1')
   self.assertEqual(result['bars'],[]);self.assertIn('error',result)
 def test_bse50_uses_sina_after_existing_sources_fail(self):
  def get(url):
   if 'money.finance.sina.com.cn' not in url:raise m.requests.ConnectionError()
   self.assertIn('symbol=bj899050',url)
   return SimpleNamespace(json=lambda:[{'day':'2026-12-17','open':10,'close':11,'high':12,'low':9},
                                       {'day':'2026-12-18','open':11,'close':12,'high':13,'low':10}])
  with patch.object(m,'get',side_effect=get):
   result=m.chart(m.resolve_spec('bj899050'),'day')
  self.assertEqual(len(result['bars']),2)
  self.assertEqual(result['source'],'新浪财经·北证50')
 def test_kospi_history_rejects_wrong_index_or_period(self):
  base={'code':'KPI200','infoType':'index','periodType':'dayCandle','priceInfos':[]}
  for changes in ({'code':'KOSPI'},{'periodType':'weekCandle'}):
   with patch.object(m,'eastmoney_chart',side_effect=ValueError()),patch.object(m,'get',return_value=SimpleNamespace(json=lambda:{**base,**changes})):
    with self.assertRaises(ValueError):m.ks200_chart('day')
 def test_domestic_quotes_and_history_ignore_environment_proxy(self):
  seen=[]
  def send(session,request,**kwargs):
   seen.append(kwargs.get('proxies'))
   response=m.requests.Response();response.status_code=200;response._content=b'{}';return response
  with patch.dict(os.environ,{'HTTPS_PROXY':'http://synthetic-proxy.invalid:9876','https_proxy':'http://synthetic-proxy.invalid:9876','NO_PROXY':'','no_proxy':''}),patch.object(m.requests.Session,'send',send):
   for host in m.DIRECT_MARKET_HOSTS:
    m.get('https://'+host+'/test')
   self.assertTrue(seen);self.assertTrue(all(not proxies for proxies in seen))
   self.assertEqual(os.environ['HTTPS_PROXY'],'http://synthetic-proxy.invalid:9876')
   for host in ('query1.finance.yahoo.com','fapi.binance.com','push2.eastmoney.com.example.org'):
    m.get('https://'+host+'/test')
    self.assertTrue(seen[-1].get('https'))
 def test_us_stock_does_not_collide_with_macro(self):
  self.assertEqual(m.resolve_spec("usBZ")[2],"美股");self.assertEqual(m.resolve_spec("BZ")[2],"商品宏观")
 def test_failure_is_not_zero_or_substitute(self):
  with patch.object(m,'get',side_effect=RuntimeError()):
   r=m.quote(m.SPECS[0]);self.assertIsNone(r['price']);self.assertIsNone(r['change_pct'])
 def test_binance_fields_are_separate(self):
  responses=[{'lastPrice':'100','priceChange':'2','priceChangePercent':'2.04','closeTime':200000}, {'markPrice':'99.8','lastFundingRate':'0.0001','nextFundingTime':300000}]
  with patch.object(m,'get',side_effect=[SimpleNamespace(json=lambda x=x:x) for x in responses]):
   r=m.quote(m.SPECS[-1]);self.assertEqual(r['price'],100);self.assertEqual(r['mark_price'],99.8);self.assertEqual(r['funding_rate'],.01)
 def test_missing_bar_is_not_filled(self):
  payload={'chart':{'result':[{'timestamp':[1,2],'meta':{},'indicators':{'quote':[{'open':[1,None],'close':[2,None],'low':[.5,None],'high':[3,None],'volume':[10,None]}]}}]}}
  with patch.object(m,'get',return_value=SimpleNamespace(json=lambda:payload)):
   r=m.chart(m.resolve_spec('AAPL'),'day');self.assertEqual(r['bars'],[[1,1,2,.5,3,10]])
if __name__=='__main__':unittest.main()
