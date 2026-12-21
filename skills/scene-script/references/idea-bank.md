# Idea Bank and Random Draw Rules

The machine-readable bank is `assets/idea-bank.json`. `scripts/random_idea.py`
reads it and draws deterministically from a seed. This file defines the
combination rules the draw must respect and how to extend the bank.

## Banks

- **subjects**: name, track (`physical` | `field`), element family
  (`container`, `mirror`, `shelter`, `sound`, `flame`, `stone`, `water`, `wood`,
  `light`, `vapor`, `time`, `particle`).
- **transfers**: the relationship verb (pour / lend / wake / kindle / tide /
  bloom / gather / catch / breathe / reveal) and whether it needs a container.
- **transformations**: element-family → resulting image, with a one-line visual.
- **palettes**: name, cool/warm ratio, lighting mood.
- **actStructures**: act count and emotional shape.
- **durations**: 24 / 30 / 36 seconds.
- **titlePatterns**: four Chinese title templates.

## Combination rules (enforced by the draw)

1. **Container rule**: a transfer with `needsContainer: true` requires a subject
   whose element is `container`; otherwise re-draw the subject.
2. **Transformation rule**: the chosen transformation's `from` must equal the
   subject's element family; otherwise re-draw the transformation.
3. **Track rule**: do not pair a `field` subject with a physical-only transfer
   that demands anatomy (e.g. `bloom` on `星屑`); prefer `gather`, `breathe`,
   `reveal`, `tide` for field subjects.
4. **Water rule**: subjects with element `water` may use reflection language;
   all others must refuse water reflection in the anti-cliché list.
5. **Duplicate rule**: the generated scene id must not collide with
   `existingSceneIds`; if the natural slug collides, append a distinguishing
   suffix (e.g. `-ii`) or re-draw.
6. **Palette rule**: warm ratio must stay ≤ 0.55; no neon/rainbow palettes exist
   in the bank and none may be added.
7. **Climax rule**: the act structure must contain exactly one relationship
   climax (空与满 / 星满 / 满 / 停); pure brightness peaks are not climaxes.

## Draw procedure

1. Seed a PRNG with the user seed (default: derive from current date if absent).
2. Draw subject → transfer (respect rule 1) → transformation (rule 2) →
   palette → act structure → duration.
3. Build three candidate titles from `titlePatterns`.
4. Compose the one-sentence concept and the kernel sentence.
5. Emit JSON with: seed, sceneId, titles, oneSentence, kernel, subject, track,
   transfer, transformation, palette, acts, actShape, duration, antiCliche.
6. Present to the user for approval or re-roll. Do not expand to a full script
   before approval.

## Extending the bank

Add entries to `assets/idea-bank.json` only when the new entry has a story role
and passes the rules above. Keep `existingSceneIds` in sync with
`src/registry/scenesRegistry.ts`. Do not add subjects that are merely "prettier
versions" of existing ones without a new relationship.
