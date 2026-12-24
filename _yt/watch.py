"""Watch queued public YouTube videos with Gemini and save study notes. Standard library only.

queue.json: {"focus": "...", "videos": [{"id": "...", "title": "...", "by": "...", "minutes": 60, "ask": "optional"}]}
Notes are paraphrased with timestamps, never a transcript. The key is read from the environment and never printed.
"""
import json, os, re, sys, time, datetime, urllib.request, urllib.error
from pathlib import Path

HERE = Path(__file__).parent
NOTES = HERE / "notes"; NOTES.mkdir(exist_ok=True)
LOG = HERE / "log.json"
MODELS = [m for m in os.environ.get("GEMINI_MODEL", "gemini-3.8-flash,gemini-2.5-flash").split(",") if m]
DAILY_MINUTES = 450
KEY = os.environ.get("GEMINI_API_KEY", "").strip()
API = "https://generativelanguage.googleapis.com/v1beta/models/"

PROMPT = """Watch this whole video and write study notes for a one-person web and AI studio that plans to email 7,000 small businesses, twice each, to sell services priced $800 to $5,000.
Focus: {focus}
{ask}
Rules: use your own words (quote at most one short phrase under 12 words). Put a [mm:ss] or [h:mm:ss] timestamp on every point. If something is only shown on screen, say "shown on screen". Never fill a gap with a guess: write "not said".

Sections, plain markdown:
1. What it teaches, in 3 lines
2. How they pick the market and build the list (sources, filters, exact signals, how they check an email address)
3. Offers (what was sold, to whom, price, guarantee, why it worked or failed)
4. The emails (length, structure, first line, ask, follow up count and gap). Describe, do not copy.
5. Sending setup (inboxes, domains, per inbox per day, warmup, tools and prices)
6. Numbers claimed (sent, replies, interested, calls, sales), each with whether proof was shown on screen
7. Mistakes and warnings
8. What to use for our case, and what does not apply
9. Trust check: what is the speaker selling, and which claims depend on it
"""

def load(p, d):
    try: return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError: return d

def watch(vid, prompt):
    body = json.dumps({
        "contents": [{"parts": [
            {"file_data": {"file_uri": "https://www.youtube.com/watch?v=" + vid}},
            {"text": prompt}]}],
        "generationConfig": {"mediaResolution": "MEDIA_RESOLUTION_LOW", "maxOutputTokens": 16000},
    }).encode()
    last = ""
    for model in MODELS:
        for wait in (0, 40, 90):
            time.sleep(wait)
            req = urllib.request.Request(API + model + ":generateContent", data=body,
                headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
            try:
                with urllib.request.urlopen(req, timeout=900) as r: out = json.load(r)
                c = (out.get("candidates") or [{}])[0]
                text = "".join(p.get("text", "") for p in c.get("content", {}).get("parts", []) if not p.get("thought"))
                if text.strip(): return text.strip(), model, out.get("usageMetadata", {}), c.get("finishReason")
                last = "empty answer: " + str(c.get("finishReason") or out.get("promptFeedback"))
                break
            except urllib.error.HTTPError as e:
                msg = e.read().decode(errors="replace")[:400].replace(KEY, "***")
                last = f"{model} HTTP {e.code}: {msg}"
                if e.code in (400, 403, 404): break
            except Exception as e:
                last = f"{model} {type(e).__name__}"
    raise RuntimeError(last)

def main():
    if not KEY: sys.exit("GEMINI_API_KEY is not set yet. Add it under Settings, Secrets, Actions.")
    q = load(HERE / "queue.json", {"videos": []}); log = load(LOG, {"days": {}, "errors": {}})
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    for v in q["videos"]:
        vid = v["id"]
        if not re.fullmatch(r"[\w-]{11}", vid) or (NOTES / f"{vid}.md").exists(): continue
        used = log["days"].get(today, 0); mins = float(v.get("minutes", 60))
        if used + mins > DAILY_MINUTES: print("over today's limit, waiting:", vid); continue
        ask = ("Also answer: " + v["ask"]) if v.get("ask") else ""
        try:
            text, model, use, why = watch(vid, PROMPT.format(focus=q.get("focus", ""), ask=ask))
        except RuntimeError as e:
            print("failed", vid, e); log["errors"][vid] = str(e)[:300]; LOG.write_text(json.dumps(log, indent=1)); continue
        head = f"# {v.get('title','')}\n\nBy {v.get('by','')}. https://youtu.be/{vid} ({v.get('minutes','?')} min). Watched {today} by {model}. Finish: {why}.\nAI notes: check a claim against the video before relying on it.\n\n"
        (NOTES / f"{vid}.md").write_text(head + text + "\n", encoding="utf-8")
        log["days"][today] = used + mins; log["errors"].pop(vid, None)
        LOG.write_text(json.dumps(log, indent=1)); print("done", vid, model, use.get("totalTokenCount")); time.sleep(20)

main()
