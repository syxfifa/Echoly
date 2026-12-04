"""Generate the bundled MP3 clips with piper-tts 1.9 and lameenc 1.9."""

import argparse
import json
from pathlib import Path
import re
import subprocess

import lameenc
from piper_tts import PiperVoice, SynthesisConfig


def encode(voice, text, *, slow=False):
    frames = list(voice.synthesize(text, SynthesisConfig(length_scale=1.15 if slow else 1.0)))
    if not frames:
        raise ValueError(f"No speech generated for {text!r}")
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(32)
    encoder.set_in_sample_rate(frames[0].sample_rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    pcm = b"".join(frame.audio_int16_bytes for frame in frames)
    return bytes(encoder.encode(pcm)) + bytes(encoder.flush())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path, help="Piper ONNX voice with its adjacent JSON config")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    book = json.loads(subprocess.check_output([
        "node", "-e", "require('./data/grade4-upper.js'); process.stdout.write(JSON.stringify(ECHOLY_GRADE4_UPPER))",
    ], cwd=root))
    voice = PiperVoice.load(args.model)
    clips = {}
    for entry in book["entries"] + book["sentences"]:
        clips.setdefault(entry["audio"], (entry["english"], False))
    for entry in book["entries"]:
        pieces = re.split(r"[\s·-]+", entry["syllables"])
        text = ", ".join(piece for piece in pieces if re.search(r"[a-z0-9]", piece, re.I))
        clips["slow-" + entry["audio"]] = (text or entry["english"], True)

    index = {}
    pack = bytearray()
    for step, (name, (text, slow)) in enumerate(clips.items(), start=1):
        mp3 = encode(voice, text, slow=slow)
        index[name] = [len(pack), len(mp3)]
        pack.extend(mp3)
        if step % 50 == 0:
            print(f"Generated {step}/{len(clips)} clips", flush=True)
    (root / "data/pronunciation.pack").write_bytes(pack)
    (root / "data/pronunciation.json").write_text(
        "{\n" + ",\n".join(f"  {json.dumps(name)}: {json.dumps(span)}" for name, span in index.items()) + "\n}\n",
        encoding="utf-8", newline="\n",
    )
    print(f"Bundled {len(index)} clips ({len(pack)} bytes)")


if __name__ == "__main__":
    main()
