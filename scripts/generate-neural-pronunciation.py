#!/usr/bin/env python3
"""Generate natural Microsoft Edge Neural TTS audio packs for Echoly textbooks."""

import argparse
import asyncio
import json
import os
from array import array
from pathlib import Path
import subprocess

import edge_tts
import lameenc
import miniaudio

VOICE = "en-US-JennyNeural"
SAMPLE_RATE = 24000

# Clear phonetic pronunciation prompts for individual phonics IPA symbols
IPA_PROMPTS = {
    "b": "buh", "d": "duh", "f": "fuh", "ɡ": "guh", "g": "guh", "h": "huh",
    "k": "kuh", "l": "luh", "m": "muh", "n": "nuh", "p": "puh", "ɹ": "ruh",
    "r": "ruh", "s": "suh", "t": "tuh", "v": "vuh", "w": "wuh", "z": "zuh",
    "j": "yuh", "θ": "thuh", "ð": "thuh", "ʃ": "shh", "ʒ": "zhuh",
    "tʃ": "chuh", "dʒ": "juh", "ŋ": "ing", "ŋk": "ink", "kw": "kwuh",
    "ks": "kss", "bl": "bluh", "bɹ": "bruh", "kl": "kluh", "kɹ": "kruh",
    "dɹ": "druh", "fl": "fluh", "fɹ": "fruh", "ɡl": "gluh", "ɡɹ": "gruh",
    "pl": "pluh", "pɹ": "pruh", "sk": "skuh", "sl": "sluh", "sm": "smuh",
    "sn": "snuh", "sp": "spuh", "st": "stuh", "sw": "swuh", "tɹ": "truh",
    "tw": "twuh", "θɹ": "thruh", "skw": "skwuh", "spl": "spluh", "stɹ": "struh",
    "æ": "ah", "ɛ": "eh", "e": "eh", "ɪ": "ih", "ɑ": "aw", "ɔ": "aw",
    "ʌ": "uh", "ə": "uh", "ʊ": "oo", "u": "oo", "i": "ee",
    "eɪ": "ay", "aɪ": "eye", "ɔɪ": "oy", "aʊ": "ow", "oʊ": "oh",
    "ɑɹ": "ar", "ɔɹ": "or", "ɚ": "er", "ɝ": "er", "ɛɹ": "air",
    "ɪɹ": "ear", "ʊɹ": "oor", "ɔl": "all", "əl": "ul", "ən": "un",
    "ju": "you", "jə": "yuh", "aʊɚ": "hour", "ɪstɚ": "mister",
    "wʌn": "one", "keɪ": "kay", "aɪə": "ire",
}


def load_book_lessons(root: Path, book_id: str):
    return json.loads(subprocess.check_output([
        "node", "-e", """
        require('./data/books.js');
        const meta = EcholyBooks.getMeta(process.argv[1]);
        if (!meta) throw new Error('Unknown book: ' + process.argv[1]);
        require('./' + meta.script);
        require('./data/phonics.js');
        const { parts, clip, pointClip, sequence, isLongPhrase } = EcholyPhonics;
        const book = EcholyBooks.get(process.argv[1]);
        const lessons = book.entries.map(({ id, english, audio }) => ({
          id, english, audio, long: isLongPhrase(english),
          sequences: ['phonics', 'syllables'].map(mode => ({
            mode,
            track: sequence(id, mode),
            segments: parts(english, mode).flat().filter(p => p.sound).map(p => ({
              text: p.text,
              sound: p.sound,
              clip: clip(p.sound),
              pointClip: pointClip(p.sound),
            })),
          })),
        }));
        process.stdout.write(JSON.stringify({ meta, book, lessons }));
        """, book_id,
    ], cwd=root))


def ipa_to_respelling(ipa: str) -> str:
    """Convert a multi-phoneme syllable IPA string into unambiguous English respelling for Edge Neural TTS."""
    if ipa in IPA_PROMPTS:
        return IPA_PROMPTS[ipa]
    s = ipa.strip().replace("ˈ", "").replace("ˌ", "").replace("ː", "")
    # Longest-first IPA tokens: (token, respelling_before_consonant, respelling_at_end)
    tokens = [
        ("aɪɚ", "ire", "ire"),
        ("aʊɚ", "our", "our"),
        ("aɪə", "ire", "ire"),
        ("tʃ", "ch", "ch"),
        ("dʒ", "j", "j"),
        ("eɪ", "ay", "ay"),
        ("aɪ", "igh", "igh"),
        ("ɔɪ", "oy", "oy"),
        ("aʊ", "ow", "ow"),
        ("oʊ", "oh", "oh"),
        ("ɑɹ", "ar", "ar"),
        ("ɔɹ", "or", "or"),
        ("ɛɹ", "air", "air"),
        ("ɪɹ", "eer", "eer"),
        ("ʊɹ", "oor", "oor"),
        ("ju", "yoo", "yoo"),
        ("jə", "yu", "yuh"),
        ("ʃ", "sh", "sh"),
        ("ʒ", "zh", "zh"),
        ("θ", "th", "th"),
        ("ð", "th", "th"),
        ("ŋ", "ng", "ng"),
        ("ɚ", "er", "er"),
        ("ɝ", "er", "er"),
        ("i", "ee", "ee"),
        ("u", "oo", "oo"),
        ("ʊ", "oo", "oo"),
        ("ɑ", "ah", "ah"),
        ("ɔ", "aw", "aw"),
        ("æ", "a", "ah"),
        ("ɛ", "e", "eh"),
        ("e", "e", "eh"),
        ("ɪ", "i", "ih"),
        ("ʌ", "u", "uh"),
        ("ə", "u", "uh"),
        ("ɹ", "r", "r"),
        ("ɡ", "g", "g"),
        ("j", "y", "y"),
    ]
    out = []
    i = 0
    n = len(s)
    while i < n:
        matched = False
        for tok, mid_val, end_val in tokens:
            if s.startswith(tok, i):
                at_end = (i + len(tok) >= n)
                out.append(end_val if at_end else mid_val)
                i += len(tok)
                matched = True
                break
        if not matched:
            out.append(s[i])
            i += 1
    res = "".join(out)
    # Disambiguate short closed syllables ending in single 's' or 'c' (e.g. 'bas' -> 'bass', 'lic' -> 'lik')
    if len(res) == 3 and res[1] in "aeiou" and res[2] == "s" and res[0] not in "aeiou":
        res += "s"
    return res or ipa


def prompt_for_segment(mode: str, text: str, sound: str) -> str:
    if sound in IPA_PROMPTS:
        return IPA_PROMPTS[sound]
    if mode == "syllables":
        return ipa_to_respelling(sound)
    return text.strip() or sound


def trim_and_normalize_pcm(mp3_bytes: bytes) -> bytes:
    decoded = miniaudio.decode(mp3_bytes, nchannels=1, sample_rate=SAMPLE_RATE).samples
    margin = round(0.035 * SAMPLE_RATE)
    start = next((i for i, v in enumerate(decoded) if abs(v) > 120), 0)
    end = len(decoded) - next((i for i, v in enumerate(reversed(decoded)) if abs(v) > 120), 0)
    if end <= start:
        part = decoded
    else:
        part = decoded[max(0, start - margin):min(len(decoded), end + margin)]
    peak = max((abs(v) for v in part), default=1)
    gain = min(1.8, 24000 / peak) if peak > 0 else 1.0
    return array("h", (max(-32767, min(32767, round(v * gain))) for v in part)).tobytes()


def encode_mp3(pcm: bytes, bitrate: int = 48) -> bytes:
    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate)
    enc.set_in_sample_rate(SAMPLE_RATE)
    enc.set_channels(1)
    enc.set_quality(2)
    return bytes(enc.encode(pcm)) + bytes(enc.flush())


async def synth_one(text: str, rate: str, sem: asyncio.Semaphore, retries: int = 4) -> bytes:
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY")
    for attempt in range(retries):
        try:
            async with sem:
                comm = edge_tts.Communicate(text, VOICE, rate=rate, proxy=proxy)
                buf = bytearray()
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        buf.extend(chunk["data"])
                if len(buf) > 256:
                    return bytes(buf)
        except Exception:
            if attempt == retries - 1:
                raise
        await asyncio.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"Failed to synthesize {text!r}")


async def build_book(root: Path, book_id: str, shared_cache: dict, reuse_existing: bool = False, resplit_syllables: bool = False):
    data = load_book_lessons(root, book_id)
    meta, book, lessons = data["meta"], data["book"], data["lessons"]
    pack_path = root / meta["audioPack"]
    index_path = root / meta["audioIndex"]
    timing_path = root / meta["timingScript"]

    existing_clips = {}
    if (reuse_existing or resplit_syllables) and pack_path.exists() and index_path.exists():
        old_pack = pack_path.read_bytes()
        old_index = json.loads(index_path.read_text(encoding="utf-8"))
        existing_clips = {n: old_pack[o:o + l] for n, (o, l) in old_index.items()}

    if resplit_syllables and existing_clips:
        # Only re-synthesize syllable segments using IPA respelling and rebuild break-syllables-* tracks
        jobs = {}
        for lesson in lessons:
            for seq in lesson["sequences"]:
                if seq["mode"] != "syllables":
                    continue
                for seg in seq["segments"]:
                    prompt = prompt_for_segment("syllables", seg["text"], seg["sound"])
                    key = ("syll_seg", seg["clip"])
                    if key not in jobs:
                        jobs[key] = (prompt, "-16%")

        missing = [(k, p, r) for k, (p, r) in jobs.items() if k not in shared_cache]
        sem = asyncio.Semaphore(12)

        async def run_syll_job(k, p, r):
            raw_mp3 = await synth_one(p, r, sem)
            pcm = trim_and_normalize_pcm(raw_mp3)
            shared_cache[k] = (pcm, encode_mp3(pcm, 48))

        if missing:
            await asyncio.gather(*(run_syll_job(k, p, r) for k, p, r in missing))

        clips = dict(existing_clips)
        # Load existing timings to preserve break-phonics-* timings verbatim
        existing_timings = {}
        if timing_path.exists():
            t_raw = subprocess.check_output([
                "node", "-e", """
                const fs = require('fs'), vm = require('vm');
                const ctx = {}; ctx.globalThis = ctx;
                vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), ctx);
                const t = process.argv[2] === 'grade4-upper'
                  ? ctx.ECHOLY_SPLIT_TIMINGS
                  : (ctx.ECHOLY_SPLIT_TIMINGS_BY_BOOK || {})[process.argv[2]];
                process.stdout.write(JSON.stringify(t || {}));
                """, str(timing_path), book_id,
            ], cwd=root)
            existing_timings = json.loads(t_raw)

        follow_pause = bytes(2 * round(0.34 * SAMPLE_RATE))
        minimum_slot = 2 * round(0.76 * SAMPLE_RATE)
        end_pause = bytes(2 * round(0.18 * SAMPLE_RATE))

        for lesson in lessons:
            whole_mp3 = clips[lesson["audio"]]
            whole_pcm = trim_and_normalize_pcm(whole_mp3)
            for seq in lesson["sequences"]:
                if seq["mode"] != "syllables":
                    continue
                segs = seq["segments"]
                for seg in segs:
                    _, seg_mp3 = shared_cache[("syll_seg", seg["clip"])]
                    clips[seg["clip"]] = seg_mp3
                    clips[seg["pointClip"]] = seg_mp3
                if lesson["long"] or len(segs) <= 1:
                    clips[seq["track"]] = whole_mp3
                    existing_timings.pop(seq["track"], None)
                    continue
                track = bytearray()
                ends = []
                for seg in segs:
                    seg_pcm, _ = shared_cache[("syll_seg", seg["clip"])]
                    slot = (seg_pcm + follow_pause).ljust(minimum_slot, b"\0")
                    track.extend(slot)
                    ends.append(round(len(track) / (2 * SAMPLE_RATE), 3))
                track.extend(end_pause)
                track.extend(whole_pcm)
                existing_timings[seq["track"]] = ends
                clips[seq["track"]] = encode_mp3(bytes(track), 48)
            clips["slow-" + lesson["audio"]] = clips[lesson["sequences"][-1]["track"]]

        index, pack = {}, bytearray()
        for name, audio in clips.items():
            index[name] = [len(pack), len(audio)]
            pack.extend(audio)
        pack_path.write_bytes(pack)
        index_path.write_text(
            "{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(s)}" for n, s in index.items()) + "\n}\n",
            encoding="utf-8", newline="\n",
        )
        body = ",\n".join(f"  {json.dumps(n)}: {json.dumps(e)}" for n, e in existing_timings.items())
        if book_id == "grade4-upper":
            script = f"'use strict';\n\nglobalThis.ECHOLY_SPLIT_TIMINGS = {{\n{body}\n}};\n"
        else:
            script = f"'use strict';\n\n(globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK ??= {{}})[{json.dumps(book_id)}] = {{\n{body}\n}};\n"
        timing_path.write_text(script, encoding="utf-8", newline="\n")
        print(f"[{book_id}] Syllable tracks resynthesized via IPA respelling: {len(index)} clips, {len(pack) / 1048576:.2f} MB ({len(missing)} new sylls)")
        return

    # Collect all unique synthesis jobs: (cache_key, prompt, rate)
    jobs = {}
    for entry in book["entries"] + book["sentences"]:
        if reuse_existing and entry["audio"] in existing_clips:
            continue
        key = ("whole", entry["english"])
        jobs[key] = (entry["english"], "-10%")

    if not (reuse_existing and existing_clips):
        for lesson in lessons:
            for seq in lesson["sequences"]:
                for seg in seq["segments"]:
                    prompt = prompt_for_segment(seq["mode"], seg["text"], seg["sound"])
                    key = ("seg", seg["clip"])
                    if key not in jobs:
                        jobs[key] = (prompt, "-16%")

    missing = [(k, p, r) for k, (p, r) in jobs.items() if k not in shared_cache]
    sem = asyncio.Semaphore(10)

    async def run_job(k, p, r):
        raw_mp3 = await synth_one(p, r, sem)
        pcm = trim_and_normalize_pcm(raw_mp3)
        shared_cache[k] = (pcm, encode_mp3(pcm, 48))

    if missing:
        await asyncio.gather(*(run_job(k, p, r) for k, p, r in missing))

    if reuse_existing and existing_clips:
        clips = dict(existing_clips)
        for entry in book["entries"] + book["sentences"]:
            if entry["audio"] not in clips:
                _, mp3 = shared_cache[("whole", entry["english"])]
                clips[entry["audio"]] = mp3
        index, pack = {}, bytearray()
        for name, audio in clips.items():
            index[name] = [len(pack), len(audio)]
            pack.extend(audio)
        pack_path.write_bytes(pack)
        index_path.write_text(
            "{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(s)}" for n, s in index.items()) + "\n}\n",
            encoding="utf-8", newline="\n",
        )
        print(f"[{book_id}] Incremental pack updated: {len(index)} clips, {len(pack) / 1048576:.2f} MB (+{len(missing)} new)")
        return

    clips = {}
    for entry in book["entries"] + book["sentences"]:
        _, mp3 = shared_cache[("whole", entry["english"])]
        clips[entry["audio"]] = mp3

    follow_pause = bytes(2 * round(0.34 * SAMPLE_RATE))
    minimum_slot = 2 * round(0.76 * SAMPLE_RATE)
    end_pause = bytes(2 * round(0.18 * SAMPLE_RATE))
    timestamps = {}

    for lesson in lessons:
        whole_pcm, whole_mp3 = shared_cache[("whole", lesson["english"])]
        for seq in lesson["sequences"]:
            segs = seq["segments"]
            for seg in segs:
                _, seg_mp3 = shared_cache[("seg", seg["clip"])]
                clips[seg["clip"]] = seg_mp3
                clips[seg["pointClip"]] = seg_mp3

            if lesson["long"] or len(segs) <= 1:
                clips[seq["track"]] = whole_mp3
                continue

            track = bytearray()
            ends = []
            for seg in segs:
                seg_pcm, _ = shared_cache[("seg", seg["clip"])]
                slot = (seg_pcm + follow_pause).ljust(minimum_slot, b"\0")
                track.extend(slot)
                ends.append(round(len(track) / (2 * SAMPLE_RATE), 3))
            track.extend(end_pause)
            track.extend(whole_pcm)
            timestamps[seq["track"]] = ends
            clips[seq["track"]] = encode_mp3(bytes(track), 48)

        clips["slow-" + lesson["audio"]] = clips[lesson["sequences"][-1]["track"]]

    pack_path.parent.mkdir(parents=True, exist_ok=True)
    index, pack = {}, bytearray()
    for name, audio in clips.items():
        index[name] = [len(pack), len(audio)]
        pack.extend(audio)

    pack_path.write_bytes(pack)
    index_path.write_text(
        "{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(s)}" for n, s in index.items()) + "\n}\n",
        encoding="utf-8", newline="\n",
    )
    body = ",\n".join(f"  {json.dumps(n)}: {json.dumps(e)}" for n, e in timestamps.items())
    if book_id == "grade4-upper":
        script = f"'use strict';\n\nglobalThis.ECHOLY_SPLIT_TIMINGS = {{\n{body}\n}};\n"
    else:
        script = f"'use strict';\n\n(globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK ??= {{}})[{json.dumps(book_id)}] = {{\n{body}\n}};\n"
    timing_path.write_text(script, encoding="utf-8", newline="\n")
    print(f"[{book_id}] Neural pack ready: {len(index)} clips, {len(pack) / 1048576:.2f} MB (synthesized {len(missing)} new)")


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("books", nargs="+", help="Book IDs to synthesize")
    parser.add_argument("--incremental", action="store_true", help="Reuse existing clips and synthesize missing whole/sentence entries only")
    parser.add_argument("--resplit-syllables", action="store_true", help="Re-synthesize only syllable segments using IPA respelling")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    shared_cache = {}
    for book_id in args.books:
        await build_book(root, book_id, shared_cache, reuse_existing=args.incremental, resplit_syllables=args.resplit_syllables)


if __name__ == "__main__":
    asyncio.run(main())
