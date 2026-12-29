"""BB 来源摘录的离线回归；仅使用标准库，不访问网络。"""
import sys
import unittest
import unicodedata
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sources import textsafe, yahoo, mappers_global


class BBTextSafetyTest(unittest.TestCase):
    def test_preserve_investment_plan(self):
        text = "假设资金100000元，建仓100元，目标价120元，止盈115元，止损90元，仓位30%，加减仓及2倍杠杆方案。"
        self.assertEqual(textsafe.sanitize_untrusted(text), unicodedata.normalize("NFKC", text))
        self.assertEqual(textsafe.neutralize_actions(text), text)
        self.assertEqual(textsafe.sanitize_untrusted("目標價 / 建 仓 / 止-损"), "目標價 / 建 仓 / 止-损")

    def test_controls_and_length_still_checked(self):
        self.assertEqual(textsafe.sanitize_untrusted("  建\u034f仓\x07\u200b  目标价\ufe0f  "), "建仓 目标价")
        self.assertEqual(textsafe.sanitize_untrusted("a" * 500, 100), "a" * 100)
        self.assertEqual(textsafe.sanitize_untrusted(None), "")

    def test_url_boundary_preserved(self):
        for value in ["javascript:alert(1)", "ftp://example.invalid/a", None]:
            self.assertEqual(textsafe.safe_url(value), "")
        self.assertEqual(textsafe.safe_url("https://example.invalid/a\u200b<b> c"), "https://example.invalid/a%3Cb%3Ec")

    def test_yahoo_preserves_existing_response_advice_fields(self):
        response = {"financialData": {"currentPrice": {"raw": 100}, "targetHighPrice": {"raw": 150},
                    "targetLowPrice": {"raw": 80}, "targetMeanPrice": {"raw": 120},
                    "recommendationKey": "buy", "numberOfAnalystOpinions": {"raw": 10}},
                    "defaultKeyStatistics": {}, "summaryDetail": {}}
        with patch.object(yahoo, "yahoo_quote_summary", return_value=response) as source:
            result = yahoo.key_statistics("AAPL", "US")
        self.assertEqual(source.call_count, 1)
        ctx = {"script": "fixture", "symbol": "AAPL", "market": "US", "source": "fixture",
               "endpoint": "fixture", "raw_ref": "raw/fixture.json"}
        evidence = mappers_global.yahoo_key_statistics_map(result, ctx)["evidence"]
        fields = {e["field"]: e for e in evidence}
        self.assertEqual(fields["analyst_target_mean"]["value"], 120)
        self.assertEqual(fields["analyst_target_mean"]["currency"], "USD")
        self.assertEqual(fields["analyst_recommendation"]["value"], "buy")
        self.assertIn("第三方分析师观点", fields["analyst_target_mean"]["note"])
        self.assertEqual(fields["analyst_target_mean"]["raw_ref"], "raw/fixture.json")


if __name__ == "__main__":
    unittest.main()
