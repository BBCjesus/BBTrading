import unittest
from market_board import contract_catalog

class ContractCatalogTest(unittest.TestCase):
 def test_crypto_and_tradfi_perpetuals_are_selectable(self):
  def row(symbol,kind,status='TRADING',quote='USDT'):
   return dict(symbol=symbol,contractType=kind,status=status,quoteAsset=quote)
  rows=[row('BTCUSDT','PERPETUAL'),row('SQQQUSDT','TRADIFI_PERPETUAL'),row('QQQUSDT','TRADIFI_PERPETUAL'),row('XAGUSDT','TRADIFI_PERPETUAL'),row('OLDUSDT','PERPETUAL','SETTLING'),row('ETHUSDC','PERPETUAL',quote='USDC'),row('BTCUSDT_261225','CURRENT_QUARTER')]
  self.assertEqual([s['symbol'] for s in contract_catalog({'symbols':rows})],['BTCUSDT','SQQQUSDT','QQQUSDT','XAGUSDT'])

if __name__=='__main__':unittest.main()
