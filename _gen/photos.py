"""Photos for template v2: fresh Google Places photos saved into the preview folder, plus a depth map for the hero.

Local only (needs numpy, opencv, onnxruntime, Pillow and the Depth Anything model from the Juniper preview).
Saved Google photo links expire, so v2 pages never hotlink them: every photo is a small local .webp.
    photos.prepare(record, out_dir) -> {"hero": {...} or None, "more": [...], "credit": [...]}
"""
import io, json, os, re, sys, urllib.parse, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

PREV = Path(__file__).resolve().parent.parent
CACHE = Path(os.environ.get("PHOTO_CACHE") or "C:/Users/user/work/bearly-hq/autopilot/photo-cache")
DEPTH_TOOL = Path("C:/Users/user/work/juniper-birthing-preview/photo")
MAX_PHOTOS = 8
SIZES = {"": 1600, "-s": 800}   # file suffix -> longest side; phones get -s
QUALITY = 70


def maps_key():
    k = os.environ.get("MAPS_KEY")
    if not k:
        m = re.search(r"AIza[0-9A-Za-z_-]+", (PREV / "hunt" / "key.js").read_text(encoding="utf-8"))
        k = m and m.group(0)
    return k


def places_photos(d):
    """Download up to MAX_PHOTOS Places photos once; later runs read the cache. Returns (paths, credits)."""
    dest = CACHE / d["slug"]
    meta = dest / "meta.json"
    if meta.exists():
        m = json.loads(meta.read_text(encoding="utf-8"))
        return [dest / f for f in m["files"]], m["credit"]
    dest.mkdir(parents=True, exist_ok=True)
    # Free first: the photo links saved in the data file still work for a few weeks after scraping.
    files = []
    for i, u in enumerate(d.get("photos", [])[:MAX_PHOTOS]):
        try:
            (dest / f"p{i}.jpg").write_bytes(urllib.request.urlopen(urllib.request.Request(
                re.sub(r"=[^/=]*$", "", u) + "=w1800-h1800-k-no", headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read())
            files.append(f"p{i}.jpg")
        except Exception:
            pass
    if files:
        meta.write_text(json.dumps({"files": files, "credit": []}, indent=1), encoding="utf-8")
        return [dest / f for f in files], []
    key = None if os.environ.get("NO_PLACES") else maps_key()  # NO_PLACES=1: free saved links only, never the billed Places API
    if not key:
        return [], []
    h = {"Content-Type": "application/json", "X-Goog-Api-Key": key,
         "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.photos"}
    body = json.dumps({"textQuery": f"{d['name']}, {d['addr']}", "maxResultCount": 1}).encode()
    try:
        r = json.loads(urllib.request.urlopen(urllib.request.Request(
            "https://places.googleapis.com/v1/places:searchText", body, h), timeout=30).read())
    except Exception as ex:  # no cache written, so the next run tries again
        print("  places search failed:", str(ex)[:80])
        return [], []
    place = (r.get("places") or [{}])[0]
    # The search can land on a neighbour; only trust it when the street number matches.
    num = (re.match(r"\d+", d.get("street", "")) or [""])[0]
    if num and num not in (place.get("formattedAddress") or ""):
        print("  places: address mismatch, no photos:", place.get("formattedAddress"))
        place = {}
    files, credit = [], []
    for i, p in enumerate((place.get("photos") or [])[:MAX_PHOTOS]):
        url = f"https://places.googleapis.com/v1/{p['name']}/media?maxWidthPx=1800&maxHeightPx=1800&key={key}"
        try:
            raw = urllib.request.urlopen(url, timeout=60).read()
        except Exception as ex:
            print("  photo failed:", str(ex)[:80])
            continue
        f = f"p{i}.jpg"
        (dest / f).write_bytes(raw)
        files.append(f)
        for a in p.get("authorAttributions") or []:
            if a.get("displayName") and a["displayName"] not in credit:
                credit.append(a["displayName"])
    meta.write_text(json.dumps({"files": files, "credit": credit}, indent=1), encoding="utf-8")
    return [dest / f for f in files], credit


def sharpness(im):
    import cv2
    g = np.asarray(im.convert("L").resize((400, int(400 * im.height / im.width))), np.float32)
    return float(cv2.Laplacian(g, cv2.CV_32F).var())


def pick_hero(ims, forced=None):
    """Hero = the photo that fills a wide screen best: landscape, sharp, not too dark."""
    if forced is not None and forced < len(ims):
        return forced

    def score(im):
        lum = np.asarray(im.convert("L").resize((64, 64)), np.float32).mean()
        aspect = im.width / im.height
        top = np.asarray(im.resize((64, 64)), np.float32)[:22]
        sky = float(((top[..., 2] > top[..., 0] + 12) & (top.mean(2) > 110)).mean())  # street shots: the inside reads better
        return (2 if aspect >= 1.2 else 1 if aspect >= .95 else 0) * 600 + min(sharpness(im), 900) - abs(lum - 120) * 2 - sky * 1500

    return max(range(len(ims)), key=lambda i: score(ims[i]))


def save_sizes(im, out, stem):
    sizes = {}
    for suf, m in SIZES.items():
        t = im.copy()
        t.thumbnail((m, m), Image.LANCZOS)
        t.save(out / f"{stem}{suf}.webp", quality=QUALITY, method=6)
        sizes[suf] = t.size
    return {"src": f"img/{stem}.webp", "small": f"img/{stem}-s.webp", "w": sizes[""][0], "h": sizes[""][1], "sw": sizes["-s"][0]}


def depth_map(im, path):
    sys.path.insert(0, str(DEPTH_TOOL))
    from prep import depth  # Depth Anything V2 Small, local ONNX
    d = depth(im)  # float 0..1, white = near
    Image.fromarray((d * 255).astype(np.uint8)).resize((512, int(512 * im.height / im.width)), Image.LANCZOS) \
        .save(path, quality=80, method=6)


def prepare(d, out_dir):
    out = Path(out_dir) / "img"
    files, credit = places_photos(d)
    if not files:
        return {"hero": None, "more": [], "credit": []}
    out.mkdir(parents=True, exist_ok=True)
    ims = [ImageOps.exif_transpose(Image.open(f)).convert("RGB") for f in files]
    h = pick_hero(ims, d.get("v2_hero"))
    order = [h] + [i for i in range(len(ims)) if i != h]
    hero = save_sizes(ims[h], out, "hero")
    depth_map(ims[h], out / "hero-d.webp")
    hero["depth"] = "img/hero-d.webp"
    more = [save_sizes(ims[i], out, f"g{n}") for n, i in enumerate(order[1:], 1)]
    return {"hero": hero, "more": more, "credit": credit}
