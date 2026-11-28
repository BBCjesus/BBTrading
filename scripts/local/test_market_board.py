import unittest,importlib.util
from unittest.mock import patch
from types import SimpleNamespace
s=importlib.util.spec_from_file_location('board','scripts/local/market_board.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class BoardTests(unittest.TestCase):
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
   r=m.chart(m.SPECS[0],'day');self.assertEqual(r['bars'],[[1,1,2,.5,3,10]])
if __name__=='__main__':unittest.main()
