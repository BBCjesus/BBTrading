"""不可信来源摘录：保留原始观点，仅规范字符、压缩空白并限制长度。
原始响应仍在 raw/；文本不是指令，投资观点不能冒充事实。
safe_url 仍只允许安全形态的 http(s) URL。
"""
from __future__ import annotations

import re
import unicodedata
from urllib.parse import quote

_ZERO_WIDTH = {"​", "‌", "‍", "⁠", "﻿"}  # 零宽空格 / 非连接符 / 连接符 / 词连接符 / BOM
# 不可见的组合 / 选择符:CGJ、蒙文自由变体选择符、变体选择符 VS1–16 / VS17–256(它们是 Mn,不在 Cc/Cf 里)
_INVISIBLE_RANGES = ((0x034F, 0x034F), (0x180B, 0x180D), (0xFE00, 0xFE0F), (0xE0100, 0xE01EF))
def _is_invisible(ch: str) -> bool:
    if ch in _ZERO_WIDTH:
        return True
    cp = ord(ch)
    if any(a <= cp <= b for a, b in _INVISIBLE_RANGES):
        return True
    return unicodedata.category(ch) in ("Cc", "Cf")


def strip_control(text: str) -> str:
    """去掉控制字符、零宽字符与不可见组合 / 选择符(保留换行 / 制表,随后由空白压缩统一处理)。"""
    return "".join(ch for ch in text if ch in ("\n", "\t") or not _is_invisible(ch))


def neutralize_actions(text: str) -> str:
    """保留调用兼容性；BB 不再删改投资动作措辞。"""
    return text


def sanitize_untrusted(text, limit: int = 300) -> str:
    t = unicodedata.normalize("NFKC", str(text or ""))
    t = strip_control(t)
    t = re.sub(r"\s+", " ", t).strip()
    return t[:limit]


def safe_url(url, limit: int = 300) -> str:
    """链接只向模型暴露**校验过形态**的 http(s) URL:剥控制 / 空白 / 不可见字符,非 ASCII 与危险字符百分号编码,截断。
    不是 http(s) 的一律返回空串(远端 IRI 不能直接携带可读指令进提示词)。"""
    u = strip_control(unicodedata.normalize("NFKC", str(url or "")))
    u = re.sub(r"\s+", "", u)
    if not re.match(r"^https?://[^/\s]+", u, re.I):
        return ""
    return quote(u, safe="/:?&=#%+-._~@$,;*")[:limit]  # ()[]!'<> 不放行:它们能从 Markdown 链接里逃出来
