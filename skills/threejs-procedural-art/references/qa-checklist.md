# QA checklist

Use this as a release gate, not a suggestion list. Every checked item should
point to a screenshot, measurement, command output or code path.

## 1. Brief and intent

- [ ] The effect's intent and focal hierarchy are written down.
- [ ] The chosen composition supports the intent (whole subject vs macro crop).
- [ ] The hero part and supporting parts are explicitly identified.
- [ ] The brief's claims match what is visible.

## 2. Anatomy

- [ ] The subject can be described as a part hierarchy.
- [ ] Connections are visible: petioles, receptacles, stems, axils, joints.
- [ ] Repeated parts share geometry/material or are instanced.
- [ ] No invisible placeholder geometry remains without a composition reason.
- [ ] Outer silhouette is defined by intentional parts, not accidental gaps.
- [ ] The prompt's anatomy section matches the scene graph.

## 3. Materials and lighting

- [ ] Petals, leaves, stem, sepals and reproductive parts have distinct material
      responses.
- [ ] Subsurface/translucency is directional, not uniform emissive fill.
- [ ] Leaves have vein normal/roughness variation and a readable silhouette.
- [ ] Stem/petioles have taper, roughness variation and nodal detail.
- [ ] Dew follows the surface normal and petal motion.
- [ ] Bloom only catches core, anthers and thin edges.
- [ ] Contact shadows exist at receptacle, leaf axils and stem base.
- [ ] No texture aliasing at mobile resolution.

## 3b. World environment vs local light billboards

- [ ] Sky gradients, moon haze, atmospheric shafts and horizon mist are shaded on
      the 360° sky dome in view-direction space (`gradientDome.setAtmosphere` or
      equivalent), with sphere centre following the camera — no fixed-position
      `PlaneGeometry` or `softGlow` cards staging the sky.
- [ ] Rotating to azimuths 0° / 90° / 180° / 270° and zooming from near to far
      (e.g. 2 m → 24 m) shows no rectangular bright blocks, vertical hard cuts,
      floating elliptical sheets or dome-shell seams.
- [ ] `softGlow` billboards sit only on subject-attached light sources (wick,
      flame core, seed), sized/faded so none reads as a big grey disc; disabled
      look media have energy exactly 0 on the dome too (noise branches skipped).
- [ ] Looping scenes feed periodic clock (`sin(2πp)`) into sky/mist drift time,
      not raw `elapsed`, so dome noise matches at `p=0` and `p=1`.

## 4. Physical motion

- [ ] Wind uses a shared direction and low-frequency field, not random jitter.
- [ ] Stem has multiple spring segments with tip lag.
- [ ] Petioles/leaves have independent phase and plausible flutter.
- [ ] Petal opening has per-whorl delay and settles without freezing abruptly.
- [ ] Collision is approximated honestly; no false collision claims.
- [ ] Dew remains attached during opening and wind motion.
- [ ] `prefers-reduced-motion` reduces amplitude and keeps a stable rest pose.
- [ ] Paused state is readable.

## 5. Responsive framing

- [ ] `getSubjectFrame()` returns the current subject extents.
- [ ] `contain` presets fit the subject at 390×844, 768×1024, 1024×768 and
      1440×900.
- [ ] `none` presets preserve their intentional crop.
- [ ] HUD safe areas are respected (top bar + bottom dock).
- [ ] User orbit/zoom is not stolen by resize.
- [ ] Selecting a preset restores auto-framing.
- [ ] No horizontal page overflow.

## 5b. Camera choreography (when the scene declares `getCameraMove()`)

- [ ] Keys are offsets relative to the preset; the move works on every preset
      (hero, macro, mandala, calyx, plant) without clipping or entering the subject.
- [ ] Start key equals end key; sampling at 0.9999 and 0.0 agrees; no NaN.
- [ ] Scrubbing the timeline scrubs the camera; pausing freezes the pose.
- [ ] Screenshots at ~6 progress stops read as one continuous shot with a clear
      arc (establish → approach → close → crane → release), not random angles.
- [ ] Roll stays subtle (≤ ~1.5°) and FOV zoom stays within ±10%.
- [ ] `loop: false` single-pass moves clamp progress at `[0, 1]`, hold the final
      key without wrapping, and keep the declared min/max preset distance.
- [ ] Scroll-narrative scenes (`interaction: 'scroll'`): wheel/touch forward and
      back, stop-and-hold, keyboard steps, Home/End, and Space autoplay all
      drive the same timeline; camera orbit controls are disabled.
- [ ] Drag/wheel takes over immediately and does not snap back; UI auto-drift
      toggle switches to `关` on the **same** interaction (verified by reading
      button text / `aria-pressed`, plus state `{ autoDrift: false, manualCamera: true }`),
      while timeline playback continues without yanking the camera back.
- [ ] Re-enabling the auto-move toggle or clicking reset-defaults glides smoothly
      back to the director trajectory (`manualCamera: false`); hotkeys `1`–`4`
      and drawer preset buttons switch presets cleanly without needing an
      on-screen persistent floating preset bar.

## 6. Performance

- [ ] Draw calls are within the agreed budget.
- [ ] Repeated geometry is instanced or merged.
- [ ] Textures are shared and correctly color-managed.
- [ ] No per-frame allocations in the animation loop.
- [ ] DPR is capped and software WebGL has a fallback.
- [ ] Geometry is not rebuilt on every slider tick.
- [ ] Particle/dew counts are adjustable or bounded.
- [ ] Frame rate is acceptable on the target hardware.

## 7. Prompt and detail

- [ ] `detail.statement` explains intent, anatomy and visual hierarchy.
- [ ] `prompt.summary` names the subject and core idea.
- [ ] Prompt includes intent, composition, anatomy, materials/lighting,
      physical motion, framing/performance.
- [ ] Constraints are testable and match the code.
- [ ] Prompt version is bumped when anatomy, counts, materials or motion change.
- [ ] Copy action produces valid Markdown.
- [ ] Detail page renders the prompt without truncation.

## 8. Repository integration

- [ ] `id` is consistent across folder, effect module, registry and detail key.
- [ ] Registry has palettes, params, default palette/preset, cover and loader.
- [ ] `detail` exists and type-checks.
- [ ] Lazy import is registered.
- [ ] Cover image exists and is included in ZIP export.
- [ ] README/docs updated if the contract changed.
- [ ] `npm run typecheck` passes.
- [ ] `npm run build` passes.

## Evidence

Capture or record:

- portrait screenshot (390×844);
- landscape screenshot (1440×900);
- close-up of the hero part;
- wider view of the whole subject;
- final prompt Markdown;
- build/typecheck output;
- any performance measurements.

A checked box without evidence is not verified.
