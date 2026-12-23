# Story Craft for Scene Scripts

## The retell test

Before writing any effect, answer: after 30 seconds, what one sentence can the
viewer say? If the answer is "a glowing thing with particles", the script fails.
A passing answer names a **change and its reason**: "the bottle poured its sea
out into a galaxy, then the night poured it back."

## From brief to relationship

A brief usually names objects or moods. Convert it:

| Brief says | Rewrite as |
| :--- | :--- |
| "a glowing tree" | what the tree gives, receives, remembers or loses |
| "rain and flowers" | a borrowing and a returning |
| "particles from a bottle" | a container too small for what it holds |
| "underwater lotus" | light reaching mud, and mud answering |

Steps:

1. Name the two (or three) parties in the relationship.
2. Name the transfer: what moves from whom to whom, and what it costs.
3. Name the irreversible moment (the climax). It must be a relationship state
   ("empty vessel, full sky"), not a brightness peak.
4. Name the return or residue that closes the loop.

## Kernel and allusion

The kernel is the sentence the viewer carries away. Prefer a reversal of a
familiar saying: "器小而盈，盈则溢" reversed into "overflow is not waste, it is
the part that finally sees its own shape." Cite a real allusion (Zhuangzi, a
poem line, a folk saying) or explicitly mark it as an original image. Do not
invent fake classical quotes.

## Anti-cliché list

Every script must state what it refuses. Common refusals in this gallery:

- no "glowing prop in the dark" without causality;
- no equidistant symmetric wireframe arcs;
- no particles appearing/disappearing without cause;
- no water reflection unless the piece is explicitly about water (that is
  `plum-rain` / `mud-and-skylight` language);
- no rainbow/neon/starburst; no pure-black dead zones;
- no background stars as bright as the hero;
- no reusing another scene's staging (pedestal, pool, dome) without a story role.

## Character table

Every visible object needs a row: character | what it is | visual language |
what it does in the story. If an object has no story role, remove it or give it
one. This is how a reused pedestal gets caught: it had no row.

## Emotional curve

Exactly one climax. Recommended shape:

静 → 蓄 → 发 → 展 → **高潮（关系）** → 收 → 盈/回响 → 归

The echo after the climax should be brighter than the opening but shorter. For
looping works the final act must return to the opening state exactly; for
single-pass narratives the final act is a defined terminal hold with no wrap.
Write the curve as a single line with the climax bolded.

## Causal chain

Number each cause → effect → visible evidence. Every §6 row must be traceable
to a chain link. If a row cannot cite a cause, delete the row or add the cause.
Common failure: "particles rise" with no prior pressure build; fix by adding the
build act and making the rise a consequence.

## Layer specs (§4)

For each layer write six things: shape/counts, material, color, motion,
coupling, bounds/forbidden. Decide physical vs field subject first:

- physical: anatomy, PBR/subsurface, real lighting, believable object;
- field: mask/envelope/density, additive emission, timeline energy.

Never apply bark grain to a field tree or particle topology to a glass bottle.

## Frame rows (§6)

Each 0.5s row answers five questions: camera, subject, light/volume, event,
emotion. The event column must state what changes **because of the previous
row**. A row that only says "particles move" is invalid. The emotion column is
a short phrase ("它在呼吸", "憋着", "瓶真的空了"), not an adjective dump.

## Revision discipline

When feedback arrives, classify it before editing:

- story-level: the retell sentence fails → rewrite §1 and propagate;
- layer-level: a material/form reads wrong → rewrite that §4 subsection and the
  affected rows/anchors;
- frame-level: a specific second is wrong → edit the row and any anchor;
- metadata: title/description/prompt mismatch → sync §8/§10 and registry.

After any edit, re-check: causal chain ↔ act table ↔ frame rows ↔ anchors ↔
downstream prompt ↔ acceptance list. Bump version and record the reason.
