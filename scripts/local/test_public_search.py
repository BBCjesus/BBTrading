import sys, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backtest import symbol_search
import common
import sources.eastmoney as eastmoney


class PublicSearchTests(unittest.TestCase):
    def test_only_exact_search_host_ignores_environment_proxy(self):
        seen=[]
        with patch.object(common,'_em_serial',side_effect=lambda fn:fn()),patch.object(common,'_em_session',side_effect=lambda trust:SimpleNamespace(get=lambda *args,**kwargs:seen.append(trust))):
            common.em_get('https://searchapi.eastmoney.com/api/suggest/get')
            common.em_get('https://searchapi.eastmoney.com.example.org/test')
            common.em_get('https://push2.eastmoney.com/test')
        self.assertEqual(seen,[False,True,True])

    def test_search_preserves_code_name_and_pinyin_candidates(self):
        row={'Code':'300750','Name':'虚构名称','MktNum':'0','SecurityTypeName':'深A','PinYin':'NDSD'}
        with patch.object(eastmoney,'suggest_rows',return_value=[row]):
            for query in ('ndsd','300750','虚构名称'):
                result=symbol_search.build({'query':query})
                self.assertEqual(result['matches'][0]['symbol'],'300750')
                self.assertEqual(result['matches'][0]['pinyin'],'NDSD')

    def test_network_failure_is_explicit_and_does_not_fabricate_candidates(self):
        with patch.object(eastmoney,'suggest_rows',side_effect=ConnectionError()):
            with self.assertRaises(symbol_search.SearchError):symbol_search.build({'query':'ndsd'})


if __name__=='__main__':unittest.main()
