#!/usr/bin/env python3
"""
Fetch and normalize local 400x300 WebP flashcard illustrations from ARASAAC
(https://arasaac.org, CC BY-NC-SA 4.0) for all 6 new FLTRP primary textbooks.

Usage:
  python scripts/fetch-arasaac-illustrations.py
  python scripts/fetch-arasaac-illustrations.py --dry-run
"""

import argparse
import concurrent.futures
import csv
import glob
import io
import json
import os
import re
import sys
import time
import urllib.request
from PIL import Image

ARASAAC_INDEX_URL = "https://api.arasaac.org/v1/pictograms/all/en"
ARASAAC_IMG_URL = "https://static.arasaac.org/pictograms/{pid}/{pid}_500.png"
TWEMOJI_PNG_URL = "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/{code}.png"
FLUENT_3D_URL = "https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/{asset}"

# Explicit curated synonyms / British-to-American / phrase mappings for ARASAAC
SYNONYM_MAP = {
    # Grade 3 Lower
    "which": ["what", "choose", "question"],
    "toe": ["toes", "foot"],
    "part": ["piece", "body"],
    "hey": ["hello", "hi"],
    "yummy": ["delicious", "tasty", "eat"],
    "what about": ["question", "ask"],
    "grape": ["grapes"],
    "early": ["morning", "wake up", "alarm clock"],
    "still": ["wait", "continue"],
    "afternoon tea": ["tea", "cup of tea"],
    "every": ["all", "everyone"],
    "dumpling": ["ravioli", "gyoza", "empanada", "noodles"],
    "hobby": ["hobbies", "free time", "play"],
    "lot": ["many", "a lot", "much"],
    "stay": ["remain", "wait", "home"],
    "interesting": ["curious", "wonder", "book"],
    "grow up": ["grow", "adult"],
    "tick-tock": ["clock", "watch"],
    "o'clock": ["clock", "time"],
    "half past": ["clock", "half"],
    "urgh": ["disgust", "yuck", "bad"],
    "class": ["classroom", "lesson"],
    "evening": ["sunset", "dusk", "night"],
    "art": ["painting", "paint", "draw"],
    "something": ["object", "gift", "box"],
    "idea": ["light bulb", "think"],
    "soon": ["fast", "clock", "hurry"],
    "busy": ["work", "working"],
    "sure": ["yes", "ok", "okay"],
    "afterschool": ["school", "play", "homework"],

    # Grade 3 Upper
    "ms": ["woman", "teacher", "lady"],
    "let's": ["go", "together"],
    "meet": ["greet", "shake hands", "friends"],
    "oh": ["surprise", "surprised"],
    "here you are": ["give", "present"],
    "dear": ["love", "heart"],
    "thing": ["object", "objects", "toy"],
    "schoolbag": ["backpack", "school bag", "bag"],
    "not": ["no", "wrong"],
    "lost and found": ["lost", "find", "search"],
    "colourful": ["colorful", "rainbow", "colors"],
    "hooray": ["celebrate", "happy", "cheer"],
    "magical": ["magic", "magician", "wand"],
    "chinese knot": ["knot", "lantern", "ribbon"],
    "only": ["one", "alone"],
    "cheep": ["chick", "bird"],
    "all around": ["around", "world", "circle"],
    "everywhere": ["world", "earth", "around"],
    "come on": ["go", "run", "cheer"],
    "miaow": ["cat", "meow"],
    "their": ["they", "them"],
    "cooking": ["cook", "chef"],

    # Grade 4 Lower
    "night owl": ["owl", "night"],
    "feeling": ["feelings", "emotions", "heart"],
    "huge": ["big", "giant", "enormous"],
    "talent": ["star", "trophy", "skill"],
    "shine": ["sun", "bright", "star"],
    "just": ["only", "one"],
    "come true": ["dream", "wish", "star"],
    "drama": ["theater", "theatre", "stage"],
    "fair": ["market", "carnival", "festival"],
    "dot": ["point", "circle"],
    "raindrop": ["drop", "rain"],
    "special": ["star", "gift", "different"],
    "keeper": ["guard", "caretaker", "zookeeper"],
    "lovely": ["cute", "beautiful", "pretty"],
    "hometown": ["town", "village", "home"],
    "clever": ["smart", "intelligent", "brain"],
    "mr": ["man", "gentleman"],
    "uniform": ["school uniform", "clothes"],

    # Grade 5 Lower
    "holiday": ["holidays", "vacation", "beach"],
    "training": ["train", "exercise", "sport"],
    "mean": ["explain", "meaning", "dictionary"],
    "kill": ["danger", "stop", "skull", "cross"],
    "difficulty": ["problem", "hard", "difficult"],
    "care home": ["nursing home", "hospital", "grandparents"],
    "playful": ["play", "happy", "puppy"],
    "side": ["next to", "beside", "left"],
    "lunchtime": ["lunch", "eat"],
    "become": ["change", "grow", "transform"],
    "most": ["many", "more", "trophy"],
    "hero": ["superhero", "medal"],
    "mystery": ["detective", "question", "magnifying glass"],
    "science fiction": ["spaceship", "robot", "astronaut"],
    "fantasy": ["castle", "dragon", "magic"],
    "thousand": ["1000", "numbers", "money"],
    "nation": ["country", "flag", "world"],
    "horseback": ["horse", "ride a horse", "horse riding"],
    "secret": ["whisper", "shh", "lock"],
    "title": ["book", "headline", "name"],
    "friendly": ["friend", "friends", "smile"],
    "would": ["please", "polite", "want"],
    "british": ["united kingdom", "uk", "london", "england"],
    "icebox": ["fridge", "refrigerator"],
    "ago": ["past", "history", "clock"],
    "silk": ["scarf", "fabric", "cloth"],
    "really": ["surprise", "surprised", "question"],
    "pull": ["to pull", "drag", "tug"],
    "voice": ["speak", "talk", "microphone"],
    "coin": ["coins", "money"],
    "carefully": ["careful", "caution", "attention"],
    "its": ["it", "dog"],
    "shiny": ["sparkle", "diamond", "star"],
    "aha": ["idea", "light bulb", "understand"],
    "message": ["letter", "envelope", "mail", "text message"],
    "high-speed": ["high speed train", "train", "fast"],
    "teahouse": ["tea", "cafe", "coffee shop"],
    "million": ["money", "numbers", "1000"],
    "ladder": ["step ladder", "stairs", "climb"],
    "steel": ["metal", "iron", "bridge"],

    # Grade 5 Upper
    "food group": ["food", "healthy food", "vegetables"],
    "enough": ["stop", "full", "ok"],
    "that's enough": ["stop", "enough"],
    "sleepy": ["tired", "sleep", "yawn"],
    "whoa": ["stop", "calm", "surprise"],
    "useful": ["tool", "tools", "help"],
    "each": ["one", "everyone", "share"],
    "off": ["turn off", "switch off", "away"],
    "er": ["think", "question"],
    "parent": ["parents", "family"],
    "openly": ["open", "talk", "honest"],
    "healthily": ["healthy", "salad", "apple"],
    "sentence": ["write", "text", "read"],
    "be late for school": ["late", "school", "clock"],
    "hurry": ["run", "fast", "late"],
    "afraid": ["scared", "fear", "frightened"],
    "hundred": ["100", "numbers"],
    "fries": ["french fries", "chips"],
    "bright": ["sun", "light", "lamp"],
    "mooncake": ["cake", "moon", "cookie"],
    "zookeeper": ["zoo", "animals", "vet"],
    "merry": ["happy", "christmas", "joy"],

    # Grade 6 Upper
    "pocket money": ["piggy bank", "money", "coins"],
    "golden touch": ["gold", "hand", "magic"],
    "clang": ["bell", "sound", "noise"],
    "saving": ["piggy bank", "save money", "money"],
    "crayon": ["wax crayon", "crayons", "colored pencil"],
    "opinion": ["think", "speak", "talk"],
    "fact": ["true", "check", "book"],
    "than": ["compare", "balance", "scale"],
    "debate": ["talk", "argue", "discussion", "meeting"],
    "fairy tale": ["castle", "princess", "story", "book"],
    "grassland": ["meadow", "grass", "field"],
    "natural": ["nature", "forest", "leaf"],
    "wonder": ["amazed", "pyramid", "world"],
    "square kilometre": ["map", "measure", "ruler"],
    "deep": ["sea", "ocean", "hole"],
    "interested": ["curious", "read", "look"],
    "invention": ["light bulb", "robot", "idea"],
    "easily": ["easy", "ok", "smile"],
    "inventor": ["scientist", "light bulb", "engineer"],
    "bird feeder": ["bird", "birdhouse", "seeds"],
    "instrument": ["musical instrument", "guitar", "music"],
    "matter": ["important", "exclamation", "question"],
    "runny": ["cold", "tissue", "sneeze", "nose"],
    "sore": ["pain", "hurt", "throat"],
    "gladly": ["happy", "smile", "joy"],
    "view": ["landscape", "window", "mountain"],
    "cultural": ["culture", "museum", "festival"],
}


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:40] or "word"


def load_index() -> list:
    cache_path = os.path.join(os.environ.get("TEMP", "/tmp"), "arasaac_en.json")
    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 100_000:
        with open(cache_path, encoding="utf-8") as f:
            return json.load(f)
    req = urllib.request.Request(ARASAAC_INDEX_URL, headers={"User-Agent": "Echoly/1.0"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        raw = resp.read()
    with open(cache_path, "wb") as f:
        f.write(raw)
    return json.loads(raw.decode("utf-8"))


def build_kw_map(pics: list) -> dict:
    kw_map = {}
    for p in pics:
        if p.get("violence") or p.get("sex"):
            continue
        pid = p["_id"]
        base_score = 0
        if not p.get("aacColor", True):
            base_score += 5
        if p.get("schematic"):
            base_score += 3
        for idx, kw in enumerate(p.get("keywords", [])):
            k = (kw.get("keyword") or "").strip().lower()
            if not k:
                continue
            # Prefer primary keyword (idx == 0) and standard color pictograms
            s = base_score + (0 if idx == 0 else 2) + (0 if kw.get("hasLocution") else 1)
            kw_map.setdefault(k, []).append((s, pid))
            pl = (kw.get("plural") or "").strip().lower()
            if pl and pl != k:
                kw_map.setdefault(pl, []).append((s + 1, pid))
    for k in kw_map:
        kw_map[k].sort()
    return kw_map


def clean_variants(w: str) -> list:
    w0 = w.strip()
    cands = [w0.lower()]
    w1 = re.sub(r"\([^)]*\)", "", w0).strip().lower()
    if w1 and w1 not in cands:
        cands.append(w1)
    w2 = re.sub(r"[\.\!\?…]+", "", w1).strip()
    if w2 and w2 not in cands:
        cands.append(w2)
    if "-" in w2:
        cands.append(w2.replace("-", " "))
        cands.append(w2.replace("-", ""))
    if " " in w2:
        cands.append(w2.replace(" ", "-"))
    for pref in ("to ", "a ", "an ", "the ", "be "):
        if w2.startswith(pref):
            cands.append(w2[len(pref):].strip())
    if w2.endswith("s") and len(w2) > 3:
        cands.append(w2[:-1])
    if w2.endswith("es") and len(w2) > 4:
        cands.append(w2[:-2])
    return cands


def resolve_pid(english: str, kw_map: dict):
    key = english.strip().lower()
    # 1. Direct / clean variants
    for c in clean_variants(english):
        if c in kw_map:
            return kw_map[c][0][1], f"direct:{c}"
    # 2. Curated synonyms
    for syn in SYNONYM_MAP.get(key, []):
        for c in clean_variants(syn):
            if c in kw_map:
                return kw_map[c][0][1], f"syn:{c}"
    # 3. Last-resort token match for multi-word phrases
    tokens = [t for t in re.split(r"[^a-z0-9]+", key) if len(t) > 2]
    for tok in reversed(tokens):
        if tok in kw_map:
            return kw_map[tok][0][1], f"tok:{tok}"
    return None, "miss"


def download_and_convert(pid: int, out_path: str) -> tuple:
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500:
        return (True, "cached", os.path.getsize(out_path))
    url = ARASAAC_IMG_URL.format(pid=pid)
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Echoly/1.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                raw = r.read()
            img = Image.open(io.BytesIO(raw)).convert("RGBA")
            canvas = Image.new("RGB", (400, 300), (255, 255, 255))
            img.thumbnail((272, 272), Image.Resampling.LANCZOS)
            x = (400 - img.width) // 2
            y = (300 - img.height) // 2
            canvas.paste(img, (x, y), img)
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            canvas.save(out_path, format="WEBP", quality=84, method=6)
            return (True, "downloaded", os.path.getsize(out_path))
        except Exception as e:
            last_err = e
            time.sleep(0.5 * (attempt + 1))
    return (False, str(last_err), 0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--workers", type=int, default=12)
    args = parser.parse_args()

    pics = load_index()
    kw_map = build_kw_map(pics)

    books = sorted(glob.glob("data/sources/grade*.csv"))
    tasks = []
    misses = []
    book_plans = {}

    for b in books:
        book_id = os.path.splitext(os.path.basename(b))[0]
        with open(b, encoding="utf-8-sig") as f:
            rows = list(csv.DictReader(f))
        word_idx = 0
        plan = []
        for r in rows:
            if r.get("kind") == "sentence":
                continue
            word_idx += 1
            en = r["english"].strip()
            pid, how = resolve_pid(en, kw_map)
            fname = f"{word_idx:03d}-{slugify(en)}.webp"
            rel_path = f"illustrations/{book_id}/{fname}"
            out_path = os.path.join("data", "illustrations", book_id, fname)
            if pid is None:
                misses.append((book_id, word_idx, en, r["chinese"]))
            else:
                tasks.append((book_id, word_idx, en, pid, how, out_path, rel_path))
                plan.append((en, rel_path, pid, how))
        book_plans[book_id] = plan

    print(f"Matched {len(tasks)}/{len(tasks) + len(misses)} words across {len(books)} books.")
    if misses:
        print("STILL MISSING:")
        for m in misses:
            print("  ", m)
        if not args.dry_run:
            sys.exit(1)

    if args.dry_run:
        return

    # Deduplicate downloads by pid -> temp cache so duplicate words across books don't re-fetch
    pid_to_bytes = {}
    unique_pids = sorted({t[3] for t in tasks})
    print(f"Downloading {len(unique_pids)} unique ARASAAC pictograms with {args.workers} workers...")

    def fetch_pid(pid):
        url = ARASAAC_IMG_URL.format(pid=pid)
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Echoly/1.0"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    raw = r.read()
                img = Image.open(io.BytesIO(raw)).convert("RGBA")
                canvas = Image.new("RGB", (400, 300), (255, 255, 255))
                img.thumbnail((272, 272), Image.Resampling.LANCZOS)
                x = (400 - img.width) // 2
                y = (300 - img.height) // 2
                canvas.paste(img, (x, y), img)
                buf = io.BytesIO()
                canvas.save(buf, format="WEBP", quality=84, method=6)
                return pid, buf.getvalue(), None
            except Exception as e:
                if attempt == 3:
                    return pid, None, str(e)
                time.sleep(0.5 * (attempt + 1))

    ok_pids = 0
    failed_pids = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
        for pid, data, err in ex.map(fetch_pid, unique_pids):
            if data is not None:
                pid_to_bytes[pid] = data
                ok_pids += 1
            else:
                failed_pids.append((pid, err))

    print(f"Fetched {ok_pids}/{len(unique_pids)} unique pictograms. Failed: {len(failed_pids)}")
    if failed_pids:
        for fp in failed_pids[:10]:
            print("  FAIL:", fp)
        sys.exit(1)

    # Write all book files (overwriting any old partial files cleanly)
    total_bytes = 0
    for book_id, word_idx, en, pid, how, out_path, rel_path in tasks:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "wb") as f:
            f.write(pid_to_bytes[pid])
        total_bytes += len(pid_to_bytes[pid])

    print(f"Wrote {len(tasks)} WebP illustrations ({total_bytes / 1024 / 1024:.2f} MB total).")

    # Update CSVs with illustration column
    for b in books:
        book_id = os.path.splitext(os.path.basename(b))[0]
        with open(b, encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            fieldnames = list(reader.fieldnames)
            rows = list(reader)
        if "illustration" not in fieldnames:
            fieldnames.append("illustration")
        word_idx = 0
        for r in rows:
            if r.get("kind") == "sentence":
                r["illustration"] = ""
                continue
            word_idx += 1
            en = r["english"].strip()
            fname = f"{word_idx:03d}-{slugify(en)}.webp"
            r["illustration"] = f"illustrations/{book_id}/{fname}"
        with open(b, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)
        print(f"Updated CSV: {b} ({word_idx} illustrations)")


if __name__ == "__main__":
    main()
