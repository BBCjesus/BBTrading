import unittest,importlib.util
from datetime import datetime
from zoneinfo import ZoneInfo
s=importlib.util.spec_from_file_location('board','scripts/local/market_board.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class SessionTests(unittest.TestCase):
 def test_date_uses_market_timezone(self):
  def bar(t):return [datetime.fromisoformat(t).timestamp(),1,1,1,1,10]
  old=bar('2026-11-05T23:55:00+08:00');new=bar('2026-11-06T00:05:00+08:00')
  self.assertEqual(m.latest_session([old,new],'Asia/Shanghai'),[new])
  self.assertEqual(m.latest_session([old,new],'America/New_York'),[old,new])
 def test_empty_session(self):self.assertEqual(m.latest_session([],'Asia/Shanghai'),[])
if __name__=='__main__':unittest.main()
