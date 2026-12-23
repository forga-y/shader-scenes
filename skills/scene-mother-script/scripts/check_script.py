#!/usr/bin/env python3
"""Validate a Shader Scenes creative mother script before implementation.

Checks section presence, frame-grid math, anchor bounds and ending anchor,
id/filename consistency, absence of code fences, downstream prompt presence,
acceptance count and unfilled TODO markers. Tolerates the header/act-table
formatting of existing mother scripts so revision mode can validate them.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path


def section(text: str, num: int) -> str:
    start = text.find(f"## {num}.")
    if start < 0:
        return ""
    end = text.find(f"## {num + 1}.", start)
    return text[start:end] if end >= 0 else text[start:]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    path = args.path
    errors: list[str] = []
    warnings: list[str] = []

    if not path.exists():
        print(f"ERROR: {path} does not exist")
        return 1
    text = path.read_text(encoding="utf-8")
    scene_id = path.stem

    # Header metadata (tolerant of bold markers and 秒/s)
    header_line = next((ln for ln in text.splitlines()[:8] if "版本" in ln), "")
    dur_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:秒|s)", header_line)
    fps_m = re.search(r"(\d+)\s*fps", header_line)
    total_m = re.search(r"(\d+)\s*帧", header_line)
    if not (dur_m and fps_m and total_m):
        fail(errors, "missing duration/fps/totalFrames in header line")
        duration, fps, total = 30.0, 60, 1800
    else:
        duration = float(dur_m.group(1))
        fps = int(fps_m.group(1))
        total = int(total_m.group(1))
        if round(duration * fps) != total:
            fail(errors, f"header totalFrames {total} != duration*fps {round(duration * fps)}")

    id_match = re.search(r"场景 id：`([^`]+)`", text)
    if id_match and id_match.group(1) != scene_id:
        fail(errors, f"scene id {id_match.group(1)} != filename {scene_id}")
    elif not id_match:
        warnings.append("no `场景 id：` marker; relying on filename")

    # Required sections
    sections = {int(m.group(1)) for m in re.finditer(r"^## (\d+)\.", text, re.M)}
    for i in range(11):
        if i not in sections:
            fail(errors, f"missing section ## {i}.")

    # No code fences
    if "```" in text:
        fail(errors, "code fence found; mother script must be code-free")

    # Frame rows in §6
    sec6 = section(text, 6)
    rows = re.findall(r"\| F(\d{4,6})–F(\d{4,6}) \| ([\d.]+)–([\d.]+)s", sec6)
    expected_rows = round(duration / 0.5)
    if len(rows) != expected_rows:
        fail(errors, f"§6 has {len(rows)} rows, expected {expected_rows} (duration/0.5)")
    row_frames = fps // 2
    prev_end = 0
    for idx, (f0, f1, t0, t1) in enumerate(rows):
        a, b = int(f0), int(f1)
        if a != prev_end + 1:
            fail(errors, f"row {idx + 1} starts at F{a:04d}, expected F{prev_end + 1:04d}")
        if b - a + 1 != row_frames and idx != len(rows) - 1:
            fail(errors, f"row {idx + 1} spans {b - a + 1} frames, expected {row_frames}")
        prev_end = b
    if rows and prev_end != total:
        fail(errors, f"last frame row ends at F{prev_end:04d}, expected F{total:04d}")

    # Act table §5 (only inside §5, progress must look like 0.xxxx)
    sec5 = section(text, 5)
    act_rows = re.findall(
        r"^\| (\d+) \| ([\d.]+)–([\d.]+)s \| (\d\.\d{4})–(\d\.\d{4}) \|", sec5, re.M
    )
    if not act_rows:
        fail(errors, "§5 act table not found")
    else:
        for num, s0, s1, p0, p1 in act_rows:
            if abs(float(p0) - float(s0) / duration) > 1e-3 or abs(float(p1) - float(s1) / duration) > 1e-3:
                fail(errors, f"act {num} progress does not match seconds/duration")

    # Anchors §7
    sec7 = section(text, 7)
    anchors = re.findall(r"\| (F\d{4,6}) \|", sec7)
    if "F0001" not in anchors:
        fail(errors, "§7 missing opening anchor F0001")
    loop_frame = f"F{total + 1:04d}"
    if loop_frame not in anchors:
        fail(errors, f"§7 missing ending anchor {loop_frame} (loop closure or single-pass terminal frame)")
    row_ranges = [(int(a), int(b)) for a, b, _, _ in rows]
    for fid in anchors:
        n = int(fid[1:])
        if n == total + 1:
            continue
        if not any(a <= n <= b for a, b in row_ranges):
            fail(errors, f"anchor {fid} is not inside any §6 row")
    if (
        "≡ F0001" not in text
        and "≡F0001" not in text
        and "单程" not in text
        and "定格" not in text
    ):
        warnings.append("state the ending contract explicitly (loop closure ≡ F0001 or single-pass terminal hold)")

    # Downstream prompt §8
    sec8 = section(text, 8)
    if len(sec8.strip()) < 200:
        fail(errors, "§8 downstream prompt missing or too short")

    # Acceptance §9
    sec9 = section(text, 9)
    items = re.findall(r"^- \[ \]", sec9, re.M)
    if len(items) < 10:
        fail(errors, f"§9 has {len(items)} acceptance items, need >= 10")

    # Unfilled TODOs
    todo_count = len(re.findall(r"TODO", text))
    if todo_count:
        fail(errors, f"{todo_count} unfilled TODO markers remain")

    for w in warnings:
        print(f"WARN: {w}")
    if errors:
        for e in errors:
            print(f"ERROR: {e}")
        print(f"\n{path.name}: {len(errors)} error(s), {len(warnings)} warning(s)")
        return 1
    print(f"{path.name}: OK ({len(rows)} frame rows, {len(anchors)} anchors, {len(items)} acceptance items)")
    return 0


def fail(errors: list[str], msg: str) -> None:
    errors.append(msg)


if __name__ == "__main__":
    sys.exit(main())
