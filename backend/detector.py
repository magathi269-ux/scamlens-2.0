"""Offline-first, explainable heuristics. Scores are not probabilities."""
import ipaddress
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from .guide import INTENTS, validate_intent

CONFIG = json.loads((Path(__file__).resolve().parents[1] / "shared/rules.json").read_text(encoding="utf-8"))
URL_PATTERN = re.compile(r"(?:https?://|www\.)[^\s<>\"']+", re.I)
CONTEXT_PATTERN = re.compile(r"\b(?:quoted|quote|reported|someone said|they said|he said|she said|example of|do not say)\b", re.I)
NEGATION = re.compile(r"(?:never|do not|don't|should not)\s+$", re.I)

def level(score):
    return "High" if score >= 60 else "Medium" if score >= 30 else "Low"

def inspect_links(text):
    links = []
    for m in list(URL_PATTERN.finditer(text))[:10]:
        raw = m.group().rstrip(".,;!?)")
        try:
            u = urlsplit(raw if not raw.lower().startswith("www.") else "https://" + raw)
            host = (u.hostname or "").lower().rstrip(".")
            if not host:
                continue
        except ValueError:
            continue
        reasons = []
        if host in CONFIG["url"]["shorteners"]:
            reasons.append("Shortened URL")
        if u.username or u.password:
            reasons.append("Hidden destination / user information")
        if "xn--" in host or not host.isascii():
            reasons.append("Internationalized domain; check spelling")
        try:
            ipaddress.ip_address(host)
            reasons.append("Numeric IP instead of a domain")
        except ValueError:
            pass
        if host.count(".") >= 4:
            reasons.append("Many subdomains")
        links.append({"host": host, "status": "Caution" if reasons else "Not verified", "reasons": reasons,
                      "text": raw})
    return links

def analyze_rules(text, mode="scam", language="English"):
    copy = CONFIG["copy"][language]
    evidence = []
    score = 0
    links = inspect_links(text)
    if mode != "claim":
        for rule in CONFIG["rules"]:
            if mode not in rule["modes"]:
                continue
            matches = []
            for pattern in rule["patterns"]:
                matches.extend(re.finditer(pattern, text, re.I))
            matches = sorted(matches, key=lambda m: (m.start(), -len(m.group())))
            match = next((m for m in matches if not NEGATION.search(text[max(0, m.start()-20):m.start()])), None)
            if match:
                score += rule["weight"]
                evidence.append({"text": match.group(), "category": rule["category"],
                                 "reason": rule["explanation"][language], "source": "rule"})
        if mode == "scam":
            flagged = [link for link in links if link["reasons"]]
            if flagged:
                score += 35
                evidence.extend({"text": link["text"], "category": "URL warning",
                                 "reason": CONFIG["url"]["explanation"][language], "source": "url"}
                                for link in flagged[:3])
    score = min(score, 100)
    contextual = mode == "social" and bool(CONTEXT_PATTERN.search(text))
    out = {
        "mode": mode, "language": language, "score": None if mode == "claim" else score,
        "level": "Unverified" if mode == "claim" else level(score),
        "category": "Claim verification" if mode == "claim" else evidence[0]["category"] if evidence else "No clear signals",
        "explanation": copy["claim"] if mode == "claim" else copy["found"] if evidence else copy["none"],
        "actions": copy[{"scam":"scamActions", "social":"socialActions", "claim":"claimActions"}[mode]],
        "evidence": evidence, "links": [{k:v for k,v in l.items() if k != "text"} for l in links],
        "source": "server-rules", "review_recommended": bool(evidence) or contextual,
        "notices": [copy["context"]] if contextual else [],
    }
    if mode == "claim":
        out["verification"] = {"status":"unverified", "reviews":[], "message":"No online evidence has been checked yet."}
    return out

def merge_ai(result, text, ai):
    """Only accept known categories with exact evidence in the original input."""
    if not isinstance(ai, dict) or not isinstance(ai.get("evidence"), list):
        return result
    categories = {r["category"]: r["weight"] for r in CONFIG["rules"] if result["mode"] in r["modes"]}
    existing = {e["category"] for e in result["evidence"]}
    intent = validate_intent(ai.get("intent"),text) if result["mode"] == "scam" else None
    if intent:
        result["intent"] = intent
        # A model may notice an indirect request that keyword rules missed.
        # Pick only predetermined categories and grounded, localized explanations.
        item = INTENTS[intent["id"]]
        category = item["categories"][0]
        if category in categories and category not in existing:
            result["evidence"].append({"text":intent["quote"], "category":category,
                "reason":item["why"][result["language"]], "source":"ai"})
            result["score"] = min(100, result["score"] + categories[category])
            existing.add(category)
    for candidate in ai["evidence"][:8]:
        if not isinstance(candidate, dict):
            continue
        quote, category, reason = candidate.get("quote"), candidate.get("category"), candidate.get("reason")
        if not all(isinstance(v, str) for v in (quote, category, reason)):
            continue
        if not (3 <= len(quote) <= 180 and quote in text and category in categories and category not in existing and 3 <= len(reason) <= 300):
            continue
        if result["mode"] == "scam":
            reason = next(r["explanation"][result["language"]] for r in CONFIG["rules"] if r["category"] == category)
        result["evidence"].append({"text": quote, "category": category, "reason": reason, "source": "ai"})
        result["score"] = min(100, result["score"] + categories[category])
        existing.add(category)
    result["level"] = level(result["score"])
    if result["evidence"]:
        result["category"] = result["evidence"][0]["category"]
        result["explanation"] = CONFIG["copy"][result["language"]]["found"]
        result["review_recommended"] = True
    result["source"] = "rules+ai"
    result["notices"].append("AI context is assistive; review the actual evidence.")
    return result

def associate_timestamps(result, segments):
    for item in result["evidence"]:
        for segment in segments:
            if item["text"].casefold() in segment["text"].casefold():
                item["start_time"] = segment["start"]
                item["end_time"] = segment["end"]
                break
    return result
