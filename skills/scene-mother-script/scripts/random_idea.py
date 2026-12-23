#!/usr/bin/env python3
"""Deterministic seeded concept draw for Shader Scenes scene scripts.

Reads assets/idea-bank.json, enforces the combination rules in
references/idea-bank.md, and prints a concept JSON for user approval.
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

FIELD_VERBS = {"gather", "breathe", "reveal", "tide", "wake", "kindle"}
ELEMENT_LABEL = {
    "container": "器", "mirror": "镜", "shelter": "伞", "sound": "声",
    "flame": "火", "stone": "石", "water": "水", "wood": "木",
    "light": "光", "vapor": "雾", "time": "时", "particle": "尘",
}


def load_bank(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def draw(rng: random.Random, bank: dict) -> dict:
    subjects = bank["subjects"]
    transfers = bank["transfers"]
    transformations = bank["transformations"]

    subject = rng.choice(subjects)
    transfer = rng.choice(transfers)

    # Rule 1: container transfers need a container subject.
    if transfer["needsContainer"] and subject["element"] != "container":
        subject = rng.choice([s for s in subjects if s["element"] == "container"])

    # Rule 3: field subjects only take field-compatible verbs.
    if subject["track"] == "field" and transfer["verb"] not in FIELD_VERBS:
        transfer = rng.choice([t for t in transfers if t["verb"] in FIELD_VERBS])
        if transfer["needsContainer"]:
            subject = rng.choice([s for s in subjects if s["element"] == "container"])

    # Rule 2: transformation must start from the subject's element family.
    candidates = [t for t in transformations if t["from"] == subject["element"]]
    if not candidates:
        raise SystemExit(f"idea-bank has no transformation for element {subject['element']}")
    transformation = rng.choice(candidates)

    palette = rng.choice(bank["palettes"])
    acts = rng.choice(bank["actStructures"])
    duration = rng.choice(bank["durations"])

    scene_id = f"{transfer['verb']}-{subject['element']}"
    existing = set(bank.get("existingSceneIds", []))
    base_id = scene_id
    suffix = 2
    while scene_id in existing:
        scene_id = f"{base_id}-{'i' * suffix}"
        suffix += 1

    titles = []
    for pattern in bank["titlePatterns"]:
        titles.append(
            pattern.format(
                subject=subject["name"],
                transfer=transfer["name"],
                transformTo=transformation["to"],
                transformFrom=transformation.get("fromLabel", ELEMENT_LABEL.get(subject["element"], subject["element"])),
            )
        )

    one_sentence = (
        f"{subject['name']}经历一次{transfer['name']}："
        f"它化作{transformation['to']}，又被收回原处。"
    )
    kernel = f"{transfer['name']}不是失去，是让{transformation['to']}知道自己有多大。"

    anti = [
        "不做黑夜里一个会发光的道具",
        "不做等距对称的线框弧线",
        "不做无因出现/消失的粒子",
        "不做彩虹色、霓虹、星爆",
        "不做比主体更亮的背景星",
    ]
    if subject["element"] != "water":
        anti.append("不做水面倒影（那是水的语言）")

    return {
        "sceneId": scene_id,
        "titles": titles,
        "oneSentence": one_sentence,
        "kernel": kernel,
        "subject": subject,
        "transfer": transfer,
        "transformation": transformation,
        "palette": palette,
        "acts": acts["acts"],
        "actShape": acts["shape"],
        "actName": acts["name"],
        "duration": duration,
        "antiCliche": anti,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=None, help="deterministic seed; default derives from clock")
    parser.add_argument("--bank", type=Path, default=None, help="path to idea-bank.json")
    parser.add_argument("--out", type=Path, default=None, help="write JSON here instead of stdout")
    args = parser.parse_args()

    seed = args.seed if args.seed is not None else int(time.time_ns() % (2**31))
    bank_path = args.bank or (Path(__file__).resolve().parent.parent / "assets" / "idea-bank.json")
    bank = load_bank(bank_path)
    rng = random.Random(seed)
    concept = draw(rng, bank)
    concept["seed"] = seed

    text = json.dumps(concept, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text + "\n", encoding="utf-8")
        print(f"saved {args.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
