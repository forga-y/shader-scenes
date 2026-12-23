---
name: scene-mother-script
description: Author, revise and validate Shader Scenes creative mother scripts (docs/creative/scene-id.md) before any scene code is written. Supports two entry modes — turning a short user brief into a complete story/causal/frame-level script, and seeded random concept generation — plus feedback-driven revision of an existing script. Use when a new artwork needs a script, when an existing scene is rejected as "no story / just particles", or when the user asks to write, rewrite, randomize or tighten a scene script.
agent_created: true
metadata:
  version: "1.1.0"
---

# Scene Mother Script

Write the creative mother script before writing scene code. A Shader Scenes artwork
without a script becomes a glowing prop: bright, busy, and impossible to retell.
This skill produces `docs/creative/<scene-id>.md` — the single source of truth
for story, causality, frame-by-frame picture content, downstream generation
prompts and acceptance criteria.

## What this skill is for

- Turning a short description ("a bottle that pours a galaxy") into a complete
  30s / 8-act mother script.
- Generating a fresh concept from a seeded random draw when no brief exists.
- Revising an existing mother script after user feedback, keeping frame math,
  anchors, downstream prompt and acceptance list consistent.
- Validating that a script is frame-exact, loop-closed, code-free and retellable
  before implementation starts.

## What this skill is not for

- Writing scene TypeScript, shaders or registry entries. Implementation belongs
  to the `threejs-procedural-art` skill and the scene's own implementation doc.
- Inventing a parallel architecture or new doc directory layout.
- Producing marketing copy disconnected from what the frame table promises.

## Entry modes

### Mode A — brief-driven (`--brief`)

Use when the user gives any description, reference image, mood word or rejected
screenshot. Expand it through `references/story-craft.md`:

1. Restate the brief as a **relationship or change**, not an object list.
2. Find the kernel (what the viewer takes away) and the anti-cliché list.
3. Build the causal chain before choosing any visual effect.
4. Only then pick subject track (physical vs field), palette family and act
   structure from `references/shader-scenes-conventions.md`.

If the brief is a rejected existing scene, first write §0.1 "why the old version
cannot be fixed by tuning" — name the structural failure, not the symptoms.

### Mode B — random generation (`--random`)

Use when the user asks for a new idea, "random one", or provides no brief.

1. Run `scripts/random_idea.py --seed <n>` to draw a structured concept from the
   curated banks in `references/idea-bank.md`. The draw is deterministic for a
   given seed and rejects combinations that violate the anti-cliché rules.
2. Present the drawn concept (one sentence + kernel + 3 candidate titles) to the
   user and ask for approval or a re-roll before expanding. Do not silently
   commit a random idea to a full script.
3. After approval, continue exactly as Mode A from step 2.

### Mode C — revision (`--revise`)

Use when feedback arrives after implementation or after a previous script pass.

1. Read the existing mother script and the implementation doc named in §10.
2. Classify the feedback: story-level, layer-level, frame-level, or metadata.
3. Edit the smallest set of sections that owns the failure; then propagate to
   every dependent section (causal chain → act table → frame rows → anchors →
   downstream prompt → acceptance list → §10).
4. Bump the script version and record the change reason in §0 or §10. Never
   leave a frame row contradicting an anchor.

## Workflow

### 1. Scaffold with the deterministic generator

Run `scripts/new_script.py` instead of hand-writing the skeleton. It computes
frame ranges, progress anchors and the 0.5s row grid from duration / fps / act
count, and fills the template in `assets/templates/scene-script.md`.

```bash
python scripts/new_script.py \
  --id <scene-id> --title "<作品名>" \
  --duration 30 --fps 60 --acts 8 \
  --brief "<一句话>"            # Mode A
# or
python scripts/new_script.py --id <scene-id> --title "<作品名>" --random --seed 42
```

The generator writes a skeleton with `TODO` markers. It does **not** invent
story content; the author fills every marker using the references below.

### 2. Fill story and causality (§0–§3)

Read `references/story-craft.md`. Required outputs:

- one sentence / three sentences / one paragraph (the paragraph becomes the
  detail-page artist statement draft);
- kernel + source allusion + anti-cliché list;
- character table where every row states what the character *does* in the story;
- emotional curve with exactly one climax, and the climax must be a
  **relationship**, not "the brightest frame".

Reject the draft if a viewer cannot retell it in one sentence after 30s.

### 3. Fill world, layers and technical contracts (§4)

Read `references/shader-scenes-conventions.md` and
`references/script-contract.md`. For every layer write: shape, counts, material,
color, motion, coupling to other layers, upper bounds and forbidden forms.
Keep it code-free. Decide physical vs field subject explicitly and never mix
toolkits.

### 4. Fill the frame script (§5–§7)

Use `references/script-contract.md` for the exact math:

- `F = round(fps × seconds) + 1`; a 0.5s row covers 30 frames at 60fps.
- Act boundaries must land on frame boundaries; progress = seconds / duration.
- Every row states camera, subject, light/volume, event and emotion.
- Anchors are frame-exact acceptance points; the final anchor must prove the
  ending contract — loop closure (`F0001 ≡ F(total+1)`) or single-pass terminal
  hold (final frame `F(total+1)` holds without resetting).

Do not write a row that only says "particles move". Each row must answer
"what changes because of the previous row?".

### 5. Write the downstream prompt (§8) and acceptance list (§9)

Use `assets/templates/downstream-prompt.md`. The prompt must name the same
parts, counts, materials, motions and constraints as §4–§7. The acceptance list
needs at least 10 checkable "the viewer can see / say" items, including loop
closure, climax readability, portrait framing and at least one forbidden-form
check.

### 6. Validate before implementation

Run `scripts/check_script.py <path-to-script>`. It checks section presence,
frame-grid consistency, anchor bounds, ending anchors, id/filename match,
absence of code fences, downstream prompt presence and acceptance count. Fix
every reported error before touching `src/`.

### 7. Hand off and keep the script authoritative

After implementation, update §10 and the implementation doc, then sync
`scenesRegistry` description/highlights and `sceneDetails` statement + prompt
version. Any later visual change must be written back into the mother script
first; the script is the contract, not a historical note.

## Hard rules

1. Script before code. No scene implementation starts without a validated
   `docs/creative/<scene-id>.md`.
2. One scene id across folder, registry entry, detail key and script filename.
3. The frame table is the promise; every anchor must be findable in a row.
4. Loop/single-pass ending is a construction requirement, not a post-hoc check:
   for loops, envelopes equal at p=0/1, first camera key equals last, all
   transient particles dead before the boundary; for single-pass works, the
   terminal state holds at p=1 with no wrap or reset.
5. No code, no file paths inside §1–§9 except the downstream prompt's explicit
   layer-ownership constraints; implementation details belong to §10 and
   `docs/scenes/<scene-id>/`.
6. Random mode must show the drawn concept and get approval before expansion.
7. Revision mode propagates changes to every dependent section and bumps the
   version; never leave contradictory frame rows or anchors.
8. Do not reuse an old scene's geometry or staging as "the base" without giving
   it a story role; every visible object needs a row in the character table.

## Reference map

| File | Load when |
| :--- | :--- |
| `references/script-contract.md` | Writing or validating sections, frame math, anchors, downstream prompt |
| `references/story-craft.md` | Turning a brief into story, kernel, causal chain and emotional curve |
| `references/idea-bank.md` | Random mode draws and anti-cliché combination rules |
| `references/shader-scenes-conventions.md` | Project architecture, doc numbering, palette/camera/prompt conventions |

Templates:

- `assets/templates/scene-script.md`
- `assets/templates/downstream-prompt.md`

Scripts:

- `scripts/new_script.py` — scaffold a mother script with correct frame math.
- `scripts/random_idea.py` — deterministic seeded concept draw.
- `scripts/check_script.py` — structural and frame-math validator.

## Related skills

- `threejs-procedural-art` — implementation, materials, motion, framing, QA.
- `contour-driven-subject` — image → contour → subject pipeline when the brief
  includes a reference silhouette.
