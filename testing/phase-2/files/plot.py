"""Bar chart of results.tsv as plot.svg, drawn at the size of its box on the slide (420 x 260 pt).

Run it yourself (`python plot.py`) in the folder that holds it: the live picture on the M20 slide
follows plot.svg. ComboDeck never runs it. It needs only the Python standard library.
"""
import csv

width = 420.0
height = 260.0
output = "plot.svg"

with open("results.tsv", newline="") as f:
    rows = list(csv.DictReader(f, delimiter="\t"))

colors = ["#0072b2", "#d55e00", "#009e73", "#cc79a7", "#e69f00", "#56b4e9"]
left, right, top, bottom = 40.0, 12.0, 24.0, 28.0
plot_w = width - left - right
plot_h = height - top - bottom
lo, hi = 0.8, 1.0
slot = plot_w / max(len(rows), 1)
bar = min(slot * 0.6, 48.0)

parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}pt" height="{height}pt" viewBox="0 0 {width} {height}">',
    f'<rect width="{width}" height="{height}" fill="#ffffff"/>',
    f'<text x="{left}" y="15" font-family="sans-serif" font-size="11" fill="#333">'
    f"Accuracy by optimizer (drawn at {width:.0f} x {height:.0f} pt)</text>",
]
for tick in (0.8, 0.85, 0.9, 0.95, 1.0):
    y = top + plot_h * (1 - (tick - lo) / (hi - lo))
    parts.append(f'<line x1="{left}" x2="{width - right}" y1="{y:.2f}" y2="{y:.2f}" stroke="#ddd" stroke-width="0.6"/>')
    parts.append(f'<text x="{left - 4}" y="{y + 3:.2f}" font-family="sans-serif" font-size="9" text-anchor="end" fill="#555">{tick:.2f}</text>')
for i, row in enumerate(rows):
    acc = float(row["acc"])
    h = plot_h * max(0.0, min(1.0, (acc - lo) / (hi - lo)))
    x = left + slot * i + (slot - bar) / 2
    parts.append(f'<rect x="{x:.2f}" y="{top + plot_h - h:.2f}" width="{bar:.2f}" height="{h:.2f}" fill="{colors[i % len(colors)]}"/>')
    parts.append(f'<text x="{x + bar / 2:.2f}" y="{height - 10}" font-family="sans-serif" font-size="10" text-anchor="middle" fill="#333">{row["optimizer"]}</text>')
parts.append("</svg>")

with open(output, "w") as f:
    f.write("\n".join(parts))
