"""Spot likely secrets so they are never stored, shown or sent to a model."""
import math
import re

_PATTERNS = [
    ("cloud access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b")),
    ("API key", re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|gsk_[A-Za-z0-9]{20,})")),
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("password in code", re.compile(r"""(?i)\b\w*(?:password|passwd|secret|api_?key|auth_?token)\w*["']?\s*[:=]\s*["']([^"'\s]{8,})["']""")),
    ("password in URL", re.compile(r"\b\w+://[^\s/:@'\"]+:([^\s/@'\"{}$]{4,})@")),
]
_PLACEHOLDER = re.compile(r"(?i)(example|change.?me|placeholder|your[_-]|dummy|test|fake|sample|xxx|\*\*\*|\$\{|<|process\.env|os\.environ)")
MAX_LINE = 500
_LONG = re.compile(r"[A-Za-z0-9+/_\-]{20,}={0,2}")

SECRET_FILE = re.compile(r"(?i)(^|/)(\.env(\..+)?|.*\.(pem|key|p12|pfx|keystore)|id_rsa|id_ed25519|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$")
ENV_TEMPLATE = re.compile(r"(?i)\.env\.(example|sample|template|dist)$")


def find_secrets(text: str) -> list[str]:
    found = []
    for line in text.splitlines():
        line = line[:MAX_LINE]  # some patterns are slow on very long lines
        for kind, pattern in _PATTERNS:
            m = pattern.search(line)
            if m and not _PLACEHOLDER.search(m.group(0)):
                found.append(kind)
                break
    return found


def _entropy(s: str) -> float:
    return -sum(n / len(s) * math.log2(n / len(s)) for n in (s.count(c) for c in set(s)))


_KNOWN = re.compile(
    r"\b(?:sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}|\bgh[pousr]_[A-Za-z0-9]{16,}|\bgithub_pat_[A-Za-z0-9_]{20,}"
    r"|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bgsk_[A-Za-z0-9]{20,}"
    r"|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|-----(?:BEGIN|END) [A-Z ]*PRIVATE KEY-----")


def _looks_random(s: str) -> bool:
    # Long identifiers score fairly high too, so also require digits mixed into the letters.
    if not (re.search(r"[0-9]", s) and re.search(r"[A-Za-z]", s)):
        return False
    return _entropy(s) > (3.0 if re.fullmatch(r"[0-9a-fA-F]+", s) else 3.8)


def redact(line: str) -> str:
    line = line[:MAX_LINE]
    if any(pattern.search(line) for _, pattern in _PATTERNS):
        return "[line removed: possible secret]"
    line = _KNOWN.sub("[redacted]", line)
    return _LONG.sub(lambda m: "[redacted]" if _looks_random(m.group(0)) else m.group(0), line)


def redact_text(text: str) -> str:
    """For free text such as READMEs and docstrings, which can end up on the page."""
    return "\n".join(redact(line) for line in text.split("\n"))
