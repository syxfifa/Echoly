"""Import original whole-item MP3s or generate clips with Piper and LAME."""

import argparse
from array import array
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile

CONSONANT_HINTS = {
    "b": "buh", "d": "duh", "f": "fuh", "ɡ": "guh", "h": "huh", "k": "kuh",
    "l": "luh", "m": "muh", "n": "nuh", "p": "puh", "ɹ": "ruh", "s": "suh",
    "t": "tuh", "v": "vuh", "w": "wuh", "z": "zuh", "pl": "pluh", "st": "stuh",
}
CONSONANT_SYMBOLS = frozenset("bdfɡhklmnpɹstvwzθðʃʒŋdʒtʃj")


def render(voice, text, config):
    frames = list(voice.synthesize(text, config))
    if not frames:
        raise ValueError(f"No speech generated for {text!r}")
    return b"".join(frame.audio_int16_bytes for frame in frames)


def segment_prompt(sound):
    if sound in CONSONANT_HINTS:
        return CONSONANT_HINTS[sound], False
    # The vowel in a full syllable already supports its consonants.
    model_sound = sound.replace("ɝ", "ɜːɹ")
    if all(symbol in CONSONANT_SYMBOLS for symbol in model_sound):
        model_sound += "ə"
    return f"[[ {model_sound} ]]", True


def encode(pcm, sample_rate, bitrate=32):
    import lameenc

    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(sample_rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    return bytes(encoder.encode(pcm)) + bytes(encoder.flush())


def write_pack(pack_path, index_path, index, pack):
    pack_path.write_bytes(pack)
    index_path.write_text(
        "{\n" + ",\n".join(f"  {json.dumps(name)}: {json.dumps(span)}" for name, span in index.items()) + "\n}\n",
        encoding="utf-8", newline="\n",
    )


def load_book_meta(root, book_id):
    return json.loads(subprocess.check_output([
        "node", "-e", """
        require('./data/books.js');
        const meta = EcholyBooks.getMeta(process.argv[1]);
        if (!meta) throw new Error('Unknown book: ' + process.argv[1]);
        process.stdout.write(JSON.stringify(meta));
        """, book_id,
    ], cwd=root))


def load_lessons(root, book_id="grade4-upper"):
    meta = load_book_meta(root, book_id)
    return json.loads(subprocess.check_output([
        "node", "-e", """
        require('./data/books.js');
        require('./' + process.argv[1]);
        require('./data/phonics.js');
        const { parts, clip, sequence, interval, splitRate, wholeRate, isLongPhrase } = EcholyPhonics;
        const book = EcholyBooks.get(process.argv[2]);
        if (!book) throw new Error('Book not loaded: ' + process.argv[2]);
        const lessons = book.entries.map(({ id, english, audio }) => ({
          audio, long: isLongPhrase(english),
          sequences: ['phonics', 'syllables'].map(mode => [
            sequence(id, mode), parts(english, mode).flat().filter(part => part.sound)
              .map(({ sound }) => [clip(sound), sound]),
          ]),
        }));
        process.stdout.write(JSON.stringify([book, lessons, { interval, splitRate, wholeRate }]));
        """, meta["script"], book_id,
    ], cwd=root))


def aligned_sequences(lessons, timing, clips, ffmpeg):
    import miniaudio

    sample_rate = 22050
    minimum_slot = 2 * round(timing["interval"] * sample_rate)
    filter_padding = bytes(2 * round(.12 * sample_rate))
    follow_pause = bytes(2 * round(.45 * sample_rate))
    margin = round(.07 * sample_rate)
    voiced = {}
    endings = {}
    timestamps = {}

    def decode(mp3):
        return miniaudio.decode(mp3, nchannels=1, sample_rate=sample_rate).samples

    def slow(pcm, rate):
        return subprocess.check_output([
            ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "s16le", "-ar", str(sample_rate),
            "-ac", "1", "-i", "pipe:0", "-af", f"atempo={rate}", "-f", "s16le", "pipe:1",
        ], input=pcm)

    def prepare_part(part_name, sound):
        if part_name in voiced:
            return voiced[part_name]
        pcm = decode(clips[part_name])
        # Preserve quiet releases and breath sounds at both ends.
        start = next((i for i, value in enumerate(pcm) if abs(value) > 16), None)
        if start is None:
            raise ValueError(f"Silent pronunciation segment {sound!r}")
        end = len(pcm) - next(i for i, value in enumerate(reversed(pcm)) if abs(value) > 16)
        part = pcm[max(0, start - margin):end + margin]
        peak = max(abs(value) for value in part)
        gain = min(4, 18000 / peak)
        samples = array("h", (round(value * gain) for value in part)).tobytes()
        stretched = slow(samples + filter_padding, timing["splitRate"])
        if not stretched:
            raise ValueError(f"Could not slow pronunciation segment {sound!r}")
        clips["point-" + part_name] = encode(stretched, sample_rate, 64)
        voiced[part_name] = stretched
        return stretched

    for lesson in lessons:
        whole = clips[lesson["audio"]]
        for name, segments in lesson["sequences"]:
            parts = [prepare_part(part_name, sound) for part_name, sound in segments]
            if lesson["long"] or len(segments) <= 1:
                clips[name] = whole
                continue
            track = bytearray()
            ends = []
            for part in parts:
                track.extend((part + follow_pause).ljust(minimum_slot, b"\0"))
                ends.append(round(len(track) / (2 * sample_rate), 3))
            if lesson["audio"] not in endings:
                endings[lesson["audio"]] = slow(decode(whole).tobytes(), timing["wholeRate"])
            track.extend(endings[lesson["audio"]])
            timestamps[name] = ends
            clips[name] = encode(bytes(track), sample_rate, 48)
        # Older cached pages still request this path.
        clips["slow-" + lesson["audio"]] = clips[lesson["sequences"][-1][0]]
    return timestamps


def save_clips(clips, timestamps, pack_path, index_path, timing_path=None, book_id="grade4-upper"):
    pack_path.parent.mkdir(parents=True, exist_ok=True)
    index_path.parent.mkdir(parents=True, exist_ok=True)
    index, pack = {}, bytearray()
    for name, audio in clips.items():
        index[name] = [len(pack), len(audio)]
        pack.extend(audio)
    write_pack(pack_path, index_path, index, pack)
    target_timing = timing_path or index_path.with_name("pronunciation-timing.js")
    target_timing.parent.mkdir(parents=True, exist_ok=True)
    body = ",\n".join(f"  {json.dumps(name)}: {json.dumps(ends)}" for name, ends in timestamps.items())
    if book_id == "grade4-upper":
        script = f"'use strict';\n\nglobalThis.ECHOLY_SPLIT_TIMINGS = {{\n{body}\n}};\n"
    else:
        script = f"'use strict';\n\n(globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK ??= {{}})[{json.dumps(book_id)}] = {{\n{body}\n}};\n"
    target_timing.write_text(script, encoding="utf-8", newline="\n")
    print(f"Bundled {len(index)} clips ({len(pack)} bytes)")


def import_original(root, archive, pack_path, index_path, book_id="grade4-upper"):
    meta = load_book_meta(root, book_id)
    book = json.loads(subprocess.check_output([
        "node", "-e", "require('./data/books.js'); require('./' + process.argv[1]); process.stdout.write(JSON.stringify(EcholyBooks.get(process.argv[2])))",
        meta["script"], book_id,
    ], cwd=root))
    originals = {entry["audio"] for entry in book["entries"] + book["sentences"]}
    old_index = json.loads(index_path.read_text(encoding="utf-8"))
    old_pack = pack_path.read_bytes()
    if not originals <= old_index.keys():
        raise ValueError("The current pack is missing whole-item entries.")

    index, pack = {}, bytearray()
    with ZipFile(archive) as source:
        for name, (offset, length) in old_index.items():
            if name in originals:
                clip = source.read(f"audio/{name}")
                # Retain the original MPEG frames without importing source metadata.
                if clip.startswith(b"ID3"):
                    if len(clip) < 10 or any(value & 0x80 for value in clip[6:10]):
                        raise ValueError(f"Invalid ID3 header in {name}")
                    size = sum(value << (7 * (3 - i)) for i, value in enumerate(clip[6:10]))
                    footer = 10 if clip[3] == 4 and clip[5] & 0x10 else 0
                    clip = clip[10 + size + footer:]
                if clip[-128:-125] == b"TAG":
                    clip = clip[:-128]
                if len(clip) <= 256 or clip[0] != 0xff or clip[1] & 0xe0 != 0xe0:
                    raise ValueError(f"No valid MP3 frames in {name}")
            else:
                clip = old_pack[offset:offset + length]
            index[name] = [len(pack), len(clip)]
            pack.extend(clip)
    write_pack(pack_path, index_path, index, pack)
    print(f"Imported {len(originals)} original recordings; kept {len(index) - len(originals)} other clips.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", nargs="?", type=Path, help="Piper ONNX voice with its adjacent JSON config")
    parser.add_argument("--book", default="grade4-upper", help="Book ID registered in data/books.js (default: grade4-upper)")
    parser.add_argument("--original-pack", type=Path, help="Replace the whole-item recordings using a local ZIP with audio/ entries")
    parser.add_argument("--segments-only", action="store_true", help="Keep the existing whole-item clips")
    parser.add_argument("--align-sequences", action="store_true", help="Rebuild split tracks using the current individual and whole-item clips")
    parser.add_argument("--ffmpeg", default="ffmpeg", help="Path to the FFmpeg executable used for pitch-preserving slowdown")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    meta = load_book_meta(root, args.book)
    pack_path = root / meta["audioPack"]
    index_path = root / meta["audioIndex"]
    timing_path = root / meta["timingScript"]
    if args.original_pack:
        if args.model or args.segments_only or args.align_sequences:
            parser.error("--original-pack cannot be combined with synthesis options")
        import_original(root, args.original_pack, pack_path, index_path, args.book)
        return
    book, lessons, timing = load_lessons(root, args.book)
    if args.align_sequences:
        if args.model or args.segments_only:
            parser.error("--align-sequences cannot be combined with synthesis options")
        old_pack = pack_path.read_bytes()
        old_index = json.loads(index_path.read_text(encoding="utf-8"))
        clips = {name: old_pack[offset:offset + length] for name, (offset, length) in old_index.items()}
        timestamps = aligned_sequences(lessons, timing, clips, args.ffmpeg)
        save_clips(clips, timestamps, pack_path, index_path, timing_path, args.book)
        return
    if not args.model:
        parser.error("Supply a Piper model or --original-pack")

    try:
        from piper import PiperVoice, SynthesisConfig
    except ImportError:
        from piper_tts import PiperVoice, SynthesisConfig
    voice = PiperVoice.load(args.model)
    originals = {}
    for entry in book["entries"] + book["sentences"]:
        originals.setdefault(entry["audio"], entry["english"])

    old_index = json.loads(index_path.read_text(encoding="utf-8")) if args.segments_only else {}
    old_pack = pack_path.read_bytes() if args.segments_only else b""
    clips = {}
    sr = voice.config.sample_rate

    for name, text in originals.items():
        if args.segments_only:
            offset, length = old_index[name]
            clips[name] = old_pack[offset:offset + length]
        else:
            clips[name] = encode(render(voice, text, SynthesisConfig()), sr)

    config = SynthesisConfig(length_scale=1.0, noise_scale=0.3, noise_w_scale=0.5)
    hint_config = SynthesisConfig()
    for lesson in lessons:
        for _, segments in lesson["sequences"]:
            for clip, sound in segments:
                if clip in clips:
                    continue
                prompt, raw = segment_prompt(sound)
                if raw:
                    missing = set(prompt[3:-3]) - voice.config.phoneme_id_map.keys()
                    if missing:
                        raise ValueError(f"Voice is missing phonemes for {sound!r}: {missing}")
                pcm = render(voice, prompt, config if raw else hint_config)
                clips[clip] = encode(pcm + bytes(2 * round(0.3 * sr)), sr)
    timestamps = aligned_sequences(lessons, timing, clips, args.ffmpeg)
    save_clips(clips, timestamps, pack_path, index_path, timing_path, args.book)


if __name__ == "__main__":
    main()
