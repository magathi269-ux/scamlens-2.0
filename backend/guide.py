"""Trusted playbook and bounded semantic-intent extraction."""
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

GUIDE = json.loads((Path(__file__).resolve().parents[1] / "shared/guide.json").read_text(encoding="utf-8"))
INTENTS = GUIDE["intents"]
URL = re.compile(r"(?:https?://|www\.)[^\s<>\"']+", re.I)
EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
NUMBERS = re.compile(r"(?<!\d)\d(?:[ -]?\d){3,}(?!\d)")
SECRET = re.compile(r"\b(otp|pin|password|passcode|cvv|security code)(\s+(?:is|was|code)\s+|\s*[:=]\s*)(?!\[)([^\s,;.!?]+)",re.I)

def redact(text):
    """Best-effort masking; users must still inspect/remove private information."""
    def mask_url(m):
        try:
            url = urlsplit(m[0] if not m[0].lower().startswith("www.") else "https://"+m[0])
            return "https://"+url.hostname if url.hostname else "[link removed]"
        except ValueError:
            return "[link removed]"
    masked = URL.sub(mask_url, text)
    masked = EMAIL.sub("[email removed]", masked)
    masked = SECRET.sub(lambda m: m[1]+m[2]+"[secret removed]", masked)
    return NUMBERS.sub("[number removed]", masked)

def validate_intent(candidate, text):
    if not isinstance(candidate, dict):
        return None
    name, quote = candidate.get("id"), candidate.get("quote")
    if not isinstance(name, str) or name not in INTENTS or name == "unknown":
        return None
    if not isinstance(quote, str) or not 3 <= len(quote) <= 180 or quote not in text or not quote.strip():
        return None
    return {"id": name, "quote": quote, "source": "llm"}
