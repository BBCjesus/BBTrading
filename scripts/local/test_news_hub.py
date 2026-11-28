import unittest
from unittest.mock import patch
import news_hub as n

class NewsTests(unittest.TestCase):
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
