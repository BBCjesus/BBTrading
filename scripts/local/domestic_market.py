"""Public edition: read-only domestic-first adapters, with explicit instrument/time semantics."""
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import urlencode
import math
import re
import ast
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess

GLOBAL_IDS = {'SPX': '100.SPX', 'NDX': '100.NDX', 'N225': '100.N225', 'KS200': '100.KOSPI200', 'DXY': '100.UDI', 'usDJI': '100.DJIA'}
FUTURE_IDS = {'GC': '101.GC00Y', 'SI': '101.SI00Y', 'BZ': '112.B00Y'}
US_INDICES = {'usIXIC': '.IXIC', 'usDJI': '.DJI', 'SPX': '.INX', 'NDX': '.NDX'}


def sina_minute_chart(spec, period, get):
    """Unadjusted A-share/index minute candles from one complete Sina response."""
    key, _, group, _ = spec
    scales = {'intraday': 1, 'five': 5, 'm15': 15, 'h1': 60}
    if group != 'A股' or period not in scales or not re.fullmatch(r'(?:sh|sz|bj)\d{6}', key):
        raise ValueError('No verified Sina minute mapping')
    response = get('https://quotes.sina.cn/cn/api/jsonp_v2.php/=/CN_MarketDataService.getKLineData?' + urlencode({
        'symbol': key, 'scale': scales[period], 'ma': 'no', 'datalen': 1023 if period == 'five' else 300,
    }))
    text = response.text.strip()
    if '=(' not in text or not text.endswith(');'):
        raise ValueError('Invalid Sina minute envelope')
    rows = json.loads(text.split('=(', 1)[1][:-2])
    if not isinstance(rows, list) or not 1 < len(rows) <= 1970:
        raise ValueError('Empty or invalid Sina minute history')
    bars = []
    previous = None
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('Invalid Sina minute row')
        stamp = datetime.strptime(row['day'], '%Y-%m-%d %H:%M:%S').replace(tzinfo=ZoneInfo('Asia/Shanghai')).timestamp()
        values = [number(row.get(field)) for field in ('open', 'close', 'low', 'high', 'volume')]
        if (any(value is None for value in values) or any(value <= 0 for value in values[:4])
                or values[4] < 0 or values[2] > min(values[0], values[1]) or values[3] < max(values[0], values[1])
                or values[2] > values[3] or (previous is not None and stamp <= previous)):
            raise ValueError('Invalid or duplicate Sina minute candle')
        bars.append([stamp, *values])
        previous = stamp
    return {'bars': bars, 'source': '新浪财经·分钟不复权', 'period': period,
            'interval_minutes': scales[period], 'session_timezone': 'Asia/Shanghai',
            'coverage_note': '分钟K线不复权，保留来源时间与成交量单位；不拼接其他来源。'}


def number(value):
    if value is None or isinstance(value, bool) or value in ('', '-', '--'):
        return None
    result = float(value)
    return result if math.isfinite(result) else None


def secid(spec, get):
    key, _, group, _ = spec
    if key in GLOBAL_IDS:
        return GLOBAL_IDS[key]
    if key in FUTURE_IDS:
        return FUTURE_IDS[key]
    if key == 'hkHSI':
        return '100.HSI'
    if key == 'hkHSTECH':
        return '124.HSTECH'
    if group == 'A股':
        return ('1.' if key.startswith('sh') else '0.') + key[2:]
    if group == '港股' and key.startswith('hk'):
        return '116.' + key[2:]
    if group == '美股' and key.startswith('us') and key not in US_INDICES:
        code = key[2:]
        data = get('https://searchapi.eastmoney.com/api/suggest/get?' + urlencode({'input': code, 'type': 14, 'count': 10})).json()
        for row in (data.get('QuotationCodeTable') or {}).get('Data') or []:
            quote_id = str(row.get('QuoteID', ''))
            if str(row.get('Code', '')).upper() == code.upper() and quote_id.split('.')[0] in ('105', '106', '107'):
                return quote_id
    raise ValueError('No verified Eastmoney mapping for this instrument')


def eastmoney_quote(spec, get):
    data = get('https://push2.eastmoney.com/api/qt/stock/get?' + urlencode({
        'secid': secid(spec, get), 'fltt': 2, 'invt': 2,
        'fields': 'f43,f58,f60,f169,f170,f86',
    })).json().get('data') or {}
    price = number(data.get('f43'))
    stamp = number(data.get('f86'))
    if price is None or price <= 0 or stamp is None or stamp <= 0:
        raise ValueError('Missing quote price or timestamp')
    return {'price': price, 'change': number(data.get('f169')), 'change_pct': number(data.get('f170')),
            'quote_time': stamp, 'source': '东方财富',
            'note': '数据商连续期货参考序列，非现货；查看报价时间' if spec[0] in FUTURE_IDS else '行情快照，可能延迟；查看报价时间'}


def tencent_quote(spec, get):
    response = get('https://qt.gtimg.cn/q=' + spec[0])
    response.encoding = 'gbk'
    data = response.text.split('"')[1].split('~')
    price = number(data[3])
    stamp = data[30]
    if len(data) < 33 or price is None or price <= 0 or not stamp:
        raise ValueError('Missing Tencent quote')
    return {'price': price, 'change': number(data[31]), 'change_pct': number(data[32]),
            'quote_time': stamp, 'source': '腾讯财经', 'note': '行情快照，可能延迟；查看报价时间'}


def sina_us_quote(spec, get):
    # Only US individual equities, never reinterpret an index code as a stock.
    if spec[0] in US_INDICES or not spec[0].startswith('us'):
        raise ValueError('Not a US stock')
    response = get('https://hq.sinajs.cn/list=gb_' + spec[0][2:].lower().replace('.', '$'))
    response.encoding = 'gbk'
    data = response.text.split('"')[1].split(',')
    price = number(data[1])
    stamp = datetime.strptime(data[3], '%Y-%m-%d %H:%M:%S').replace(tzinfo=ZoneInfo('America/New_York')).timestamp()
    if price is None or price <= 0:
        raise ValueError('Missing Sina quote')
    return {'price': price, 'change': number(data[4]), 'change_pct': number(data[2]), 'quote_time': stamp,
            'source': '新浪财经', 'note': '美股延迟参考行情；原始时间按美东时区解释'}


def asia_index_quote(spec, get):
    if spec[0] == 'N225':
        response = get('https://hq.sinajs.cn/list=b_NKY')
        response.encoding = 'gbk'
        match = re.search(r'var\s+hq_str_b_NKY="([^"]+)";', response.text)
        if not match:
            raise ValueError('Missing Nikkei 225 quote')
        fields = match[1].split(',')
        if fields[0] != '日经225指数':
            raise ValueError('Wrong Nikkei instrument')
        price, change, ratio = [number(value) for value in fields[1:4]]
        stamp = datetime.strptime(fields[6] + ' ' + fields[5], '%Y-%m-%d %H:%M:%S')
        if price is None or price <= 0 or change is None or ratio is None:
            raise ValueError('Invalid Nikkei quote')
        return {'price': price, 'change': change, 'change_pct': ratio,
                'quote_time': stamp.strftime('%Y-%m-%d %H:%M:%S') + '（来源时间）',
                'source': '新浪财经·日经225', 'note': '延迟参考报价；保留来源日期与时钟，非逐笔实时行情。'}
    if spec[0] != 'KS200':
        raise ValueError('No matching Asian index')
    data = get('https://stock.naver.com/api/securityFe/api/index/KPI200/basic').json()
    if data.get('itemCode') != 'KPI200' or data.get('stockName') != '코스피 200':
        raise ValueError('Not KOSPI 200')
    price = number(str(data.get('closePrice', '')).replace(',', ''))
    change = number(str(data.get('compareToPreviousClosePrice', '')).replace(',', ''))
    ratio = number(str(data.get('fluctuationsRatio', '')).replace(',', ''))
    stamp = datetime.fromisoformat(data['localTradedAt'])
    direction = str((data.get('compareToPreviousPrice') or {}).get('code'))
    if price is None or price <= 0 or change is None or ratio is None or stamp.tzinfo is None or direction not in ('1', '2', '3', '4', '5'):
        raise ValueError('Invalid KOSPI 200 quote or time')
    sign = -1 if direction in ('4', '5') else 0 if direction == '3' else 1
    if sign == 0 and (change != 0 or ratio != 0):
        raise ValueError('Inconsistent unchanged quote')
    return {'price': price, 'change': sign * abs(change), 'change_pct': sign * abs(ratio),
            'quote_time': stamp.timestamp(), 'source': 'Naver Finance（KPI200）',
            'note': 'KOSPI200指数参考报价；来源时间含韩国时区，非首尔综合指数。'}


def treasury_history(get):
    data = get('https://datacenter-web.eastmoney.com/api/data/v1/get?' + urlencode({
        'reportName': 'RPTA_WEB_TREASURYYIELD', 'columns': 'ALL', 'pageSize': 300,
        'pageNumber': 1, 'sortColumns': 'SOLAR_DATE', 'sortTypes': -1,
    })).json()
    bars = []
    for row in (data.get('result') or {}).get('data') or []:
        value = number(row.get('EMG00001310'))
        if value is None:
            continue
        stamp = datetime.fromisoformat(row['SOLAR_DATE'][:10]).replace(tzinfo=ZoneInfo('America/New_York')).timestamp()
        # One daily observation, not an invented intraday OHLC candle.
        bars.append([stamp, value, value, value, value, None])
    bars.sort(key=lambda bar: bar[0])
    if not bars:
        raise ValueError('US ten-year daily yield unavailable')
    return {'bars': bars, 'source': '东方财富·中美国债收益率', 'frequency': 'daily',
            'coverage_note': '美国10年期收益率，单位%；日频观测，不是日内实时或盘中高低价。'}


def domestic_quote(spec, get):
    if spec[0] == 'TNX':
        history = treasury_history(get)
        bars = history['bars']
        previous = bars[-2][2] if len(bars) > 1 else None
        return {'price': bars[-1][2], 'change': None if previous is None else bars[-1][2] - previous,
                'change_pct': None, 'quote_time': bars[-1][0], 'source': history['source'], 'note': history['coverage_note']}
    attempts = []
    if spec[0].startswith(('sh', 'sz', 'bj', 'hk', 'us')):
        attempts.append(tencent_quote)
    attempts.append(eastmoney_quote)
    if spec[0] in ('N225', 'KS200'):
        attempts.append(asia_index_quote)
    if spec[0] in FUTURE_IDS or spec[0] == 'DXY':
        attempts.append(sina_reference_quote)
    if spec[2] == '美股' and spec[0] not in US_INDICES:
        attempts.append(sina_us_quote)
    for source in attempts:
        try:
            return source(spec, get)
        except (ValueError, KeyError, TypeError, IndexError, RuntimeError):
            pass
        except Exception as error:
            # HTTP failure is allowed to fall back, without fabricating a quote.
            import requests
            if not isinstance(error, requests.RequestException):
                raise
    if spec[0] in US_INDICES:
        history = sina_index_chart(spec, 'day', get)
        bars = history['bars']
        if len(bars) > 1:
            last, previous = bars[-1][2], bars[-2][2]
            return {'price': last, 'change': last - previous, 'change_pct': (last / previous - 1) * 100,
                    'quote_time': bars[-1][0], 'source': history['source'], 'note': '最近日频收盘数据，非日内实时报价。'}
    raise ValueError('Domestic sources unavailable for this instrument')


def sina_reference_quote(spec, get):
    if spec[0] == 'DXY':
        response = get('https://hq.sinajs.cn/list=DINIW')
        response.encoding = 'gbk'
        row = response.text.split('"')[1].split(',')
        if len(row) < 11 or '美元指数' not in row[9]:
            raise ValueError('Not the dollar index')
        price, previous = number(row[8]), number(row[3])
        date, clock = row[10], row[0]
        note = '美元指数参考报价；时间按来源原文显示，非美元ETF。'
    else:
        symbol, expected = {'GC': ('GC', '黄金'), 'SI': ('SI', '白银'), 'BZ': ('OIL', '布伦特')}[spec[0]]
        response = get('https://hq.sinajs.cn/list=hf_' + symbol)
        response.encoding = 'gbk'
        row = response.text.split('"')[1].split(',')
        if len(row) < 14 or expected not in row[13]:
            raise ValueError('Reference future does not match requested asset')
        price, previous = number(row[0]), number(row[7])
        date, clock = row[12], row[6]
        note = '期货连续参考报价；涨跌按来源上一结算参考值，非现货；时间按来源原文显示。'
    if price is None or price <= 0:
        raise ValueError('Missing reference price')
    datetime.strptime(date + ' ' + clock, '%Y-%m-%d %H:%M:%S')
    return {'price': price, 'change': None if not previous else price - previous,
            'change_pct': None if not previous else (price / previous - 1) * 100,
            'quote_time': date + ' ' + clock + '（来源时间）', 'source': '新浪财经·参考报价', 'note': note}


def aggregate_days(bars, period, timezone='America/New_York'):
    if period == 'day':
        return bars
    groups = {}
    for bar in bars:
        date = datetime.fromtimestamp(bar[0], ZoneInfo(timezone))
        key = date.isocalendar()[:2] if period == 'week' else (date.year, date.month)
        if key not in groups:
            groups[key] = list(bar)
        else:
            current = groups[key]
            current[0] = bar[0]
            current[2] = bar[2]
            current[3] = min(current[3], bar[3])
            current[4] = max(current[4], bar[4])
            current[5] = None if current[5] is None or bar[5] is None else current[5] + bar[5]
    return list(groups.values())


def sina_index_chart(spec, period, get):
    if spec[0] not in US_INDICES or period not in ('day', 'week', 'month'):
        raise ValueError('Sina index history supports daily/weekly/monthly only')
    # Reuse the installed vendor reader in Node, avoiding the Python V8 library's
    # process-global native allocation conflict under concurrent requests on Windows.
    library = importlib.util.find_spec('akshare')
    if not library or not library.origin:
        raise ValueError('Installed source adapter missing')
    constants = Path(library.origin).parent / 'stock/cons.py'
    decoder = None
    for statement in ast.parse(constants.read_text(encoding='utf-8')).body:
        if isinstance(statement, ast.Assign) and any(isinstance(target, ast.Name) and target.id == 'zh_js_decode' for target in statement.targets):
            decoder = ast.literal_eval(statement.value)
            break
    if not isinstance(decoder, str):
        raise ValueError('Installed vendor data reader missing')
    text = get('https://finance.sina.com.cn/staticdata/us/' + US_INDICES[spec[0]]).text
    encoded = text.split('=', 1)[1].split(';', 1)[0].strip().strip('"')
    node = os.environ.get('BBTRADING_NODE') or shutil.which('node')
    if not node:
        raise ValueError('Node runtime missing')
    reader = "const vm=require('node:vm');let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>text+=x);process.stdin.on('end',()=>{const p=JSON.parse(text);const c=vm.createContext({encoded:p.encoded});vm.runInContext(p.decoder,c,{timeout:2000});process.stdout.write(vm.runInContext('JSON.stringify(d(encoded))',c,{timeout:2000}));});"
    result = subprocess.run([node, '-e', reader], input=json.dumps({'decoder': decoder, 'encoded': encoded}),
                            capture_output=True, text=True, encoding='utf-8', timeout=6,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0, check=True)
    rows = json.loads(result.stdout)
    bars = []
    for row in rows:
        date = str(row['date'])[:10]
        stamp = datetime.fromisoformat(date).replace(tzinfo=ZoneInfo('America/New_York')).timestamp()
        prices = [number(row[name]) for name in ('open', 'close', 'low', 'high')]
        if all(value is not None and value > 0 for value in prices):
            bars.append([stamp, *prices, number(row.get('volume'))])
    bars.sort(key=lambda bar: bar[0])
    return {'bars': aggregate_days(bars, period)[-300:], 'source': '新浪财经·美股指数', 'period': period,
            'coverage_note': '按指数原始日频数据展示；周/月按日频聚合，不替换成其他指数。'}


def eastmoney_history(spec, period, get):
    if period == 'h4':
        raise ValueError('Native four-hour candles unavailable')
    if spec[2] not in ('A股', '港股') and period not in ('day', 'week', 'month'):
        raise ValueError('Foreign minute timestamp semantics not verified')
    adjusted = spec[2] in ('A股', '港股', '美股') and spec[0] not in US_INDICES and spec[0] != 'bj899050' and not spec[0].startswith(('sh000', 'sz399')) and spec[0] not in ('hkHSI', 'hkHSTECH')
    query = {'secid': secid(spec, get), 'klt': {'day': 101, 'week': 102, 'month': 103, 'intraday': 5, 'five': 5, 'm15': 15, 'h1': 60}[period],
             'fqt': 1 if adjusted else 0, 'beg': 0, 'end': 20500101, 'lmt': 1500 if period == 'five' else 300,
             'fields1': 'f1,f2,f3,f4,f5,f6', 'fields2': 'f51,f52,f53,f54,f55,f56'}
    data = get('https://push2his.eastmoney.com/api/qt/stock/kline/get?' + urlencode(query)).json().get('data') or {}
    zone = 'America/New_York' if spec[2] == '美股' else 'Asia/Tokyo' if spec[0] == 'N225' else 'Asia/Seoul' if spec[0] == 'KS200' else 'Europe/London' if spec[0] == 'BZ' else 'America/Chicago' if spec[0] in FUTURE_IDS else 'Asia/Shanghai'
    bars = []
    for line in data.get('klines') or []:
        row = line.split(',')
        prices = [number(row[i]) for i in (1, 2, 4, 3)]
        if not all(value is not None and value > 0 for value in prices):
            continue
        stamp = datetime.fromisoformat(row[0]).replace(tzinfo=ZoneInfo(zone)).timestamp()
        bars.append([stamp, *prices, number(row[5])])
    if not bars:
        raise ValueError('Missing history')
    return {'bars': bars, 'source': '东方财富', 'period': period, 'session_timezone': zone,
            'coverage_note': '数据商连续期货序列，非现货；不与其他来源拼接。' if spec[0] in FUTURE_IDS else '历史/分钟数据；股票前复权、指数不复权。'}


def bse50_history(period, get):
    if period not in ('day', 'week', 'month'):
        raise ValueError('BSE 50 backup is daily only')
    rows = get('https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?' + urlencode({
        'symbol': 'bj899050', 'scale': 240, 'ma': 'no', 'datalen': 1023,
    })).json()
    if not isinstance(rows, list):
        raise ValueError('Invalid BSE 50 history response')
    by_date = {}
    for row in rows:
        try:
            stamp = datetime.strptime(row['day'], '%Y-%m-%d').replace(tzinfo=ZoneInfo('Asia/Shanghai')).timestamp()
            prices = [number(row.get(field)) for field in ('open', 'close', 'low', 'high')]
            if not all(value is not None and value > 0 for value in prices):
                continue
            open_price, close, low, high = prices
            if low > min(open_price, close) or high < max(open_price, close) or low > high:
                continue
            volume = number(row.get('volume'))
            by_date[stamp] = [stamp, *prices, volume if volume is not None and volume >= 0 else None]
        except (ValueError, TypeError, KeyError):
            continue
    bars = sorted(by_date.values(), key=lambda bar: bar[0])
    if len(bars) < 2:
        raise ValueError('Insufficient BSE 50 history')
    return {'bars': aggregate_days(bars, period, 'Asia/Shanghai')[-300:],
            'source': '新浪财经·北证50', 'period': period, 'session_timezone': 'Asia/Shanghai',
            'coverage_note': '北证50指数不复权日K；周/月由同源日K聚合，最多读取1023条日K，起始及当前周/月可能不完整，不与其他来源拼接。'}


def global_chart(spec, period, get):
    if spec[0] == 'TNX':
        if period != 'day':
            return {'bars': [], 'error': '收益率目前仅提供日频观测，不构造日内或其他周期K线。'}
        return treasury_history(get)
    if period not in ('day', 'week', 'month'):
        return {'bars': [], 'error': '当前国内优先来源仅核验日/周/月走势，暂不提供未经核对的分钟时间口径。'}
    if spec[0] in US_INDICES and period in ('day', 'week', 'month'):
        try:
            value = sina_index_chart(spec, period, get)
            if len(value['bars']) > 1:
                return value
        except Exception:
            pass
    try:
        return eastmoney_history(spec, period, get)
    except Exception:
        pass
    if period in ('day', 'week', 'month'):
        try:
            return sina_reference_history(spec, period, get)
        except Exception:
            pass
    return {'bars': [], 'error': '国内优先来源暂不可用或不支持该周期；未替换成其他品种，也未填充演示数据。'}


def sina_reference_history(spec, period, get):
    symbols = {'GC': 'GC', 'SI': 'SI', 'BZ': 'OIL'}
    if spec[0] == 'N225':
        rows = (get('https://gi.finance.sina.com.cn/hq/daily?symbol=NKY&num=1000').json().get('result') or {}).get('data') or []
        rows = [{'date': row['d'], 'open': row['o'], 'close': row['c'], 'low': row['l'], 'high': row['h'], 'volume': row.get('v')} for row in rows]
        zone = 'Asia/Tokyo'
    else:
        symbol = symbols.get(spec[0])
        if not symbol:
            raise ValueError('No matching reference series')
        text = get('https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_public=/GlobalFuturesService.getGlobalFuturesDailyKLine?' + urlencode({'symbol': symbol})).text
        rows = json.loads(text[text.index('['):text.rindex(']')+1])
        zone = 'Europe/London' if spec[0] == 'BZ' else 'America/New_York' if spec[0] == 'DXY' else 'America/Chicago'
    bars = []
    for row in rows:
        stamp = datetime.fromisoformat(str(row['date'])[:10]).replace(tzinfo=ZoneInfo(zone)).timestamp()
        prices = [number(row.get(field)) for field in ('open', 'close', 'low', 'high')]
        if all(value is not None and value > 0 for value in prices):
            bars.append([stamp, *prices, number(row.get('volume'))])
    bars.sort(key=lambda bar: bar[0])
    if len(bars) < 2:
        raise ValueError('Insufficient reference history')
    return {'bars': aggregate_days(bars, period, zone)[-300:], 'source': '新浪财经·日频参考序列', 'period': period,
            'coverage_note': '备用来源日频序列，周/月由日频聚合；期货为该来源连续参考序列，不与其他来源拼接。'}
