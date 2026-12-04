"""Import original whole-item MP3s or generate clips with Piper and LAME."""

import argparse
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile


def render(voice, text, config):
    frames = list(voice.synthesize(text, config))
    if not frames:
        raise ValueError(f"No speech generated for {text!r}")
    return b"".join(frame.audio_int16_bytes for frame in frames)


def encode(pcm, sample_rate):
    import lameenc

    encoder = lameenc.Encoder()
    encoder.set_bit_rate(32)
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


def load_lessons(root):
    return json.loads(subprocess.check_output([
        "node", "-e", """
        require('./data/grade4-upper.js');
        require('./data/phonics.js');
        const { parts, clip, sequence, beat, isLongPhrase } = EcholyPhonics;
        const book = ECHOLY_GRADE4_UPPER;
        const lessons = book.entries.map(({ id, english, audio }) => ({
          audio, long: isLongPhrase(english),
          sequences: ['phonics', 'syllables'].map(mode => [
            sequence(id, mode), parts(english, mode).flat().filter(part => part.sound)
              .map(({ sound }) => [clip(sound), sound]),
          ]),
        }));
        process.stdout.write(JSON.stringify([book, lessons, beat]));
        """,
    ], cwd=root))


def aligned_sequences(lessons, beat, clips):
    import miniaudio

    sample_rate = 22050
    slot = round(beat * sample_rate)
    margin = round(.015 * sample_rate)
    voiced = {}

    def decode(mp3):
        return miniaudio.decode(mp3, nchannels=1, sample_rate=sample_rate).samples

    for lesson in lessons:
        whole = clips[lesson["audio"]]
        for name, segments in lesson["sequences"]:
            if lesson["long"] or len(segments) <= 1:
                clips[name] = whole
                continue
            track = bytearray()
            for part_name, sound in segments:
                if part_name not in voiced:
                    pcm = decode(clips[part_name])
                    try:
                        start = next(i for i, value in enumerate(pcm) if abs(value) > 450)
                        end = len(pcm) - next(i for i, value in enumerate(reversed(pcm)) if abs(value) > 450)
                    except StopIteration as error:
                        raise ValueError(f"Silent pronunciation segment {sound!r}") from error
                    part = pcm[max(0, start - margin):end + margin].tobytes()
                    if len(part) > slot * 2:
                        raise ValueError(f"Segment {sound!r} does not fit in the playback interval")
                    voiced[part_name] = part.ljust(slot * 2, b"\0")
                track.extend(voiced[part_name])
            track.extend(decode(whole).tobytes())
            clips[name] = encode(bytes(track), sample_rate)
        # Older cached pages still request this path.
        clips["slow-" + lesson["audio"]] = clips[lesson["sequences"][-1][0]]


def save_clips(clips, pack_path, index_path):
    index, pack = {}, bytearray()
    for name, audio in clips.items():
        index[name] = [len(pack), len(audio)]
        pack.extend(audio)
    write_pack(pack_path, index_path, index, pack)
    print(f"Bundled {len(index)} clips ({len(pack)} bytes)")


def import_original(root, archive, pack_path, index_path):
    book = json.loads(subprocess.check_output([
        "node", "-e", "require('./data/grade4-upper.js'); process.stdout.write(JSON.stringify(ECHOLY_GRADE4_UPPER))",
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
    parser.add_argument("--original-pack", type=Path, help="Replace the whole-item recordings using a local ZIP with audio/ entries")
    parser.add_argument("--segments-only", action="store_true", help="Keep the existing whole-item clips")
    parser.add_argument("--align-sequences", action="store_true", help="Rebuild split tracks using the current individual and whole-item clips")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    pack_path = root / "data/pronunciation.pack"
    index_path = root / "data/pronunciation.json"
    if args.original_pack:
        if args.model or args.segments_only or args.align_sequences:
            parser.error("--original-pack cannot be combined with synthesis options")
        import_original(root, args.original_pack, pack_path, index_path)
        return
    book, lessons, beat = load_lessons(root)
    if args.align_sequences:
        if args.model or args.segments_only:
            parser.error("--align-sequences cannot be combined with synthesis options")
        old_pack = pack_path.read_bytes()
        old_index = json.loads(index_path.read_text(encoding="utf-8"))
        clips = {name: old_pack[offset:offset + length] for name, (offset, length) in old_index.items()}
        aligned_sequences(lessons, beat, clips)
        save_clips(clips, pack_path, index_path)
        return
    if not args.model:
        parser.error("Supply a Piper model or --original-pack")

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
    for lesson in lessons:
        for _, segments in lesson["sequences"]:
            for clip, sound in segments:
                if clip in clips:
                    continue
                # The voice uses eSpeak's vowel and rhotic consonant IDs for IPA ɝ.
                model_sound = sound.replace("ɝ", "ɜːɹ")
                missing = set(model_sound) - voice.config.phoneme_id_map.keys()
                if missing:
                    raise ValueError(f"Voice is missing phonemes for {sound!r}: {missing}")
                pcm = render(voice, f"[[ {model_sound} ]]", config)
                clips[clip] = encode(pcm + bytes(2 * round(0.3 * sr)), sr)
    aligned_sequences(lessons, beat, clips)
    save_clips(clips, pack_path, index_path)


if __name__ == "__main__":
    main()
