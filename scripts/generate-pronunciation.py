"""Generate the bundled MP3 clips with piper-tts 1.9 and lameenc 1.9."""

import argparse
import json
from pathlib import Path
import re
import subprocess

import lameenc
from piper_tts import PiperVoice, SynthesisConfig


def render(voice, text, config):
    frames = list(voice.synthesize(text, config))
    if not frames:
        raise ValueError(f"No speech generated for {text!r}")
    return b"".join(frame.audio_int16_bytes for frame in frames)


def encode(pcm, sample_rate):
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(32)
    encoder.set_in_sample_rate(sample_rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    return bytes(encoder.encode(pcm)) + bytes(encoder.flush())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path, help="Piper ONNX voice with its adjacent JSON config")
    parser.add_argument("--segments-only", action="store_true", help="Keep the existing whole-item and slow clips")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    book, sequences, beat = json.loads(subprocess.check_output([
        "node", "-e", """
        require('./data/grade4-upper.js');
        require('./data/phonics.js');
        const { parts, clip, sequence, beat } = EcholyPhonics;
        const sequences = ECHOLY_GRADE4_UPPER.entries.flatMap(({ id, english }) =>
          ['phonics', 'syllables'].map(mode => [sequence(id, mode),
            parts(english, mode).flat().filter(part => part.sound)
              .map(({sound}) => [clip(sound), sound])]));
        process.stdout.write(JSON.stringify([ECHOLY_GRADE4_UPPER, sequences, beat]));
        """,
    ], cwd=root))
    voice = PiperVoice.load(args.model)
    clips = {}
    for entry in book["entries"] + book["sentences"]:
        clips.setdefault(entry["audio"], (entry["english"], False))
    for entry in book["entries"]:
        pieces = re.split(r"[\s·-]+", entry["syllables"])
        text = ", ".join(piece for piece in pieces if re.search(r"[a-z0-9]", piece, re.I))
        clips["slow-" + entry["audio"]] = (text or entry["english"], True)

    pack_path = root / "data/pronunciation.pack"
    index_path = root / "data/pronunciation.json"
    old_index = json.loads(index_path.read_text(encoding="utf-8")) if args.segments_only else {}
    old_pack = pack_path.read_bytes() if args.segments_only else b""
    index, pack = {}, bytearray()
    sr = voice.config.sample_rate

    def append(name, mp3):
        index[name] = [len(pack), len(mp3)]
        pack.extend(mp3)

    for name, (text, slow) in clips.items():
        if args.segments_only:
            offset, length = old_index[name]
            append(name, old_pack[offset:offset + length])
        else:
            config = SynthesisConfig(length_scale=1.15 if slow else 1.0)
            append(name, encode(render(voice, text, config), sr))

    segments = {}
    slot_bytes = 2 * round(beat * sr)
    config = SynthesisConfig(length_scale=1.0, noise_scale=0.3, noise_w_scale=0.5)
    for name, sequence in sequences:
        track = bytearray()
        for clip, sound in sequence:
            if clip not in segments:
                # The voice uses eSpeak's vowel and rhotic consonant IDs for IPA ɝ.
                model_sound = sound.replace("ɝ", "ɜːɹ")
                missing = set(model_sound) - voice.config.phoneme_id_map.keys()
                if missing:
                    raise ValueError(f"Voice is missing phonemes for {sound!r}: {missing}")
                pcm = render(voice, f"[[ {model_sound} ]]", config)
                if len(pcm) > slot_bytes:
                    raise ValueError(f"Segment {sound!r} exceeds the playback interval")
                segments[clip] = pcm.ljust(slot_bytes, b"\0")
                append(clip, encode(pcm + bytes(2 * round(0.3 * sr)), sr))
            track.extend(segments[clip])
        append(name, encode(bytes(track), sr))
    pack_path.write_bytes(pack)
    index_path.write_text(
        "{\n" + ",\n".join(f"  {json.dumps(name)}: {json.dumps(span)}" for name, span in index.items()) + "\n}\n",
        encoding="utf-8", newline="\n",
    )
    print(f"Bundled {len(index)} clips ({len(pack)} bytes)")


if __name__ == "__main__":
    main()
