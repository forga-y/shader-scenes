#!/usr/bin/env python3
"""Scaffold a Shader Scenes creative mother script with correct frame math.

Modes:
  --brief "..."   expand a user brief (Mode A)
  --random        draw a seeded concept first (Mode B), then scaffold
  --rewrite       insert §0.1 "why the old version must be rebuilt"

The generator computes act boundaries, the 0.5s row grid and anchor skeleton.
It does NOT invent story content; every TODO must be filled by the author.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = SKILL_DIR.parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import random_idea  # noqa: E402


def frame_id(fps: int, seconds: float) -> str:
    return f"F{round(fps * seconds) + 1:04d}"


def build_act_table(duration: float, fps: int, acts: int, shape: list[str] | None) -> tuple[str, list[dict]]:
    rows = []
    bounds = []
    for i in range(acts + 1):
        sec = round(duration * i / acts * fps) / fps
        bounds.append(sec)
    lines = [
        "| 幕 | 时间 | 进度 | 幕名 | 画面任务 | 关键事件 |",
        "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for i in range(acts):
        start, end = bounds[i], bounds[i + 1]
        name = shape[i] if shape and i < len(shape) else f"TODO 幕{i + 1}"
        lines.append(
            f"| {i + 1} | {start:.2f}–{end:.2f}s | {start / duration:.4f}–{end / duration:.4f} "
            f"| **{name}** | TODO | TODO |"
        )
        rows.append({"index": i + 1, "start": start, "end": end, "name": name})
    return "\n".join(lines), rows


def build_frame_rows(duration: float, fps: int, acts: list[dict]) -> str:
    """Global 0.5s grid grouped by the act that owns each row's start time.

    Rows always span fps/2 frames; act boundaries may fall inside a row, which
    is fine — the row still belongs to the act where it begins.
    """
    blocks = []
    current_act = None
    total_rows = round(duration / 0.5)
    for k in range(total_rows):
        t = k * 0.5
        t_end = t + 0.5
        act = next((a for a in acts if a["start"] <= t < a["end"] - 1e-9), acts[-1])
        if act is not current_act:
            current_act = act
            start_f = round(fps * act["start"]) + 1
            end_f = round(fps * act["end"])
            blocks.append(
                f"### 第{act['index']}幕 · {act['name']}（{act['start']:.2f}–{act['end']:.2f}s，"
                f"F{start_f:04d}–F{end_f:04d}）\n"
            )
            blocks.append("| 帧段 | 时间 | 镜头 | 画面主体 | 光与体积 | 事件 | 情绪·叙事 |")
            blocks.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        f0 = round(fps * t) + 1
        f1 = round(fps * t_end)
        blocks.append(
            f"| F{f0:04d}–F{f1:04d} | {t:.1f}–{t_end:.1f}s | TODO | TODO | TODO | TODO | TODO |"
        )
    blocks.append("")
    return "\n".join(blocks)


def build_anchors(duration: float, fps: int, acts: list[dict]) -> str:
    total = round(duration * fps)
    points = [
        ("F0001", 0.0, "开场静态", "TODO"),
        (frame_id(fps, acts[2]["start"]), acts[2]["start"], "第一次释放", "TODO"),
        (frame_id(fps, (acts[3]["start"] + acts[3]["end"]) / 2), (acts[3]["start"] + acts[3]["end"]) / 2, "形态可辨", "TODO"),
        (frame_id(fps, (acts[4]["start"] + acts[4]["end"]) / 2), (acts[4]["start"] + acts[4]["end"]) / 2, "高潮峰值（关系）", "TODO"),
        (frame_id(fps, acts[5]["start"]), acts[5]["start"], "回收开始", "TODO"),
        (frame_id(fps, acts[6]["start"]), acts[6]["start"], "回收完成", "TODO"),
        (frame_id(fps, (acts[6]["start"] + acts[6]["end"]) / 2), (acts[6]["start"] + acts[6]["end"]) / 2, "回响峰值", "TODO"),
        (frame_id(fps, (acts[7]["start"] + acts[7]["end"]) / 2), (acts[7]["start"] + acts[7]["end"]) / 2, "与开场相等", "TODO"),
        (f"F{total + 1:04d}", duration, "闭环 ≡ F0001", "逐项相等"),
    ]
    lines = [
        "| 帧 | 时间 | 进度 | 事件 | 验收要点 |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for fid, sec, event, check in points:
        lines.append(f"| {fid} | {sec:.2f}s | {sec / duration:.4f} | {event} | {check} |")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--id", required=True, help="scene id, must match folder/registry/detail")
    parser.add_argument("--title", default=None, help="作品名; random mode may omit")
    parser.add_argument("--duration", type=float, default=30.0)
    parser.add_argument("--fps", type=int, default=60)
    parser.add_argument("--acts", type=int, default=8)
    parser.add_argument("--brief", default=None)
    parser.add_argument("--random", action="store_true")
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--rewrite", action="store_true")
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    concept = None
    mode = "brief"
    seed = args.seed
    shape = None
    if args.random:
        mode = "random"
        import random as _random
        import time as _time
        seed = args.seed if args.seed is not None else int(_time.time_ns() % (2**31))
        bank = random_idea.load_bank(SKILL_DIR / "assets" / "idea-bank.json")
        concept = random_idea.draw(_random.Random(seed), bank)
        args.duration = concept["duration"]
        args.acts = concept["acts"]
        shape = concept["actShape"]
        if not args.title:
            args.title = concept["titles"][0]
        if not args.brief:
            args.brief = concept["oneSentence"]
    elif args.brief is None:
        parser.error("provide --brief or --random")

    if not args.title:
        parser.error("--title is required in brief mode")

    total = round(args.duration * args.fps)
    row_frames = args.fps // 2
    row_count = round(args.duration / 0.5)
    act_table, acts = build_act_table(args.duration, args.fps, args.acts, shape)
    frame_rows = build_frame_rows(args.duration, args.fps, acts)
    anchors = build_anchors(args.duration, args.fps, acts)

    prompt_tpl = (SKILL_DIR / "assets" / "templates" / "downstream-prompt.md").read_text(encoding="utf-8")
    downstream = (
        prompt_tpl.replace("{{DURATION}}", str(int(args.duration)))
        .replace("{{FPS}}", str(args.fps))
        .replace("{{TOTAL_FRAMES}}", str(total))
        .replace("{{TITLE}}", args.title)
        .replace("{{LOOP_FRAME}}", str(total + 1))
    )

    rewrite_section = ""
    if args.rewrite:
        rewrite_section = (
            "### 0.1 旧版为什么必须整体重做（不是调参能救的）\n\n"
            "- TODO: 写出结构性失败（没有故事 / 没有因果 / 主体轨道用错 / 底座无角色），"
            "不要只写症状。\n"
        )

    tpl = (SKILL_DIR / "assets" / "templates" / "scene-script.md").read_text(encoding="utf-8")
    content = (
        tpl.replace("{{TITLE}}", args.title)
        .replace("{{SCENE_ID}}", args.id)
        .replace("{{DURATION}}", str(int(args.duration)))
        .replace("{{FPS}}", str(args.fps))
        .replace("{{TOTAL_FRAMES}}", str(total))
        .replace("{{MODE}}", mode)
        .replace("{{SEED}}", str(seed) if seed is not None else "—")
        .replace("{{REWRITE_SECTION}}", rewrite_section)
        .replace("{{ACT_COUNT}}", str(args.acts))
        .replace("{{ACT_TABLE}}", act_table)
        .replace("{{ROW_FRAMES}}", str(row_frames))
        .replace("{{ROW_COUNT}}", str(row_count))
        .replace("{{FRAME_ROWS}}", frame_rows)
        .replace("{{ANCHOR_TABLE}}", anchors)
        .replace("{{DOWNSTREAM_PROMPT}}", downstream)
        .replace("{{LOOP_FRAME}}", str(total + 1))
    )

    out = args.out or (REPO_ROOT / "docs" / "creative" / f"{args.id}.md")
    if out.exists() and not args.force:
        print(f"refusing to overwrite {out}; use --force or --out", file=sys.stderr)
        return 1
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(content, encoding="utf-8")

    print(f"saved {out}")
    print(f"mode={mode} duration={args.duration}s fps={args.fps} acts={args.acts} rows={row_count} totalFrames={total}")
    if concept:
        print("concept:")
        print(f"  oneSentence: {concept['oneSentence']}")
        print(f"  kernel: {concept['kernel']}")
        print(f"  titles: {', '.join(concept['titles'])}")
    print("next: fill every TODO, then run scripts/check_script.py on the file.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
