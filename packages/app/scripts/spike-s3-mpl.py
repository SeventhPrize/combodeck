"""Spike S3 realistic writer: a matplotlib "training curve" re-saved every 0.5 s.

Usage: python spike-s3-mpl.py <target.png> <log.json> [frames=30]
"""

import json
import math
import random
import sys
import time

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

target, log_file = sys.argv[1], sys.argv[2]
frames = int(sys.argv[3]) if len(sys.argv) > 3 else 30
log = []
losses = []
for frame in range(frames):
    for _ in range(20):
        step = len(losses)
        losses.append(math.exp(-step / 150) + random.gauss(0, 0.02))
    fig, ax = plt.subplots(figsize=(8, 5), dpi=150)
    ax.plot(losses, lw=1.5)
    ax.set_xlabel("step")
    ax.set_ylabel("loss")
    ax.set_title(f"training loss (frame {frame})")
    fig.savefig(target, metadata={"frame": str(frame)})
    plt.close(fig)
    log.append({"frame": str(frame), "doneAt": int(time.time() * 1000)})
    time.sleep(0.5)

with open(log_file, "w") as f:
    json.dump(log, f)
