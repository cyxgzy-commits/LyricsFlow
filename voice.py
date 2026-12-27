"""Local text-to-speech worker. One JSON object per line over the parent process's pipes."""
import base64
import io
import json
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / ".voice"))
import numpy as np
import pyopenjtalk


def pronounce(text):
    samples, rate = pyopenjtalk.tts(text, speed=0.93, use_vanilla=True)
    peak = np.max(np.abs(samples))
    if peak < 1:
        raise ValueError("no audio")
    pcm = np.clip(samples * (23500 / peak), -32767, 32767).astype("<i2")
    speech = np.flatnonzero(np.abs(pcm) > 95)
    pcm = pcm[max(0, speech[0] - rate // 16):speech[-1] + rate // 7]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as stream:
        stream.setparams((1, 2, int(rate), 0, "NONE", "NONE"))
        stream.writeframes(pcm.tobytes())
    return base64.b64encode(buf.getvalue()).decode("ascii")


print('{"ready":true}', flush=True)
for line in sys.stdin.buffer:
    task = json.loads(line)
    try:
        answer = {"id": task["id"], "audio": pronounce(task["text"])}
    except Exception as error:
        print(type(error).__name__, file=sys.stderr, flush=True)
        answer = {"id": task["id"], "error": True}
    print(json.dumps(answer), flush=True)
