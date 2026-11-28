import unittest
from market_board import volume_comparison

class VolumeComparisonTest(unittest.TestCase):
 def test_daily_cumulative_versus_previous_full_day(self):
  result=volume_comparison([[1,1,1,1,1,200],[2,1,1,1,1,50]])
  self.assertEqual(result['volume_change_pct'],-75)
  self.assertEqual(result['previous_volume'],200)
  self.assertEqual(result['volume_date'],2)
 def test_missing_or_zero_previous_is_not_fabricated(self):
  for bars in [[],[[1,1,1,1,1,100]],[[1,1,1,1,1,0],[2,1,1,1,1,20]],[[1,1,1,1,1,None],[2,1,1,1,1,20]]]:
   self.assertEqual(volume_comparison(bars),{})

if __name__=='__main__':unittest.main()
