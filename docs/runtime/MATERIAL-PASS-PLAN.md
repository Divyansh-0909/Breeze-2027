# Material and environment-art pass (28 Nov 2026)

User brief: Cyberpunk 2077-level environment art (surface quality, edge detail, close-up fidelity) adapted to the
gritty Indian gully; keep the layout, signage, graffiti, mural, wet roads, warm sodium/tungsten light, all interaction.
No neon. Proof of concept on the **accommodation façade** first, with before / after shots from identical poses (close
0.7 m, medium 3 m, long 8 m: `scripts/capture-poses.mjs`), then roll the approach out.
Acceptance: convincing at 0.5–1 m from any reachable wall; nothing hidden by darkening (mean luminance of the façade
sample areas must not drop). Budgets unchanged: ≤ 2 shadow casters desktop / 1 phone, < 120 / < 80 draw calls.
References: `screenshots/material-before/refs/` (10 Cyberpunk 2077 frames, 5 gully mockups; the accommodation mockup is
`mockup-accommodation.jpg`). Before shots: `screenshots/material-before/`.

## What the stack is today
- Baked Blender RGBM lightmaps carry the light; lamp pools (light-pools.ts) add local, cone-shaped light per fragment.
- Classified materials get one world-projected procedural sheet each (gully-materials.ts): plaster 4 m tile (R albedo,
  G roughness, B height, A damp), ground 3.5 m, rust 1.5 m; bump from screen derivatives of the height channel.
- Zone dressing merges everything into a handful of shared families (steel, props atlas, decals, glow) — zero or one
  new draw per zone. Graffiti and signs are alpha decals 1.1–1.3 cm off the wall (MeshBasic + pool lighting).

Gaps seen in the before shots: plaster has no pores / chips / cracks at 0.7 m (one 4 m sheet at 1024 px = 4 mm/px but
the detail in it is low-contrast fbm); the wall meets the ground in one hard line (no plinth, no damp, no dirt, no
edge); the ground is a uniform dark field; no services on the wall (pipes, conduits, junction box, AC units); graffiti
floats on top (no plaster showing through); bump detail is invisible because the baked light has no direction.

## Proof of concept: accommodation façade
1. **Near-field plaster detail (shader, all plaster; strongest on the façade)**
   - A second, small-tile *detail* sheet (0.6 m tile, 1024 px desktop / 512 phone ≈ 0.6 mm/px): pores, sand grain,
     trowel marks, hairline crazing. Packed RGBA like the others (albedo, roughness, height, cavity/AO).
   - Three scales blended: detail (0.6 m) × base sheet (4 m) × macro lookup (≈ 17 m) — no visible tiling.
   - Gravity-driven weathering in world space instead of random cloud: rising damp band 0–0.7 m above the walking
     surface (darker, wetter roughness, a pale efflorescence tide-line at its top), splash-back dirt 0–0.25 m, rain
     streaks running down from horizontal features (slab soffit edge, window sill, sign boards) — the façade passes a
     short list of "streak sources" (x-range + y) as a uniform array, the shader adds narrow vertical runs below them.
   - Height → normal by screen derivatives (as now), plus a cavity term (dark in pores and cracks) so detail reads
     even under the flat baked light.
2. **Façade geometry kit (merged into existing families; target +1 draw for a façade material)**
   - Ceramic-tile dado 0–1.0 m either side of the door and under the window (as in the mockup): small chipped white
     tiles, grout, a few missing tiles showing plaster; its own atlas cell with relief.
   - Concrete plinth / step 12–15 cm along the wall base with a bevelled top edge; door frame and window sill / lintel
     with bevels and a drip groove; an expansion joint.
   - Services: rain downpipe with brackets slab → ground (ending in a splash stain), two conduits with saddle clips,
     a junction box with cable loops, a meter box; two stacked AC outdoor units right of the window with a drain hose.
   - Street clutter at the base: red plastic chair, cardboard, a couple of bottles / wrappers, a puddle with the
     existing wet shader. Contact-shadow blobs under every prop.
3. **Road edge (the user's specific request)** — between the walking surface and the wall: a 30–50 cm muddy silt
   strip (dark, wet, low roughness in pools, debris), an open drain channel (*nali*) with a broken concrete lip at the
   road side, the plinth on the wall side; the road's own surface is unchanged. Built as a ground decal band + a
   shallow channel mesh in the steel/props family.
4. **Graffiti blending** — the decal material samples the plaster sheets at its world position: alpha eroded by pores
   and cracks (paint missing in the cavities), albedo multiplied by the plaster's tonal variation, so the wall shows
   through. Same for the enamel boards' edges (rust bleed already exists).
5. **Lighting** — keep the warm tube; add one warm, low-intensity grazing pool close to and parallel with the wall (no
   shadow) so relief reads; stronger contact darkening (AO) at wall/ground, under the slab, behind pipes and the AC.
   No added bloom or saturation.

## Performance
- Textures generated once at load like the existing sheets (no download); phone tier gets half size and no detail
  sheet beyond 6 m (distance fade in the shader). Mipmapped, anisotropic.
- Everything new merges into existing families or one façade-props mesh: accommodation view stays ≤ 45 draws.
- Shadow casters unchanged.

## Roll-out after sign-off
Same detail sheet + weathering for every plaster wall; tile dados, plinths, services and road edges per zone from a
config list (market lane shop fronts, entrance walls, events wall, contact booth, mural wall base).

## Results: accommodation proof of concept (28 Nov 2026)

Built: near-field plaster detail sheet (0.6 m, pores / grain / crazing, faded by 7 m), gravity weathering (rain
streaks from the slab, sill and boards; rising damp with a warm salt tide-line; splash dirt), a relief term on the
baked light (`breezeRelief`, flat surfaces exactly 1), the façade kit (`facade-kit.ts`: tile skirting on one 10 cm
grid, bevelled plinth with joints, open drain with a broken lip and a doorstep slab, PVC downpipe with couplers, GI
pipe, conduits, meter box, stacked split-AC units with an insulated line, spalled brick, monobloc chair, cardboard),
enamel boards with height / roughness maps and real rivets, graffiti worn by the plaster and broken by the grout,
road-edge silt and puddles (`facades.ts`), a warm-white wall tube. The accommodation wall's material ("faded
blue-green pl", truncated in the export) was not classified as plaster before; it now is (whole L1 / B2 buildings).

Hydrogen scores (close / medium / long): round 1 5.5 / 6.0 / 6.5, round 2 6.5 / 7.2 / 6.8, round 3 8.2 / 7.9 / 8.0.
Stopped after round 3 (playbook limit) with all three just under 8.5. Metrics: 40 → 42 draws desktop (118 fps,
GTX 1650), 38 phone; no shadow casters; plain-wall luminance 0 … −2 % of before.

Remaining gaps (round 3): near-field grit in the silt strip and a little litter on the drain lip; the baked window
frame / awning and the doorway stairs (still steel-family boxes) look untextured next to the kit; mineral haze and
grime on the upper tiles; graffiti edge grain on bare plaster; the right brick patch hidden behind graffiti; the chair
could be curved; the right third of the long view falls into darkness.

Before rolling out: one shared kit atlas created once (not per façade) and plaza / lane kit meshes merged (2 draws
each); `streakCode` doing one texture fetch after picking the winning source; silt / puddle / grout either gated per
façade by a fast bounds reject or baked into one top-down mask texture; sloped ground (`G(s)`) for the market lane;
per-zone keep-clear areas (event posters and shutter, contact stickers, the mural face, the lane / plaza split).

## Continuation on 28 November 2026

The upstream worktree already contained the R4 and R5 accommodation captures. The follow-up kept the 0.7 m, 3 m and 8 m camera poses. Gemini 4 Hydrogen High received the rendered images directly. The paired comparisons used the original captures, R4 and the matching reference.

| Capture | Close | Medium | Long |
| --- | ---: | ---: | ---: |
| R5, standalone | 5.8 | 5.6 | 6.2 |
| R7, standalone | 5.7 | 6.1 | 5.9 |
| R8, standalone | 4.8 | 5.2 | 5.8 |
| R10, paired | 6.7 | 7.1 | 7.4 |
| R13, paired | 7.6 | 7.8 | 7.9 |
| R14, paired | 7.3 | 7.0 | 7.7 |
| R15, paired | 7.1 | 6.7 | 6.2 |
| R15, standalone | 6.2 | 6.7 | 6.4 |

The same R4 images received different scores in separate paired calls. Use the paired comparison within each call. The R15 paired call also cited the old brick and balcony marks despite their absence from the current images. The standalone R15 review still flagged the street join and material definition as the main gaps. Visual sign-off remains pending at the 8.5-per-view target.

The current work adds edge and fastener wear to the enamel boards, sign mounts, varied glaze and mortar, stronger grout-aware graffiti, wall-base moisture, damp asphalt, a condensate hose and casing corrosion. The active window returned to its verified curtain depth following a visibility regression. Two legacy roof-edge service-strip meshes caused the straight black lines in the road. The runtime hides those two source objects. The dark balcony mark came from the L1 color atlas and now blends into nearby limewash through a localized shader patch. The frozen Blender master and published mesh assets remain the base for the runtime work.

R15 fixed-pose images are in `screenshots/material-r15/`. Desktop open and mobile closed use the normal accommodation start. The mobile run used Chromium phone emulation on the GTX 1650. Desktop measured 42 draw calls and 118.8 FPS. The phone profile measured 38 draw calls and 120.2 FPS on the same laptop. Both reported zero shadow-casting lights and no browser errors. TypeScript and 60 focused tests passed. The baseline immersive suite had two quarry asset checksum failures.

The lettering study compares Oswald Medium, Barlow Condensed SemiBold and Archivo Narrow SemiBold. The scene preview uses Oswald for the main board and Barlow Condensed on the two supporting boards. The font study uses a browser-only override.

## Indian ticket-counter lettering and warm-light pass on 29 November 2026

The approved boards are now runtime assets. The mustard fascia uses Khand SemiBold in both scripts. The cream service panel and cream-on-navy direction panel use Arimo Bold for English and Noto Sans Devanagari SemiBold for Hindi. All three font subsets are served locally with their upstream OFL notices in `public/fonts/gully-signage/`. The canvas atlas paints readable fallback lettering and repaints the board cells when the fonts are ready.

The reference photos informed the pipe routing, worn tile and grout, drain and access cover, and the way wet asphalt picks up practical light. The practicals are warm yellow. The existing route, doorway, and accommodation interaction remain in place. The runtime added a caged service light, a small lit upstairs window, standoffs and rivets, deeper tile and metal wear, road patches, and reflections from the warm fixtures.

The earlier repeat of litter graphics on the bottom tiles was caused by applying the half-resolution atlas scale twice. The litter drawing now uses pixel coordinates with the transform reset. The approaching asphalt also had two visible baked seams. A named service strip is hidden and the affected low expansion-gasket triangles are trimmed, with browser ray probes confirming that asphalt or concrete now occupies both paths.

Fixed-pose R24 evidence is in `screenshots/material-r24/`. Desktop close, medium and long used 37, 38 and 44 draw calls. Chromium phone emulation in the closed state used 38. All four renders reported zero shadow casters, loaded the three bundled fonts and had no browser errors. TypeScript and 90 focused tests passed. The interaction check covered keyboard, graffiti click, phone portrait and landscape, focus restoration on the same canvas, and the no-WebGL fallback.

Hydrogen scored R24 at 7.9 / 7.8 / 7.7 in the matched comparison against R4 and 6.4 / 6.6 / 6.1 in standalone review. The 8.5 visual threshold remains open. The remaining gaps are the left alley wall and window reveal, contact at the chair and curb, and material separation between ceramic, mortar and paint at close range. The R24 local checkpoint includes both reviews and the runtime evidence. Drive folder verification returned HTTP 404 with the available credential.

## Market, gate and plaza rollout on 29 November 2026

The first three reference images guided the Contact counter, Organising Committee wall and Events frontage. The lane photos guided wall services, runoff, skirting, pavement and practical light. The existing walkable route starts in Market Lane and reaches the Navigation Board, Cypher Gate, Forecourt and Plaza.

- The Contact counter uses upright Arimo Bold and Noto Sans Devanagari SemiBold on a worn green enamel board. Small mosaic tiles, a condenser, drainpipes, junction boxes and a warm canopy fixture frame the existing counter.
- The Events frontage adds a tiled base, canopy, electrical boxes and warm tube lighting. The shutter parts, poster layout and interaction targets stay in their authored positions.
- The Committee mural adds plaster grain, a corrugated canopy, a warm cage light, side skirting, drip pipes and utility boxes. The mural material follows the carousel when a visitor switches teams.
- Market and gate lamps cast warm pools onto the shop fronts and walk. Grates, litter, road-edge silt, and damp patches follow the existing street grade. The gate wings use tiled skirting and drainpipe details.
- Forecourt and plaza add localized standing water and warm reflections. The Aftermovie area adds edge lighting and truss hardware. Lower, thinner mist preserves the screen sight line through the crowd.

The street parts share the accommodation atlas and batch by lane or plaza. The locked Blender master, floor and route layouts remain the geometry source. The 15 fixed cameras capture three market views, the navigation gate and forecourt, three distances each at Contact, Events and Team, and the Aftermovie screen. The pinned camera is a review tool so the raw images can display the accommodation prompt. The screen and sponsor ticker can show different frames between captures.

| Matched visual review | R3 scores out of 10 | R4 scores out of 10 |
| --- | --- | --- |
| Market approach / shops / ramp / gate | 5.5 / 6.0 / 5.5 / 6.5 | 6.0 / 6.5 / 6.0 / 7.2 |
| Contact close / medium / long | 5.5 / 6.0 / 5.8 | 5.8 / 5.5 / 5.6 |
| Events close / medium / long | 5.8 / 6.0 / 5.6 | 5.8 / 5.2 / 5.0 |
| Team close / medium / long | 6.0 / 5.5 / 5.0 | 6.5 / 6.0 / 5.5 |
| Forecourt / Aftermovie | 4.5 / 3.5 | 5.0 / 6.0 |

Gemini 4 Hydrogen reviewed the baseline and each current view side by side. R4 changes truss mounting details and the density and height of the stage mist. Treat score variation on the other views as reviewer variance. Feedback still points to weathering and material separation around the counter and mural, foreground market props, and the upper courtyard walls. The 8.5 visual target remains open.

The final captures are in `screenshots/material-rollout-r4/` with the matching baseline in `screenshots/material-rollout-before/`. All 15 desktop captures report two extra draw calls per view, no shadow casters and no browser errors. The market approach peaks at 199 draws, up from 197. The three accommodation regression views report 39, 40 and 46 draws with no browser errors. TypeScript and 90 focused runtime tests passed.

Chromium verified the walk from Market Lane through the gate into the plaza, map travel, opening and closing the Contact enquiry, and playing the Aftermovie in theater mode before returning to the same canvas. The Contact check exercised the enquiry UI through its private preview. Phone emulation verified opening the Committee mural, touching through to Content, and closing back to the same canvas at 39 draws. The Events check opened the wall and a fixture event's detail from a disposable local catalog.

## Three façade references and shared street materials on 29 November 2026

The new references guide the Events frontage, Committee mural and Contact booth in that order. They inform composition and local details. The shared asphalt color, aggregate, cracks, puddle surface response and curb weathering apply across the walkable Gully Verse. The base is projected in world coordinates and uses the surveyed street grade. Wetness varies with drainage, the actual pools and local fixtures. Ceramic, plaster and metal reuse the existing generated material atlases.

- Events has hand-sprayed shutter lettering, a flanged roller cover, pitched corrugated hoods, sagging cabling, condensers, tiled skirting, worn steps and a salvaged sheet. The poster geometry now lifts at corners, with aging baked into the past-event paper. Each subdivided quad carries its original poster target.
- The Team mural has a warm cage lamp, a continuous tile base, corrugated cover, wall services and stained masonry. The carousel uses the original artwork and each slide's authored width. The mounted mural gains room above the tile base, with matching interaction framing. A localized treatment reduces the dark baked marks on the balcony above it.
- Contact retains every existing counter part, prop, graphic, crew placement and fixture housing. The pass adds wear and roughness to the enamel title, tone and grain to the existing counter trim, variation across the grille bars and depth behind them, stronger wicking in the existing tile apron, and warmer falloff from the existing pendant and desk lamp. The stock layout was checked against the previous checkpoint's source.

The intermediate Hydrogen rounds found that broad cracks looked like a planned paving pattern, cables crossed mural names, and baked puddle meshes still read as opaque tan shapes. Later rounds narrowed and broke up the cracks, lifted the wires above the lettering, and gave the original pool meshes a common dark, low-roughness water material with reflected light.

| Gemini 4 Hydrogen R6 matched review | Close | Medium | Long |
| --- | ---: | ---: | ---: |
| Events | 6.2 | 7.2 | 8.0 |
| Organising Committee | 7.6 | 7.4 | 7.0 |
| Contact | 6.6 | 7.2 | 7.6 |

The 8.5 target remains open. The final reviews point to close-up depth in paper, tiles and metalwork, more grounded Events street props, and stronger separation between the mural's warm pool and the surrounding lighting. The Contact critique was limited to the existing elements and their material and lighting response.

The baseline is in `screenshots/material-rollout-r4/`, and the final captures are in `screenshots/material-reference-r6/`. All 15 route poses render at the same draw counts as the baseline with zero shadow casters and no shader or browser errors. TypeScript and all 90 focused tests passed. The desktop walkthrough covered Market Lane to the plaza, Map travel, Contact enquiry and Aftermovie playback on the same canvas. The final phone-emulated fixture run opened an Events poster detail, closed it, travelled to Team through the map, and switched to the Content mural with no browser errors. A separate touch walkthrough travelled from Team to Events and back.

## Follow-up on shutter detail and façade lighting

The continuation made the Events meter boxes and conduits heavier and gave the shutter a slight lift on one side, spray overspray, paper grain, and a rusted curbside barrel. The first bent shutter pass smoothed the corrugations and hurt the mid and wide view. The final model blends the folds' face normals with rounded shading so the relief reads on the steel and lettering.

The Team conduit mounts now sit on the surveyed wall plane. The cage lamp has a broader amber pool and the nearby rectangle is dimmer. The repaired balcony fascia uses the same aged render family. The common puddle material picks up more reflected warmth. Contact receives the same ceramic glaze and damp staining treatment on its existing tile apron.

## R10 lighting and surface pass

Events gains visible bands and fasteners for the conduits, stronger paper and plaster relief, a brighter warm-white tube, and amber spill across the curb from the shutter. The mural has a lower cage lamp and a shaped wash. Damp staining follows the seam between mural and skirting. Contact keeps all the original geometry, artwork, crew and fixture positions. Its pendant and desk lamp use shorter falloff, its enamel and trim show more wear, and the lower and outer parts of the booth fall into shadow. The curb and sidewalk pick up localized light from the booth and shutter through the shared ground shader.

| Gemini 4 Hydrogen matched R10 review | Close | Medium | Long |
| --- | ---: | ---: | ---: |
| Events | 6.8 | 7.4 | 7.8 |
| Organising Committee | 7.2 | 7.4 | 7.6 |
| Contact | 6.8 | 7.8 | 7.5 |

The 8.5 target remains open. R9's Team mid-shot scored 8.0. R10's main gaps are close-range plaster, tile and paper relief, the darker lines in the Contact approach, and wet-edge transitions and reflections around Events and Team.

The 15 renders in `screenshots/material-reference-r10/` match the draw counts of the R4 baseline at each pose, with zero shadow casters and no browser or shader errors. TypeScript passed. Chromium verified walking from Market Lane to the plaza, opening and closing Contact, playing and leaving the Aftermovie, and switching the Team mural on a phone viewport. The full immersive suite passed 137 of 139 checks in the Windows checkout. The two Quarry manifest checks expect exact LF bytes. The checkout uses CRLF, and its LF-normalized layout SHA-256 exactly matches the committed layout and both manifests. All eight tests across the two Quarry files passed against the committed LF layout in isolation.

## R11 Contact approach cleanup

Fixed-camera ray probes identified all three dark strips in front of Contact as raised coping geometry. The trim applies to the three surveyed components above the asphalt. It keeps the actual curb and raised architectural coping. The matched wide shot confirms the pavement reads continuously in front of the existing counter. The runtime uses the same road material from Market Lane through the gate, forecourt and plaza.

The final set is in `screenshots/material-reference-r11/`. All 15 fixed poses kept the baseline draw counts and rendered without browser or shader errors. TypeScript and 91 focused immersive tests passed.

The final phone-emulated run used a disposable Events catalog. It opened and closed a seeded event detail, travelled to Team through the map, and opened the Content mural with no browser errors. Two cold isolated runs timed out loading the Next development app layout chunk. Preheating the route and its seven script chunks before launching Chromium resolved the test setup.

| Gemini 4 Hydrogen matched R11 review | Close | Medium | Long |
| --- | ---: | ---: | ---: |
| Events | 7.2 | 7.4 | 7.8 |
| Organising Committee | 7.6 | 7.3 | 6.9 |
| Contact | 6.5 | 6.8 | 7.2 |

R11 changes only the low coping geometry in the Contact approach. Scores for lighting and surface relief varied between reviews of substantially identical façade views. The 8.5 visual target remains open. Close-up surface relief and the transition from puddles to damp asphalt remain the common gaps.

## December 2 visual review continuation

R12 makes the Events canopy continuous, replaces the occluded baked tube with a visible fixture, and gives the poster layers more edge lift and moisture variation. The Committee cage lens is brighter and the painted wall picks up more relief. Contact’s booth lighting and trim finish sharpen in place. The street shader separates the puddle core from its damp rim and varies roughness through the transition.

| Gemini 4 Hydrogen R12 | Close | Mid | Wide |
| --- | ---: | ---: | ---: |
| Events | 6.8 | 7.2 | 7.4 |
| Organising Committee | 7.6 | 7.5 | 7.2 |
| Contact | 7.3 | 7.9 | 7.7 |

The matched views in `screenshots/material-reference-r12/` showed a clear Events tube, with too cool a lens and weaker contrast around it. A second ray survey confirmed that the bright rectangle above the mural is the baked `Wall practical diffuser.005`, the two large wet patches in its wide shot are `edge pool E07` and `Recessed pothole water P12`, and the black Contact curb continues left of the existing treatment. R13 warms the new tube and darkens the shutter, reduces the competing diffuser’s contribution, uses the common water response on both pool types, and extends the curb treatment across the measured face. The Contact assembly stays in place and gains enamel chips, less regular tile wicking, and a quieter rear rail.

| Gemini 4 Hydrogen R13 | Close | Mid | Wide |
| --- | ---: | ---: | ---: |
| Events | 7.1 | 7.0 | 7.4 |
| Organising Committee | 7.6 | 7.5 | 7.2 |
| Contact | 7.3 | 7.0 | 6.4 |

R13 introduced chalky reflection patches on the shared asphalt. R14 removes those broad projected wall reflections from the walking surface and uses a lower intensity on standing-water meshes. The asphalt still catches localized fixtures and varies roughness from the wet core to the damp rim. The final pass also softens the Events aerosol edge, adds small scraps around its curb, deepens the ambient shadow above the Committee artwork, and directs the Contact desk light from the opening of the existing shade.

| Gemini 4 Hydrogen R14 | Close | Mid | Wide |
| --- | ---: | ---: | ---: |
| Events | 7.2 | 7.4 | 7.6 |
| Organising Committee | 7.2 | 7.6 | 7.4 |
| Contact | 6.7 | 7.2 | 7.4 |

R15 adds a world-space aggregate layer to the shared asphalt. The lower road reads darker and coarser, with detail tapering away under standing water and across raised pavement. The Committee lamp’s beam lands higher on the mural. Contact gains a finer abrasion and roughness treatment on its existing counter apron.

| Gemini 4 Hydrogen R15 | Close | Mid | Wide |
| --- | ---: | ---: | ---: |
| Events | 6.8 | 7.2 | 7.4 |
| Organising Committee | 7.6 | 7.9 | 7.2 |
| Contact | 7.4 | 8.0 | 7.6 |

All 15 R15 captures in `screenshots/material-reference-r15/` rendered without browser or shader errors. Five views saved one draw call each and the other views kept the baseline draw count. TypeScript and 91 focused tests passed. The preceding R14 interaction check covered desktop navigation, Contact, Aftermovie playback, and the phone-emulated Team carousel.

Hydrogen’s highest R15 score was 8.0 for the mid Contact view. The 8.5 visual target remains open. Close-up material depth, reflected light on wet asphalt, and stronger local light falloff account for the remaining gaps.

