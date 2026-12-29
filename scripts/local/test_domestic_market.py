from pathlib import Path
import sys
import unittest
import json
from types import SimpleNamespace
from datetime import datetime
from zoneinfo import ZoneInfo
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import domestic_market as domestic


class DomesticMarketTests(unittest.TestCase):
    def test_sina_minutes_preserve_native_interval_ohlcv_and_reject_other_markets(self):
        rows=[{'day':'2026-12-28 09:31:00','open':'10','close':'11','low':'9','high':'12','volume':'100'},
              {'day':'2026-12-28 09:32:00','open':'11','close':'12','low':'10','high':'13','volume':'200'}]
        for period,scale in [('intraday',1),('five',5),('m15',15),('h1',60)]:
            urls=[]
            def get(url):
                urls.append(url)
                return SimpleNamespace(text='/* source */=('+json.dumps(rows)+');')
            value=domestic.sina_minute_chart(('sh000001','上证','A股',''),period,get)
            self.assertIn('symbol=sh000001',urls[0]);self.assertIn('scale='+str(scale),urls[0])
            self.assertEqual(value['interval_minutes'],scale)
            self.assertEqual(value['bars'][0][1:],[10,11,9,12,100])
            self.assertIn('不复权',value['source'])
        for spec,period in [(('hkHSI','','港股',''),'h1'),(('sh000001','','A股',''),'h4')]:
            with self.assertRaises(ValueError):domestic.sina_minute_chart(spec,period,lambda _:self.fail('unsupported request'))

    def test_sina_minutes_reject_bad_envelope_prices_duplicates_and_partial_series(self):
        first={'day':'2026-12-28 09:31:00','open':'10','close':'11','low':'9','high':'12','volume':'100'}
        second={**first,'day':'2026-12-28 09:32:00'}
        for rows in [[],[first],[first,first],[second,first],[first,{**second,'open':'nan'}],
                     [first,{**second,'low':'13'}],[first,{**second,'volume':'-1'}],[first,None],
                     [first,{**second,'day':'bad-time'}]]:
            with self.assertRaises((ValueError,TypeError)):
                domestic.sina_minute_chart(('sh000001','','A股',''),'intraday',lambda _:SimpleNamespace(text='=('+json.dumps(rows)+');'))
        with self.assertRaises(ValueError):
            domestic.sina_minute_chart(('sh000001','','A股',''),'intraday',lambda _:SimpleNamespace(text='null'))

    def test_bse50_history_rejects_empty_invalid_and_intraday(self):
        for payload in ({'code': 'error'}, [], [{'day':'2026-12-18','open':'10','close':'11','low':'12','high':'9'}]):
            with self.assertRaises(ValueError):
                domestic.bse50_history('day',lambda url:SimpleNamespace(json=lambda:payload))
        with self.assertRaises(ValueError):domestic.bse50_history('m15',lambda url:None)

    def test_bse50_week_month_preserve_daily_ohlc_and_missing_volume(self):
        rows=[{'day':'2026-12-17','open':'10','close':'11','low':'9','high':'12','volume':'100'},
              {'day':'2026-12-18','open':'11','close':'12','low':'10','high':'13','volume':None},
              {'day':'2026-12-21','open':'12','close':'13','low':'11','high':'14','volume':'200'},
              {'day':'invalid','open':'10','close':'11','low':'9','high':'12'},
              {'day':'2026-12-22','open':'nan','close':'11','low':'9','high':'12'}]
        urls=[]
        def get(url):
            urls.append(url)
            return SimpleNamespace(json=lambda:rows)
        day=domestic.bse50_history('day',get)
        self.assertEqual(len(day['bars']),3)
        self.assertIn('symbol=bj899050',urls[0])
        self.assertIn('scale=240',urls[0])
        self.assertEqual(day['bars'][0][0],datetime(2026,12,17,tzinfo=ZoneInfo('Asia/Shanghai')).timestamp())
        week=domestic.bse50_history('week',get)
        self.assertEqual(len(week['bars']),2)
        self.assertEqual(week['bars'][0][1:],[10,12,9,13,None])
        month=domestic.bse50_history('month',get)
        self.assertEqual(month['bars'][0][1:],[10,13,9,14,None])
    def test_nikkei_backup_rejects_other_index_and_missing_time(self):
        spec = ('N225','日经225','海外','')
        for text in ('var hq_str_int_nikkei="日经指数,100,1,1";',
                     'var hq_str_b_NKY="日经期货,100,1,1,AM,14:12:00,2026-12-21";',
                     'var hq_str_b_NKY="日经225指数,100,1,1,AM,,2026-12-21";'):
            with self.assertRaises((ValueError, IndexError)):
                domestic.asia_index_quote(spec, lambda url: SimpleNamespace(text=text))
        def get(url):
            if 'eastmoney' in url: raise requests.ConnectionError()
            self.assertTrue(url.endswith('list=b_NKY'))
            return SimpleNamespace(text='var hq_str_b_NKY="日经225指数,100,-2,-1.96,AM,14:12:00,2026-12-21";')
        quote = domestic.domestic_quote(spec,get)
        self.assertEqual(quote['change'],-2)
        self.assertIn('2026-12-21 14:12:00',quote['quote_time'])
        self.assertIn('日经225',quote['source'])

    def test_kospi200_backup_checks_identity_timezone_and_direction(self):
        spec = ('KS200','KOSPI200','海外','')
        data = {'itemCode':'KPI200','stockName':'코스피 200','closePrice':'813.95',
                'compareToPreviousClosePrice':'23.07','fluctuationsRatio':'2.92',
                'compareToPreviousPrice':{'code':'5'},'localTradedAt':'2026-12-21T16:15:00+09:00'}
        for changes in ({'itemCode':'KOSPI'}, {'localTradedAt':'2026-12-21T16:15:00'},
                        {'closePrice':'-'}, {'compareToPreviousPrice':{'code':'unknown'}}):
            with self.assertRaises(ValueError):
                domestic.asia_index_quote(spec,lambda url:SimpleNamespace(json=lambda:{**data,**changes}))
        def get(url):
            if 'eastmoney' in url: raise requests.ConnectionError()
            return SimpleNamespace(json=lambda:data)
        quote = domestic.domestic_quote(spec,get)
        self.assertEqual(quote['change'],-23.07)
        self.assertEqual(quote['change_pct'],-2.92)
        self.assertEqual(quote['quote_time'],datetime.fromisoformat(data['localTradedAt']).timestamp())

    def test_invalid_quote_and_missing_time_are_not_success(self):
        for fields in ({'f43': '-'}, {'f43': 0, 'f86': 123}, {'f43': 10}, {'f43': 'nan', 'f86': 123}):
            with self.assertRaises(ValueError):
                domestic.eastmoney_quote(('sh000001','指数','A股',''), lambda url: SimpleNamespace(json=lambda:{'data':fields}))

    def test_quote_falls_back_without_replacing_symbol(self):
        calls = []
        def get(url):
            calls.append(url)
            if 'gtimg' in url:
                raise requests.Timeout()
            return SimpleNamespace(json=lambda:{'data':{'f43':100.5,'f169':.5,'f170':.5,'f86':1700000000}})
        result = domestic.domestic_quote(('sh000001','上证指数','A股',''),get)
        self.assertEqual(result['source'],'东方财富')
        self.assertEqual(result['price'],100.5)
        self.assertIn('secid=1.000001',calls[-1])

    def test_nasdaq_composite_never_becomes_nasdaq100(self):
        with self.assertRaises(ValueError):
            domestic.secid(('usIXIC','纳斯达克综合','美股',''),lambda url:None)
        self.assertEqual(domestic.US_INDICES['usIXIC'],'.IXIC')
        self.assertEqual(domestic.US_INDICES['NDX'],'.NDX')

    def test_yield_is_daily_and_difference_is_percentage_points(self):
        rows=[{'SOLAR_DATE':'2026-12-18','EMG00001310':4.2},{'SOLAR_DATE':'2026-12-17','EMG00001310':4.1}]
        result=domestic.domestic_quote(('TNX','美债','商品宏观',''),lambda url:SimpleNamespace(json=lambda:{'result':{'data':rows}}))
        self.assertAlmostEqual(result['change'],.1)
        self.assertIsNone(result['change_pct'])
        self.assertIn('日频',result['note'])

    def test_bad_bar_not_filled_and_stock_adjustment_is_explicit(self):
        urls=[]
        def get(url):
            urls.append(url)
            return SimpleNamespace(json=lambda:{'data':{'klines':['2026-12-17,10,11,12,9,100','2026-12-18,-,11,12,9,100']}})
        result=domestic.eastmoney_history(('sh600519','股票','A股',''),'day',get)
        self.assertEqual(len(result['bars']),1)
        self.assertIn('fqt=1',urls[-1])
        self.assertEqual(result['bars'][0][1:],[10,11,9,12,100])
        domestic.eastmoney_history(('GC','期货','商品宏观',''),'day',get)
        self.assertIn('fqt=0',urls[-1])
        self.assertIn('secid=101.GC00Y',urls[-1])
        domestic.eastmoney_history(('bj899050','北证50','A股',''),'day',get)
        self.assertIn('fqt=0',urls[-1])
        self.assertIn('secid=0.899050',urls[-1])

    def test_global_failure_is_empty_not_another_asset(self):
        def fail(url): raise requests.Timeout()
        result=domestic.global_chart(('GC','黄金','商品宏观',''),'day',fail)
        self.assertEqual(result['bars'],[])
        self.assertIn('未替换',result['error'])

    def test_weekly_aggregation_respects_market_day(self):
        def bar(date, price):
            stamp=datetime.fromisoformat(date).replace(tzinfo=ZoneInfo('Asia/Tokyo')).timestamp()
            return [stamp,price,price,price,price,10]
        bars=[bar('2026-12-14',10),bar('2026-12-15',11)]
        self.assertEqual(len(domestic.aggregate_days(bars,'week','Asia/Tokyo')),1)

    def test_sina_backup_uses_matching_brent_series_and_no_other_asset(self):
        urls=[]
        def get(url):
            urls.append(url)
            return SimpleNamespace(text='callback([{"date":"2026-12-17","open":70,"close":71,"low":69,"high":72,"volume":100},{"date":"2026-12-18","open":71,"close":72,"low":70,"high":73,"volume":200}]);')
        result=domestic.sina_reference_history(('BZ','布伦特','商品宏观',''),'day',get)
        self.assertIn('symbol=OIL',urls[0])
        self.assertEqual(len(result['bars']),2)
        with self.assertRaises(ValueError):domestic.sina_reference_history(('DXY','美元','商品宏观',''),'day',get)

    def test_reference_quote_validates_name_and_keeps_source_clock(self):
        def get(url):
            return SimpleNamespace(text='var quote="06:18:13,106,106,105,0,105,107,104,106,美元指数,2026-12-19";')
        value=domestic.sina_reference_quote(('DXY','美元','商品宏观',''),get)
        self.assertEqual(value['price'],106)
        self.assertEqual(value['change'],1)
        self.assertIn('来源时间',value['quote_time'])
        wrong=lambda url:SimpleNamespace(text='var quote="06:18:13,106,106,105,0,105,107,104,106,美元ETF,2026-12-19";')
        with self.assertRaises(ValueError):domestic.sina_reference_quote(('DXY','美元','商品宏观',''),wrong)


if __name__=='__main__': unittest.main()
