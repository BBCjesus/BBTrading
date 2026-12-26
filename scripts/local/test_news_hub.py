import unittest
import os
from types import SimpleNamespace
from datetime import datetime
from zoneinfo import ZoneInfo
from unittest.mock import patch
import news_hub as n

class NewsTests(unittest.TestCase):
 def test_domestic_news_do_not_inherit_proxy_and_reject_other_hosts(self):
  seen=[]
  def send(session,request,**kwargs):
   seen.append(kwargs.get('proxies'))
   response=n.requests.Response();response.status_code=200;response._content=b'{}';return response
  with patch.dict(os.environ,{'HTTPS_PROXY':'http://synthetic.invalid:9999','https_proxy':'http://synthetic.invalid:9999'}),patch.object(n.requests.Session,'send',send):
   for host in n.DIRECT_NEWS_HOSTS:n.get('https://'+host+'/test')
   self.assertTrue(all(not proxies for proxies in seen))
   self.assertEqual(os.environ['HTTPS_PROXY'],'http://synthetic.invalid:9999')
   with self.assertRaises(ValueError):n.get('https://example.com/')

 def test_calendar_validates_range_and_preserves_zero_actual(self):
  stamp=datetime(2026,12,21,10,tzinfo=ZoneInfo('Asia/Shanghai')).timestamp()
  row={'id':1,'public_date':stamp,'importance':3,'calendar_type':'FD','title':'测试数据','actual':0,'forecast':'','previous':1}
  with patch.object(n,'get',return_value={'code':20000,'data':{'items':[row]}}):
   result=n.calendar('2026-12-21');self.assertEqual(result['items'][0]['actual'],0);self.assertIsNone(result['items'][0]['forecast']);self.assertEqual(result['items'][0]['calendar_kind'],'data')
  for changes in ({'public_date':stamp-86400},{'public_date':None},{'importance':True}):
   with patch.object(n,'get',return_value={'code':20000,'data':{'items':[{**row,**changes}]}}):
    with self.assertRaises(ValueError):n.calendar('2026-12-21')

 def test_announcements_reject_wrong_stock_or_missing_identity(self):
  row={'secCode':'600519','announcementTime':1797004800000,'announcementId':'test','announcementTitle':'测试公告'}
  for changes in ({'secCode':'600000'},{'announcementTime':None},{'announcementId':None}):
   with patch.object(n,'get',return_value={'stockList':[{'code':'600519','orgId':'synthetic'}]}),patch.object(n,'request',return_value=SimpleNamespace(json=lambda:{'announcements':[{**row,**changes}]})):
    with self.assertRaises(ValueError):n.stock('600519','announcements')
  with patch.object(n,'get',return_value={'stockList':[{'code':'600519','orgId':'synthetic'}]}),patch.object(n,'request',return_value=SimpleNamespace(json=lambda:{'announcements':[row]})):
   result=n.stock('600519','announcements');self.assertEqual(result['items'][0]['symbol'],'600519');self.assertEqual(result['items'][0]['time'],'2026-12-12')
 def test_missing_calendar_values_are_json_null_not_nan(self):
  self.assertEqual(n.json_safe({'actual':float('nan'),'forecast':float('inf'),'previous':0}),{'actual':None,'forecast':None,'previous':0})
 def test_dedupe_and_safe_external_content(self):
  a=n.item('<b>标题</b>','<script>外部文本</script>','2026-11-08T10:00:00+08:00','A','javascript:bad')
  self.assertEqual(a['title'],'标题');self.assertEqual(a['url'],'');self.assertNotIn('<script>',a['body'])
  b={**a,'time':'2026-11-08T11:00:00+08:00'}
  self.assertEqual(n.unique([a,b]),[b])
 def test_partial_sources_keep_success_and_expose_failure(self):
  row=n.item('快讯','正文','2026-11-08','B','https://example.com')
  with patch.object(n,'flash_cls',side_effect=TimeoutError),patch.object(n,'flash_wscn',return_value=[row]):
   result=n.flash();self.assertEqual(result['items'],[row]);self.assertFalse(result['sources'][0]['ok']);self.assertTrue(result['sources'][1]['ok'])
 def test_failure_is_not_silent_empty_success(self):
  with patch.object(n,'calendar',side_effect=ValueError):
   d=n.run('calendar','2026-11-08','');self.assertFalse(d['sources'][0]['ok']);self.assertIn('不能',d['note'])
 def test_no_substitution_for_non_a_share(self):
  self.assertEqual(n.stock('binance:SQQQUSDT','announcements')['items'],[])
  self.assertIn('尚未接入',n.stock('AAPL','questions')['note'])

if __name__=='__main__':unittest.main()
