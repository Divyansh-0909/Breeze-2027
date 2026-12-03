import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { strut, type DressingSink } from "./courtyard-dressing";
import type { Region } from "./dressing-textures";
import { streetFrontages, streetGrade } from "./street-frontages";
import { contactPlaneCode } from "./facades";

/**
 * FaÃ§ade kit (docs/runtime/MATERIAL-PASS-PLAN.md, proof of concept on the accommodation faÃ§ade, 28 Nov): the built
 * detail a gully wall has at its base and on its face â€” a glazed-tile skirting, a bevelled concrete plinth with
 * expansion joints, an open drain (nali) with a broken concrete lip and a slab bridging it at the door, services (PVC
 * downpipe, GI pipe, conduits, a junction box, stacked split-AC outdoor units on brackets), a plastic chair and cardboard.
 *
 * One generated PBR atlas (albedo, normal from height, packed AO/roughness/metalness) serves the opaque kit and the
 * litter cutouts. The two meshes use the existing prop lighting, and the steel brackets join the shared batch.
 */

// ---------------------------------------------------------------- the atlas (block units: 1024 Ã— 1024)
const CELLS = {
  tiles: [0, 0, 512, 512], // 1.0 m Ã— 1.0 m of 10 cm glazed tiles
  concreteFront: [512, 0, 512, 64], // 8 : 1
  concreteTop: [512, 64, 512, 128], // 4 : 1
  sludge: [512, 192, 512, 96],
  cardboard: [512, 288, 256, 128],
  plastic: [768, 288, 128, 128],
  pvc: [896, 288, 128, 128],
  acFront: [512, 416, 288, 192],
  acSide: [800, 416, 224, 192],
  boxMetal: [512, 608, 192, 192],
  meterFace: [704, 608, 160, 192],
  grimeMetal: [864, 608, 160, 192],
  plasticBack: [512, 800, 192, 128], // the chair back, with moulded slots
  insulation: [704, 800, 160, 128], // black foam-insulated refrigerant line
  render: [864, 800, 160, 128], // stairwell lime render
  litter: [512, 928, 512, 96], // six pieces of street litter (alpha cut-out)
} as const;
type Cell = keyof typeof CELLS;

function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

type Kit = { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; orm: THREE.CanvasTexture; region: (c: Cell, sub?: [number, number, number, number]) => Region };

/** Paints the kit atlas at `size` px (1024 desktop, 512 phones). */
function paintKit(size: number): Kit {
  const k = size / 1024;
  const make = () => { const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d")!; g.scale(k, k); return { c, g }; };
  const A = make(), Hh = make(), R = make(); // albedo, height (grey), roughness (grey)
  const rand = random(0x5ac3);
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
  const fill = (g: CanvasRenderingContext2D, style: string, x: number, y: number, w: number, h: number) => { g.fillStyle = style; g.fillRect(x, y, w, h); };
  const grey = (v: number) => { const b = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${b},${b},${b})`; };
  /** Paints all three layers in one call. */
  const paint = (x: number, y: number, w: number, h: number, albedo: string, height: number, rough: number) => {
    fill(A.g, albedo, x, y, w, h); fill(Hh.g, grey(height), x, y, w, h); fill(R.g, grey(rough), x, y, w, h);
  };
  const speckle = (x: number, y: number, w: number, h: number, n: number, dark: string, light: string, hDelta: number, rDelta: number) => {
    for (let i = 0; i < n; i++) {
      const px = x + rand() * w, py = y + rand() * h, r = 0.4 + rand() * 1.6;
      const up = rand() < 0.45;
      A.g.fillStyle = up ? light : dark; A.g.beginPath(); A.g.arc(px, py, r, 0, Math.PI * 2); A.g.fill();
      Hh.g.fillStyle = `rgba(${up ? 255 : 0},${up ? 255 : 0},${up ? 255 : 0},${hDelta})`; Hh.g.beginPath(); Hh.g.arc(px, py, r, 0, Math.PI * 2); Hh.g.fill();
      R.g.fillStyle = `rgba(255,255,255,${rDelta})`; R.g.beginPath(); R.g.arc(px, py, r, 0, Math.PI * 2); R.g.fill();
    }
  };
  const streaks = (x: number, y: number, w: number, h: number, n: number, colour: string, from = 0) => {
    for (let i = 0; i < n; i++) {
      const sx = x + rand() * w, len = h * (0.2 + rand() * 0.8), sw = 1 + rand() * 4;
      const grad = A.g.createLinearGradient(0, y + from, 0, y + from + len);
      grad.addColorStop(0, colour); grad.addColorStop(1, "rgba(0,0,0,0)");
      A.g.fillStyle = grad; A.g.fillRect(sx, y + from, sw, len);
    }
  };
  const clip = (x: number, y: number, w: number, h: number, fn: () => void) => {
    for (const l of [A, Hh, R]) { l.g.save(); l.g.beginPath(); l.g.rect(x, y, w, h); l.g.clip(); }
    fn();
    for (const l of [A, Hh, R]) l.g.restore();
  };
  /** A bevelled edge in the height map: the rim of a rect falls off over `b` px. */
  const bevel = (x: number, y: number, w: number, h: number, b: number, top: number, low: number) => {
    for (let i = 0; i < b; i++) {
      const v = low + (top - low) * Math.sin(((i + 1) / b) * Math.PI / 2);
      Hh.g.strokeStyle = grey(v); Hh.g.lineWidth = 1; Hh.g.strokeRect(x + i + 0.5, y + i + 0.5, w - 2 * i - 1, h - 2 * i - 1);
    }
  };

  // 1. Glazed tiles: off-white and a few pale celadon ones, dark grout, chipped corners, cracked and missing tiles,
  //    grime rising from the bottom and running down from the top.
  {
    const [x0, y0, w0, h0] = CELLS.tiles, n = 10, t = w0 / n;
    paint(x0, y0, w0, h0, "#575045", 0.38, 0.92);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = x0 + c * t, y = y0 + r * t, missing = rand() < 0.035;
      if (missing) { // the mortar bed shows, with trowel combing
        paint(x + 1.5, y + 1.5, t - 3, t - 3, "#6a655a", 0.2, 0.95);
        for (let l = 0; l < 5; l++) { // scalloped adhesive ridges left by the notched trowel
          const yy = y + 6 + l * (t / 5.5) + gauss() * 1.5;
          for (const [lay, st, lw] of [[A, "rgba(40,36,30,0.55)", 1.6], [Hh, grey(0.12), 2]] as const) {
            lay.g.strokeStyle = st; lay.g.lineWidth = lw; lay.g.beginPath();
            for (let q = 0; q <= 6; q++) lay.g.lineTo(x + 4 + (q / 6) * (t - 8), yy + Math.sin(q * 1.3 + l) * 2.2);
            lay.g.stroke();
          }
        }
        for (const [ox, oy, sign] of [[2.5, 3.3, 1], [t - 2.9, t - 3, -1]]) {
          const remnant = [[ox, oy], [ox + 11.6 * sign, oy], [ox + 8.2 * sign, oy + 2.8 * sign],
            [ox + 4.3 * sign, oy + 1.4 * sign], [ox + 3.1 * sign, oy + 7.9 * sign], [ox, oy + 9.2 * sign]];
          for (const [layer, shade] of [[A, "#a0947d"], [Hh, grey(0.57)], [R, grey(0.5)]] as const) {
            layer.g.fillStyle = shade; layer.g.beginPath();
            remnant.forEach(([px, py]) => layer.g.lineTo(x + px, y + py)); layer.g.fill();
          }
        }
        continue;
      }
      const celadon = rand() < 0.06, v = 0.76 + gauss() * 0.05;
      // Yellowed off-white glaze (warm), the odd old celadon replacement tile.
      const col = celadon ? `rgb(${Math.round(176 * v)},${Math.round(196 * v)},${Math.round(180 * v)})` : `rgb(${Math.round(226 * v)},${Math.round(212 * v)},${Math.round(186 * v)})`;
      const glaze = 0.13 + rand() * 0.32;
      paint(x + 1.5, y + 1.5, t - 3, t - 3, col, 0.65, glaze);
      bevel(x + 1.5, y + 1.5, t - 3, t - 3, 3, 0.65, 0.54);
      // grime hugging the grout, and a faint mineral haze / damp mottle on the glaze (rougher)
      A.g.strokeStyle = "rgba(78,64,44,0.19)"; A.g.lineWidth = 2; A.g.strokeRect(x + 3, y + 3, t - 6, t - 6);
      R.g.strokeStyle = "rgba(255,255,255,0.35)"; R.g.lineWidth = 3; R.g.strokeRect(x + 3, y + 3, t - 6, t - 6);
      for (let m = 0; m < 3; m++) {
        const mx = x + 6 + rand() * (t - 12), my = y + 6 + rand() * (t - 12), mr = 4 + rand() * 12, hz = A.g.createRadialGradient(mx, my, 0, mx, my, mr);
        hz.addColorStop(0, rand() < 0.5 ? "rgba(120,104,80,0.16)" : "rgba(236,228,206,0.12)"); hz.addColorStop(1, "rgba(0,0,0,0)");
        A.g.fillStyle = hz; A.g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
        const hr = R.g.createRadialGradient(mx, my, 0, mx, my, mr); hr.addColorStop(0, "rgba(255,255,255,0.18)"); hr.addColorStop(1, "rgba(255,255,255,0)");
        R.g.fillStyle = hr; R.g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
      }
      // glaze crazing
      if (rand() < 0.35) { A.g.strokeStyle = "rgba(90,84,70,0.35)"; A.g.lineWidth = 0.6; A.g.beginPath(); A.g.moveTo(x + rand() * t, y + 2); for (let j = 0; j < 4; j++) A.g.lineTo(x + rand() * t, y + (j + 1) * t / 4); A.g.stroke(); }
      // a chipped corner or edge: the biscuit and render show
      if (rand() < 0.3) {
        // along an edge or at a corner: a jagged flake (conchoidal, many short facets)
        const edge = rand() < 0.5, cx = x + (edge ? rand() * t : (rand() < 0.5 ? 2 : t - 2)), cy = y + (rand() < 0.5 ? 2 : t - 2), cr = 3 + rand() * 8;
        const pts: [number, number][] = [];
        for (let a = 0; a < 14; a++) { const ang = (a / 14) * Math.PI * 2, rr = cr * (0.45 + rand() * 0.7) * (a % 3 === 0 ? 0.7 : 1); pts.push([cx + Math.cos(ang) * rr * (edge ? 1.6 : 1), cy + Math.sin(ang) * rr]); }
        for (const [l, s] of [[A, "#8d867a"], [Hh, grey(0.42)], [R, grey(0.95)]] as const) {
          l.g.fillStyle = s; l.g.beginPath(); pts.forEach(([px, py]) => l.g.lineTo(px, py)); l.g.fill();
        }
        A.g.strokeStyle = "rgba(240,232,214,0.5)"; A.g.lineWidth = 0.7; A.g.beginPath(); pts.forEach(([px, py]) => A.g.lineTo(px, py)); A.g.closePath(); A.g.stroke();
      }
      if (rand() < 0.08) { // a crack through the tile
        for (const [l, s, wdt] of [[A, "rgba(40,34,26,0.85)", 1.1], [Hh, grey(0.35), 1.6]] as const) {
          l.g.strokeStyle = s; l.g.lineWidth = wdt; l.g.beginPath();
          let cx2 = x + rand() * t, cy2 = y + 2; l.g.moveTo(cx2, cy2);
          while (cy2 < y + t - 3) { cy2 += 2 + rand() * 4; cx2 += gauss() * 3; l.g.lineTo(Math.min(x + t - 2, Math.max(x + 2, cx2)), cy2); }
          l.g.stroke();
        }
      }
    }
    // grime: rising dirt at the bottom (dull, rough), runs from the top, splash marks
    const rise = A.g.createLinearGradient(0, y0 + h0 * 0.62, 0, y0 + h0);
    rise.addColorStop(0, "rgba(64,52,34,0)");
    rise.addColorStop(0.64, "rgba(97,76,51,0.12)");
    rise.addColorStop(1, "rgba(51,43,30,0.71)");
    A.g.fillStyle = rise; A.g.fillRect(x0, y0, w0, h0);
    const riseR = R.g.createLinearGradient(0, y0 + h0 * 0.55, 0, y0 + h0);
    riseR.addColorStop(0, "rgba(255,255,255,0)"); riseR.addColorStop(1, "rgba(255,255,255,0.6)");
    R.g.fillStyle = riseR; R.g.fillRect(x0, y0, w0, h0);
    streaks(x0, y0, w0, h0, 22, "rgba(70,58,40,0.22)");
    speckle(x0, y0 + h0 * 0.73, w0, h0 * 0.27, 900, "rgba(55,45,32,0.33)", "rgba(150,140,120,0.22)", 0.06, 0.32);
    // Water wicks from the gutter along the joints and spreads into the lowest tiles.
    const wickRandom = random(0x94e1);
    for (let col = 0; col <= n; col++) {
      const sx = x0 + col * t, sy = y0 + h0 - (44 + wickRandom() * 64), reach = 11 + wickRandom() * 19;
      const seep = A.g.createRadialGradient(sx, y0 + h0 - 4, 0, sx, y0 + h0 - 4, reach);
      seep.addColorStop(0, "rgba(40,42,25,0.55)"); seep.addColorStop(1, "rgba(40,42,25,0)");
      const left = Math.max(x0, sx - reach), right = Math.min(x0 + w0, sx + reach);
      A.g.fillStyle = seep; A.g.fillRect(left, y0 + h0 - reach, right - left, reach);
      const wick = A.g.createLinearGradient(0, sy, 0, y0 + h0);
      wick.addColorStop(0, "rgba(50,51,36,0)"); wick.addColorStop(1, "rgba(50,51,36,0.38)");
      A.g.fillStyle = wick; A.g.fillRect(Math.max(sx - 4, x0), sy, col === 0 || col === n ? 4 : 8, y0 + h0 - sy);
    }
    // Broken mineral trails catch on the grout at the sill. Keep the ceramic face visible between them.
    const saltRandom = random(0x6ae1);
    clip(x0, y0, w0, h0, () => {
      for (const [column, reach, opacity] of [[0.6, 3.3, 0.23], [3.4, 5.2, 0.31], [7.8, 4.6, 0.19]]) {
        for (let i = 0; i < 95; i++) {
          const progress = saltRandom(), py = y0 + t * (1 + progress * reach);
          const sx = x0 + t * (column + 0.11 * Math.sin(progress * 12)) + (saltRandom() - 0.5) * t * (0.2 + 0.4 * progress);
          const onGrout = Math.abs(Math.round(py / t) - py / t) < 0.12;
          const fade = (1 - progress) * (onGrout ? 1.5 : 0.75);
          fill(A.g, `rgba(80,70,49,${opacity * fade})`, sx, py, 0.9 + saltRandom() * 3, 1 + saltRandom() * 8);
          fill(R.g, `rgba(213,213,213,${0.19 * fade})`, sx, py, 2.2, 6);
          if (onGrout) fill(A.g, `rgba(208,194,166,${0.24 * fade})`, sx + 2, py, 1.6, 0.9);
        }
      }
    });
  }
  // 3. Concrete (plinth fronts, lips, slabs): aggregate, pits, edge chips, stains; tops a little worn and damp.
  for (const cell of ["concreteFront", "concreteTop"] as const) {
    const [x0, y0, w0, h0] = CELLS[cell];
    clip(x0, y0, w0, h0, () => {
      paint(x0, y0, w0, h0, cell === "concreteTop" ? "#76716a" : "#6a655d", 0.55, 0.9);
      for (let i = 0; i < 26; i++) { // soft stains
        const sx = x0 + rand() * w0, sy = y0 + rand() * h0, r = 8 + rand() * 30, g = A.g.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, rand() < 0.6 ? "rgba(40,34,26,0.25)" : "rgba(150,144,132,0.18)"); g.addColorStop(1, "rgba(0,0,0,0)");
        A.g.fillStyle = g; A.g.fillRect(sx - r, sy - r, r * 2, r * 2);
      }
      speckle(x0, y0, w0, h0, cell === "concreteTop" ? 2600 : 1400, "rgba(42,38,32,0.39)", "rgba(170,165,152,0.28)", 0.18, 0.24);
      if (cell === "concreteFront") streaks(x0, y0, w0, h0, 30, "rgba(40,34,26,0.3)");
      bevel(x0, y0, w0, h0, 5, 0.55, 0.35);
    });
  }
  // 4. Sludge: black-brown standing water with a film, scum at the edges, bits of litter.
  {
    const [x0, y0, w0, h0] = CELLS.sludge;
    paint(x0, y0, w0, h0, "#17140e", 0.2, 0.12);
    for (let i = 0; i < 60; i++) {
      const sx = x0 + rand() * w0, sy = y0 + rand() * h0, r = 3 + rand() * 14;
      A.g.fillStyle = rand() < 0.5 ? "rgba(52,46,28,0.6)" : "rgba(30,36,22,0.6)"; A.g.beginPath(); A.g.ellipse(sx, sy, r * 1.6, r, 0, 0, Math.PI * 2); A.g.fill();
      R.g.fillStyle = "rgba(255,255,255,0.35)"; R.g.beginPath(); R.g.ellipse(sx, sy, r * 1.6, r, 0, 0, Math.PI * 2); R.g.fill();
      Hh.g.fillStyle = "rgba(255,255,255,0.2)"; Hh.g.beginPath(); Hh.g.ellipse(sx, sy, r * 1.6, r, 0, 0, Math.PI * 2); Hh.g.fill();
    }
    for (let i = 0; i < 12; i++) { // litter: wrappers, a leaf
      const sx = x0 + rand() * w0, sy = y0 + rand() * h0;
      A.g.fillStyle = ["rgba(96,88,66,0.7)", "rgba(62,70,48,0.7)", "rgba(80,48,34,0.6)", "rgba(120,114,98,0.5)"][i % 4]; A.g.save(); A.g.translate(sx, sy); A.g.rotate(rand() * 3);
      A.g.beginPath(); A.g.ellipse(0, 0, 4 + rand() * 6, 2 + rand() * 3, 0, 0, Math.PI * 2); A.g.fill(); A.g.restore();
    }
    const edge = A.g.createLinearGradient(0, y0, 0, y0 + h0);
    edge.addColorStop(0, "rgba(70,62,44,0.6)"); edge.addColorStop(0.25, "rgba(0,0,0,0)"); edge.addColorStop(0.75, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(70,62,44,0.6)");
    A.g.fillStyle = edge; A.g.fillRect(x0, y0, w0, h0);
    // A narrow water line leaves silt banks at the edges and at the ends of the pebbled sections.
    clip(x0, y0, w0, h0, () => {
      for (const [fraction, width] of [[0.16, 0.085], [0.48, 0.13], [0.85, 0.08]]) {
        const sx = x0 + w0 * fraction, sy = y0 + h0 * (0.47 + (fraction - 0.5) * 0.16);
        const water = A.g.createRadialGradient(sx, sy, 1, sx, sy, width * w0);
        water.addColorStop(0, "rgba(9,13,10,0.87)"); water.addColorStop(1, "rgba(13,16,10,0)");
        A.g.fillStyle = water; A.g.beginPath(); A.g.ellipse(sx, sy, width * w0, h0 * 0.24, 0.02, 0, Math.PI * 2); A.g.fill();
        R.g.fillStyle = "rgba(8,8,8,0.58)"; R.g.beginPath(); R.g.ellipse(sx, sy, width * w0 * 0.64, h0 * 0.10, 0.02, 0, Math.PI * 2); R.g.fill();
      }
      speckle(x0, y0 + h0 * 0.73, w0, h0 * 0.25, 260, "rgba(19,17,10,0.35)", "rgba(109,92,54,0.19)", 0.1, 0.25);
    });
  }
  // 5. Cardboard: corrugated, taped, stained.
  {
    const [x0, y0, w0, h0] = CELLS.cardboard;
    paint(x0, y0, w0, h0, "#7c5f3f", 0.5, 0.92);
    for (let i = 0; i < w0; i += 5) { Hh.g.fillStyle = grey(0.42); Hh.g.fillRect(x0 + i, y0, 2, h0); A.g.fillStyle = "rgba(60,44,28,0.25)"; A.g.fillRect(x0 + i, y0, 1.5, h0); }
    paint(x0 + w0 * 0.35, y0, w0 * 0.12, h0, "rgba(170,150,110,0.9)", 0.55, 0.5);
    for (let i = 0; i < 10; i++) { const sx = x0 + rand() * w0, sy = y0 + rand() * h0, r = 6 + rand() * 18; A.g.fillStyle = "rgba(45,32,20,0.35)"; A.g.beginPath(); A.g.arc(sx, sy, r, 0, Math.PI * 2); A.g.fill(); }
    A.g.fillStyle = "rgba(30,30,30,0.6)"; A.g.font = "700 22px Arial"; A.g.fillText("THIS SIDE UP â†‘", x0 + 30, y0 + 60);
  }
  // 6. Red plastic (the chair): satin, scuffed white where rubbed, grimy in the corners.
  {
    const [x0, y0, w0, h0] = CELLS.plastic;
    paint(x0, y0, w0, h0, "#8a271c", 0.5, 0.4);
    speckle(x0, y0, w0, h0, 90, "rgba(40,14,10,0.12)", "rgba(170,130,120,0.08)", 0.03, 0.2);
    const dust = A.g.createLinearGradient(0, y0, 0, y0 + h0); dust.addColorStop(0, "rgba(90,80,64,0.25)"); dust.addColorStop(1, "rgba(50,40,30,0.35)"); A.g.fillStyle = dust; A.g.fillRect(x0, y0, w0, h0);
    const scuffRandom = random(0x643d);
    for (let i = 0; i < 36; i++) {
      const sx = x0 + 8 + scuffRandom() * (w0 - 16), sy = y0 + 7 + scuffRandom() * (h0 - 14);
      const length = 1 + scuffRandom() * 6;
      A.g.strokeStyle = "rgba(196,133,112,0.31)";
      R.g.strokeStyle = "rgba(210,210,210,0.55)";
      for (const layer of [A.g, R.g]) {
        layer.lineWidth = 0.6; layer.beginPath(); layer.moveTo(sx, sy); layer.lineTo(sx + length, sy + length * 0.27); layer.stroke();
      }
    }
    bevel(x0, y0, w0, h0, 6, 0.5, 0.3);
  }
  // 7. Grey PVC (downpipe, conduits).
  {
    const [x0, y0, w0, h0] = CELLS.pvc;
    paint(x0, y0, w0, h0, "#68645b", 0.5, 0.58);
    streaks(x0, y0, w0, h0, 30, "rgba(40,32,22,0.5)");
    speckle(x0, y0, w0, h0, 200, "rgba(40,36,30,0.5)", "rgba(200,196,186,0.3)", 0.05, 0.3);
  }
  // 8. Split-AC outdoor unit: cream enamel, a round fan grille with blades behind, a louvred side, rust from screws.
  {
    const [x0, y0, w0, h0] = CELLS.acFront;
    paint(x0, y0, w0, h0, "#a9a189", 0.6, 0.6);
    bevel(x0, y0, w0, h0, 6, 0.6, 0.35);
    const cx = x0 + w0 * 0.4, cy = y0 + h0 * 0.5, r = h0 * 0.4;
    for (const [l, s] of [[A, "#1c1a16"], [Hh, grey(0.2)], [R, grey(0.8)]] as const) { l.g.fillStyle = s; l.g.beginPath(); l.g.arc(cx, cy, r, 0, Math.PI * 2); l.g.fill(); }
    A.g.fillStyle = "#4a4740"; for (let b = 0; b < 3; b++) { A.g.save(); A.g.translate(cx, cy); A.g.rotate(b * 2.09 + 0.4); A.g.beginPath(); A.g.ellipse(r * 0.45, 0, r * 0.45, r * 0.18, 0.3, 0, Math.PI * 2); A.g.fill(); A.g.restore(); }
    for (let ring = 1; ring <= 7; ring++) { // the grille: rings and spokes (raised wire)
      for (const [l, s, lw] of [[A, "#8f8a7c", 1.4], [Hh, grey(0.75), 1.8]] as const) { l.g.strokeStyle = s; l.g.lineWidth = lw; l.g.beginPath(); l.g.arc(cx, cy, (r * ring) / 7, 0, Math.PI * 2); l.g.stroke(); }
    }
    for (let a = 0; a < 8; a++) for (const [l, s, lw] of [[A, "#8f8a7c", 1.4], [Hh, grey(0.75), 1.8]] as const) {
      l.g.strokeStyle = s; l.g.lineWidth = lw; l.g.beginPath(); l.g.moveTo(cx, cy); l.g.lineTo(cx + Math.cos(a * Math.PI / 4) * r, cy + Math.sin(a * Math.PI / 4) * r); l.g.stroke();
    }
    for (let i = 0; i < 9; i++) { A.g.fillStyle = "rgba(60,58,52,0.85)"; A.g.fillRect(x0 + w0 * 0.78, y0 + 24 + i * 16, w0 * 0.15, 4); Hh.g.fillStyle = grey(0.3); Hh.g.fillRect(x0 + w0 * 0.78, y0 + 24 + i * 16, w0 * 0.15, 4); }
    fill(A.g, "#9e9682", x0 + w0 * 0.78, y0 + h0 - 34, 46, 18);
    for (const [sx, sy] of [[10, 10], [w0 - 10, 10], [10, h0 - 10], [w0 - 10, h0 - 10]]) {
      const g = A.g.createLinearGradient(0, y0 + sy, 0, y0 + sy + 70); g.addColorStop(0, "rgba(110,60,30,0.7)"); g.addColorStop(1, "rgba(110,60,30,0)");
      A.g.fillStyle = g; A.g.fillRect(x0 + sx - 2, y0 + sy, 4, 70);
      fill(A.g, "#5a5048", x0 + sx - 3, y0 + sy - 3, 6, 6);
    }
    streaks(x0, y0, w0, h0, 40, "rgba(80,66,46,0.45)");
    speckle(x0, y0, w0, h0, 500, "rgba(60,50,36,0.4)", "rgba(200,190,170,0.2)", 0.05, 0.3);
    for (const [dx, length, width] of [[12, 86, 12], [27, 56, 5], [w0 - 18, 125, 15], [w0 - 33, 43, 7]]) {
      const seam = A.g.createLinearGradient(0, y0 + 11, 0, y0 + 11 + length);
      seam.addColorStop(0, "rgba(89,47,24,0.73)"); seam.addColorStop(0.35, "rgba(111,58,29,0.43)"); seam.addColorStop(1, "rgba(111,58,29,0)");
      A.g.fillStyle = seam; A.g.fillRect(x0 + dx - width / 2, y0 + 11, width, length);
    }
    const corrosion = random(0x579a);
    for (let i = 0; i < 27; i++) {
      const sx = x0 + 8 + corrosion() * (w0 - 16), sy = y0 + h0 - (4 + corrosion() * 12);
      const width = 6 + corrosion() * 26, depth = 4 + corrosion() * 22;
      const stain = A.g.createRadialGradient(sx, sy, 1, sx, sy, width);
      stain.addColorStop(0, "rgba(97,48,28,0.85)"); stain.addColorStop(1, "rgba(97,48,28,0)");
      const left = Math.max(x0, sx - width), right = Math.min(x0 + w0, sx + width);
      A.g.fillStyle = stain; A.g.fillRect(left, sy - depth, right - left, Math.min(y0 + h0, sy + 6) - sy + depth);
    }
    const g2 = A.g.createLinearGradient(0, y0 + h0 * 0.6, 0, y0 + h0); g2.addColorStop(0, "rgba(70,58,40,0)"); g2.addColorStop(1, "rgba(70,58,40,0.45)");
    A.g.fillStyle = g2; A.g.fillRect(x0, y0, w0, h0);
  }
  {
    const [x0, y0, w0, h0] = CELLS.acSide;
    paint(x0, y0, w0, h0, "#a19982", 0.6, 0.62);
    for (let i = 0; i < 18; i++) { fill(A.g, "rgba(50,48,42,0.8)", x0 + 20, y0 + 14 + i * 9.5, w0 - 40, 3); fill(Hh.g, grey(0.3), x0 + 20, y0 + 14 + i * 9.5, w0 - 40, 3); }
    streaks(x0, y0, w0, h0, 16, "rgba(100,70,40,0.4)");
    bevel(x0, y0, w0, h0, 5, 0.6, 0.35);
  }
  // 9. Junction / meter boxes: chipped grey-green paint over rust, door seams, a meter window, a warning sticker.
  for (const cell of ["boxMetal", "meterFace", "grimeMetal"] as const) {
    const [x0, y0, w0, h0] = CELLS[cell];
    clip(x0, y0, w0, h0, () => {
      paint(x0, y0, w0, h0, cell === "grimeMetal" ? "#4a4e48" : "#5b665e", 0.55, 0.62);
      for (let i = 0; i < 55; i++) { // paint flaked to rust: clustered on the edges and the door seam, jagged
        const edge = rand(), sx = edge < 0.3 ? x0 + rand() * 14 : edge < 0.6 ? x0 + w0 - rand() * 14 : x0 + rand() * w0;
        const sy = edge >= 0.6 ? (rand() < 0.5 ? y0 + rand() * 14 : y0 + h0 - rand() * 14) : y0 + rand() * h0, r = 1 + rand() * 5;
        const pts: [number, number][] = []; for (let a = 0; a < 7; a++) { const an = (a / 7) * Math.PI * 2, rr = r * (0.4 + rand() * 0.8); pts.push([sx + Math.cos(an) * rr * 1.5, sy + Math.sin(an) * rr]); }
        for (const [l, s] of [[A, "rgba(92,56,32,0.6)"], [Hh, grey(0.5)]] as const) { l.g.fillStyle = s; l.g.beginPath(); pts.forEach(([px, py]) => l.g.lineTo(px + 1, py + 1)); l.g.fill(); }
        for (const [l, s] of [[A, "#3a2316"], [Hh, grey(0.42)], [R, grey(0.88)]] as const) { l.g.fillStyle = s; l.g.beginPath(); pts.forEach(([px, py]) => l.g.lineTo(px, py)); l.g.fill(); }
      }
      streaks(x0, y0, w0, h0, 18, "rgba(100,56,28,0.4)");
      bevel(x0, y0, w0, h0, 6, 0.55, 0.3);
      if (cell === "meterFace") {
        Hh.g.strokeStyle = grey(0.3); Hh.g.lineWidth = 2; Hh.g.strokeRect(x0 + 12, y0 + 12, w0 - 24, h0 - 24);
        paint(x0 + 38, y0 + 34, w0 - 76, 58, "#0e1312", 0.2, 0.08); // recessed glass
        bevel(x0 + 38, y0 + 34, w0 - 76, 58, 5, 0.2, 0.45);
        fill(A.g, "rgba(150,150,130,0.5)", x0 + 50, y0 + 50, w0 - 100, 10); // the counter wheels behind it
        for (let q = 0; q < 5; q++) fill(A.g, "rgba(20,20,18,0.8)", x0 + 54 + q * 12, y0 + 51, 2, 8);
        A.g.strokeStyle = "rgba(200,200,190,0.25)"; A.g.lineWidth = 1; A.g.beginPath(); A.g.moveTo(x0 + 44, y0 + 86); A.g.lineTo(x0 + 80, y0 + 40); A.g.stroke(); // scratch
        paint(x0 + w0 - 34, y0 + h0 / 2 - 14, 12, 28, "#3a2c20", 0.75, 0.7); // rusted latch
        fill(A.g, "rgba(80,40,20,0.5)", x0 + w0 - 34, y0 + h0 / 2 + 14, 12, 40);
      }
    });
  }

  {
    const [x0, y0, w0, h0] = CELLS.plasticBack;
    paint(x0, y0, w0, h0, "#7d2219", 0.55, 0.42);
    for (let q = 0; q < 4; q++) { paint(x0 + w0 * 0.18, y0 + h0 * (0.22 + q * 0.15), w0 * 0.64, h0 * 0.06, "#2a0c08", 0.2, 0.9); }
    speckle(x0, y0, w0, h0, 120, "rgba(40,14,10,0.5)", "rgba(170,130,120,0.25)", 0.05, 0.4);
    bevel(x0, y0, w0, h0, 6, 0.55, 0.3);
  }
  {
    const [x0, y0, w0, h0] = CELLS.insulation;
    paint(x0, y0, w0, h0, "#1b1a18", 0.5, 0.85);
    for (let q = 0; q < w0; q += 7) { fill(Hh.g, grey(0.4), x0 + q, y0, 2, h0); }
    streaks(x0, y0, w0, h0, 10, "rgba(90,80,64,0.35)");
  }
  {
    const [x0, y0, w0, h0] = CELLS.render;
    paint(x0, y0, w0, h0, "#867b6a", 0.5, 0.92);
    for (let i = 0; i < 18; i++) { const sx = x0 + rand() * w0, sy = y0 + rand() * h0, r = 6 + rand() * 22, gr = A.g.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, rand() < 0.6 ? "rgba(50,40,28,0.28)" : "rgba(190,180,160,0.2)"); gr.addColorStop(1, "rgba(0,0,0,0)"); A.g.fillStyle = gr; A.g.fillRect(sx - r, sy - r, r * 2, r * 2); }
    speckle(x0, y0, w0, h0, 260, "rgba(40,34,26,0.18)", "rgba(200,190,170,0.12)", 0.08, 0.1);
    const foot = A.g.createLinearGradient(0, y0 + h0 * 0.6, 0, y0 + h0); foot.addColorStop(0, "rgba(50,40,28,0)"); foot.addColorStop(1, "rgba(50,40,28,0.5)"); A.g.fillStyle = foot; A.g.fillRect(x0, y0, w0, h0);
  }
  { // street litter (six cells): a crushed paper tea cup, a foil chips packet, a crumpled paper, a bottle cap, beedi ends, a plastic bag
    const [x0, y0, w0, h0] = CELLS.litter.map(v => v * k), cw = w0 / 6;
    const ag = A.g;
    // The cutouts use pixel coordinates for readback. Remove the atlas scale through the entire cutout pass.
    ag.save(); ag.resetTransform(); ag.clearRect(x0, y0, w0, h0);
    const blob = (cx: number, cy: number, rx: number, ry: number, col: string, n = 11) => {
      ag.fillStyle = col; ag.beginPath();
      for (let a = 0; a < n; a++) { const an = (a / n) * Math.PI * 2, rr = 0.7 + rand() * 0.45; ag.lineTo(cx + Math.cos(an) * rx * rr, cy + Math.sin(an) * ry * rr); }
      ag.fill();
    };
    const cy = y0 + h0 / 2;
    blob(x0 + cw * 0.5, cy, cw * 0.32, h0 * 0.22, "#d8cfba"); blob(x0 + cw * 0.5, cy, cw * 0.18, h0 * 0.12, "#a8987a"); // paper cup, flattened
    blob(x0 + cw * 1.5, cy, cw * 0.38, h0 * 0.3, "#9fa3a6"); blob(x0 + cw * 1.45, cy - 4 * k, cw * 0.2, h0 * 0.14, "#b8402c"); // foil packet
    blob(x0 + cw * 2.5, cy, cw * 0.3, h0 * 0.26, "#c9c1ad", 16); // crumpled paper
    ag.fillStyle = "#3d5a3a"; ag.beginPath(); ag.arc(x0 + cw * 3.5, cy, h0 * 0.1, 0, Math.PI * 2); ag.fill(); // bottle cap
    for (let b = 0; b < 3; b++) { ag.save(); ag.translate(x0 + cw * 4.3 + b * cw * 0.2, cy + (b - 1) * 8 * k); ag.rotate(rand() * 3); ag.fillStyle = "#8b6a45"; ag.fillRect(-9 * k, -2 * k, 18 * k, 4 * k); ag.fillStyle = "#2a2018"; ag.fillRect(7 * k, -2 * k, 3 * k, 4 * k); ag.restore(); } // beedi ends
    blob(x0 + cw * 5.5, cy, cw * 0.4, h0 * 0.32, "rgba(214,210,200,0.85)", 14); // thin plastic bag
    // dirt on everything
    const px = ag.getImageData(x0, y0, w0, h0); // one read, then dirt only where something was painted
    for (let d = 0; d < 400; d++) {
      const sx = Math.floor(rand() * w0), sy = Math.floor(rand() * h0);
      if (sx < px.width && sy < px.height && px.data[(sy * px.width + sx) * 4 + 3] > 0) { ag.fillStyle = "rgba(50,40,28,0.35)"; ag.fillRect(x0 + sx, y0 + sy, 2 * k, 2 * k); }
    }
    ag.restore();
    // Height (crumpled, a little proud) and roughness: paper and beedis matte, foil / cap / plastic satin.
    const [lx, ly, lw, lh] = CELLS.litter;
    paint(lx, ly, lw, lh, "rgba(0,0,0,0)", 0.55, 0.9);
    for (const cell of [1, 3, 5]) fill(R.g, grey(0.35), lx + (lw / 6) * cell, ly, lw / 6, lh);
    for (let i = 0; i < 140; i++) { Hh.g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.25)"; Hh.g.fillRect(lx + rand() * lw, ly + rand() * lh, 3 + rand() * 8, 1 + rand() * 3); }
  }
  // Baked last, after everything that paints height or roughness (including litter).
  // Normal map from the height layer (Sobel), and the packed AO / roughness / metalness map.
  const W = size, hd = Hh.g.getImageData(0, 0, W, W).data, rd = R.g.getImageData(0, 0, W, W).data;
  const N = document.createElement("canvas"); N.width = N.height = W;
  const O = document.createElement("canvas"); O.width = O.height = W;
  const nImg = N.getContext("2d")!.createImageData(W, W), oImg = O.getContext("2d")!.createImageData(W, W);
  const hAt = (x: number, y: number) => hd[(Math.min(W - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4] / 255;
  const strength = 3.2 * k;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * strength, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1), i = (y * W + x) * 4;
    nImg.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255); nImg.data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
    nImg.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255); nImg.data[i + 3] = 255;
    const h = hAt(x, y), ao = Math.min(1, 0.45 + h * 0.9);
    oImg.data[i] = Math.round(ao * 255); oImg.data[i + 1] = rd[i]; oImg.data[i + 2] = 0; oImg.data[i + 3] = 255;
  }
  N.getContext("2d")!.putImageData(nImg, 0, 0); O.getContext("2d")!.putImageData(oImg, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t;
  };
  return {
    map: tex(A.c, true), normal: tex(N, false), orm: tex(O, false),
    region: (cell, sub = [0, 0, 1, 1]) => {
      const [x, y, w, h] = CELLS[cell];
      const u0 = x + w * sub[0], u1 = x + w * sub[2], v0 = y + h * sub[1], v1 = y + h * sub[3];
      return [u0 / 1024, 1 - v1 / 1024, u1 / 1024, 1 - v0 / 1024];
    },
  };
}

// ---------------------------------------------------------------- geometry helpers
type Frame = { at: (s: number, d: number, y: number) => THREE.Vector3; f: THREE.Vector3; r: THREE.Vector3 };
/** UVs for a box-like mesh by each vertex's dominant normal axis, from per-face regions (+x, âˆ’x, +y, âˆ’y, +z, âˆ’z). */
function faceUv(g: THREE.BufferGeometry, size: [number, number, number], faces: Region[]) {
  const pos = g.getAttribute("position"), nor = g.getAttribute("normal"), uv = new Float32Array(pos.count * 2);
  const [w, h, d] = size;
  for (let i = 0; i < pos.count; i++) {
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i), ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const x = pos.getX(i) / w + 0.5, y = pos.getY(i) / h + 0.5, z = pos.getZ(i) / d + 0.5;
    let f: number, u: number, v: number;
    if (ax >= ay && ax >= az) { f = nx > 0 ? 0 : 1; u = nx > 0 ? 1 - z : z; v = y; }
    else if (ay >= az) { f = ny > 0 ? 2 : 3; u = x; v = ny > 0 ? 1 - z : z; }
    else { f = nz > 0 ? 4 : 5; u = nz > 0 ? x : 1 - x; v = y; }
    const r = faces[f];
    uv[i * 2] = r[0] + Math.min(1, Math.max(0, u)) * (r[2] - r[0]); uv[i * 2 + 1] = r[1] + Math.min(1, Math.max(0, v)) * (r[3] - r[1]);
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

export type FacadeKit = { mesh: THREE.Mesh; atlas: Kit; dispose(): void };

/**
 * Builds the accommodation faÃ§ade kit. `frame.at(s, d, y)`: s along the wall (viewer's right), d out of the wall, y up.
 * `door` and `windowSpan` are the openings' s ranges; `ground` the walking surface; `sink` takes pipes and brackets.
 */
export function accommodationKit(sink: DressingSink, frame: Frame, opts: { door: [number, number]; window: [number, number, number]; span: [number, number]; ground: number }): FacadeKit {
  const size = sink.fidelity.budget.textureSize >= 1024 ? 1024 : 512;
  const kit = paintKit(size);
  const rand = random(0x77e1);
  const parts: THREE.BufferGeometry[] = [];
  const { at, f, r } = frame, up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), f);
  const G = opts.ground, [door0, door1] = opts.door, [win0, win1, sill] = opts.window, [span0, span1] = opts.span;

  /** A (rounded) box in the faÃ§ade frame: w along s, h up, d out; faces +x(right) âˆ’x +y(top) âˆ’y +z(front) âˆ’z. */
  const box = (s: number, dd: number, y: number, w: number, h: number, d: number, faces: Region[] | Region, opt: { radius?: number; yaw?: number; tone?: number; pitch?: number; bend?: number; arch?: number } = {}) => {
    const all = Array.isArray(faces[0]) ? faces as Region[] : Array(6).fill(faces) as Region[];
    const radius = Math.min(opt.radius ?? 0, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    const bent = !!(opt.bend || opt.arch);
    const g = radius > 0.002 && !bent ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d, bent ? 10 : 1, 1, 1);
    faceUv(g, [w, h, d], all);
    if (bent) { // a moulded curve across the width: bend (out of plane) and arch (the top edge rising in the middle)
      const pos = g.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / (w / 2), up = pos.getY(i) > 0 ? 1 : 0;
        pos.setZ(i, pos.getZ(i) + (opt.bend ?? 0) * u * u);
        pos.setY(i, pos.getY(i) + (opt.arch ?? 0) * (1 - u * u) * up);
      }
      g.computeVertexNormals();
    }
    if (opt.pitch) g.rotateX(opt.pitch);
    if (opt.yaw) g.rotateY(opt.yaw);
    g.applyQuaternion(turn);
    const c = at(s, dd, y); g.translate(c.x, c.y, c.z);
    const n = g.getAttribute("position").count;
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(n * 3).fill(opt.tone ?? 1), 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  /** A flat quad in the faÃ§ade frame, facing out (or up). */
  const cut: THREE.BufferGeometry[] = []; // alpha cut-outs (litter): their own mesh, so the kit stays opaque
  const quad = (s: number, dd: number, y: number, w: number, h: number, region: Region, facing: "out" | "up" = "out", tone = 1, roll = 0, into = parts) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, region[0] + uv.getX(i) * (region[2] - region[0]), region[1] + uv.getY(i) * (region[3] - region[1]));
    if (roll) g.rotateZ(roll);
    if (facing === "up") g.rotateX(-Math.PI / 2);
    g.applyQuaternion(turn);
    const c = at(s, dd, y); g.translate(c.x, c.y, c.z);
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.getAttribute("position").count * 3).fill(tone), 3));
    into.push(g.toNonIndexed());
  };
  /** A round pipe / leg from a to b (12 sides; `bottom`: radius at a, for tapered legs). */
  const cylinder = (a: THREE.Vector3, b: THREE.Vector3, radius: number, region: Region, tone = 1, bottom = radius) => {
    const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
    const g = new THREE.CylinderGeometry(radius, bottom, len, 12, 1, false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5); g.translate(mid.x, mid.y, mid.z);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, region[0] + uv.getX(i) * (region[2] - region[0]), region[1] + uv.getY(i) * (region[3] - region[1]));
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.getAttribute("position").count * 3).fill(tone), 3));
    parts.push(g.toNonIndexed());
  };
  const runs = (from: number, to: number, step: number, fn: (a: number, b: number, i: number) => void) => {
    let a = from, i = 0;
    while (a < to - 0.05) { const b = Math.min(to, a + step * (0.85 + rand() * 0.3)); fn(a, b, i++); a = b; }
  };
  const C = kit.region;
  const concrete: Region[] = [C("concreteFront"), C("concreteFront"), C("concreteTop"), C("concreteTop"), C("concreteFront"), C("concreteFront")];

  // Wall runs (s ranges) either side of the door.
  const wallRuns: [number, number][] = [[span0, door0 - 0.02], [door1 + 0.02, span1]];
  // 1. Plinth: 14 cm proud, 18 cm tall (4 cm below the walking surface so it never floats), bevelled, cast in bays
  //    with expansion joints.
  for (const [a, b] of wallRuns) runs(a, b, 1.25, (s0, s1) => box((s0 + s1) / 2, 0.07, G + 0.05, s1 - s0 - 0.008, 0.18, 0.14, concrete, { radius: 0.014, tone: 0.92 }));
  // 2. Tile skirting above the plinth: 0.9 m (0.55 m under the window), 1 m bays mapping the 10 cm tile grid.
  const dadoTop = G + 0.14 + 0.9, underWin = Math.min(dadoTop, sill - 0.03);
  for (const [a, b] of wallRuns) runs(a, b, 0.78, (s0, s1, bay) => {
    const top = s1 > win0 - 0.02 && s0 < win1 + 0.02 ? underWin : dadoTop;
    const pieces: [number, number, number][] = s0 < win0 && s1 > win0 ? [[s0, win0, dadoTop], [win0, s1, underWin]]
      : s0 < win1 && s1 > win1 ? [[s0, win1, underWin], [win1, s1, dadoTop]] : [[s0, s1, top]];
    for (const [p0, p1, t] of pieces) {
      const w = p1 - p0, h = t - (G + 0.14);
      if (w < 0.04) continue;
      // One 10 cm grid along the whole wall (columns at s = n * 0.1, rows from the plinth): the graffiti shader knows it.
      const phase = p0 - Math.floor(p0 * 10) / 10;
      const spareColumns = Math.max(0, Math.floor((1 - phase - w) * 10));
      const u0 = phase + ((bay * 7 + (a < door0 ? 3 : 1)) % (spareColumns + 1)) * 0.1;
      const tile = C("tiles", [u0, 1 - h, Math.min(1, u0 + w), 1]);
      box((p0 + p1) / 2, 0.006, G + 0.14 + h / 2, w, h, 0.012, [C("concreteFront"), C("concreteFront"), C("concreteFront"), C("concreteFront"), tile, C("concreteFront")]);
      box((p0 + p1) / 2, 0.012, t + 0.008, w, 0.016, 0.026, concrete, { radius: 0.006, tone: 1.05 }); // the cap
    }
  });
  // 3. The open drain (nali): sludge between the plinth and a raised, broken concrete lip; a slab bridges it at the door.
  for (const [a, b] of wallRuns) {
    runs(a, b, 1.6, (s0, s1) => quad((s0 + s1) / 2, 0.27, G + 0.006, s1 - s0, 0.26, C("sludge", [rand() * 0.4, 0, 0.6 + rand() * 0.4, 1]), "up", 0.9));
    runs(a, b, 0.7, (s0, s1, i) => {
      if (i > 0 && rand() < 0.14) return; // a broken-away stretch
      const h = 0.05 + rand() * 0.03;
      box((s0 + s1) / 2, 0.39 + (rand() - 0.5) * 0.01, G + h / 2 - 0.01, s1 - s0 - 0.004, h, 0.06, concrete, { radius: 0.01, yaw: (rand() - 0.5) * 0.02, tone: 0.85 });
      if (rand() < 0.3) box(s1 - 0.05, 0.47, G + 0.012, 0.07, 0.025, 0.05, concrete, { radius: 0.01, yaw: rand() * 2, tone: 0.8 }); // a broken chunk
    });
  }
  box((door0 + door1) / 2, 0.24, G + 0.06, door1 - door0 + 0.12, 0.14, 0.5, concrete, { radius: 0.02, tone: 0.95 }); // doorstep over the drain
  // Short removable grate at the service crossing. The rest of the nali remains open.
  const grateS = 1.08, grateY = G + 0.035, drainSteel = C("grimeMetal");
  for (const depth of [0.16, 0.373]) {
    box(grateS, depth, grateY - 0.006, 0.55, 0.026, 0.028, drainSteel, { tone: 0.68 });
  }
  for (let bar = -6; bar <= 6; bar++) {
    box(grateS + bar * 0.041, 0.266, grateY + 0.004, 0.018, 0.018, 0.221, drainSteel, { radius: 0.003, tone: bar % 4 === 0 ? 0.72 : 0.84 });
  }
  for (const s of [grateS - 0.268, grateS + 0.27]) {
    box(s, 0.266, grateY - 0.002, 0.026, 0.029, 0.234, drainSteel, { tone: 0.73 });
  }
  // Cast iron access cover set into the asphalt. A low rim and worn raised ribs catch the spill from the doorway.
  const coverS = -1.63, coverD = 3.18;
  cylinder(at(coverS, coverD, G - 0.022), at(coverS, coverD, G + 0.003), 0.29, C("grimeMetal"), 0.62);
  cylinder(at(coverS, coverD, G), at(coverS, coverD, G + 0.005), 0.255, C("grimeMetal", [0.12, 0.1, 0.86, 0.87]), 0.79);
  for (let row = -3; row <= 3; row++) {
    const width = 0.42 - 0.023 * row * row;
    for (const col of [-1, 1]) {
      box(coverS + col * width * 0.26, coverD + row * 0.057, G + 0.007, width * 0.45, 0.006, 0.008, drainSteel, { tone: 0.98 });
    }
  }
  // Window: a projecting concrete sill with a drip edge, and render jamb trims either side of the baked frame.
  box((win0 + win1) / 2, 0.06, sill - 0.035, win1 - win0 + 0.16, 0.06, 0.13, concrete, { radius: 0.012, tone: 0.9 });
  box((win0 + win1) / 2, 0.02, sill - 0.067, win1 - win0 + 0.035, 0.034, 0.04, C("render"), { radius: 0.006, tone: 0.86 });
  for (const sj of [win0 - 0.04, win1 + 0.04]) box(sj, 0.018, (sill + 9.42) / 2, 0.07, 9.42 - sill + 0.02, 0.036, C("render"), { radius: 0.008 });
  // The window awning (baked slab: top 9.64, soffit 9.54, front face at d 0.52, s 1.45 â€¦ 3.07): a bevelled concrete cap
  // over the front edge and a drip lip under it, so it holds up next to the kit.
  box(2.26, 0.535, 9.59, 1.66, 0.13, 0.05, concrete, { radius: 0.012, tone: 0.85 });
  box(2.26, 0.49, 9.525, 1.62, 0.025, 0.03, concrete, { radius: 0.006, tone: 0.7 });
  // The stairwell behind the doorway (concrete treads with darker nosings, render cheeks and soffit; the zone cut the leaf).
  {
    const d0 = -0.34, d1 = -1.4, sL = door0, sR = door1, sw = sR - sL, sMid = (sL + sR) / 2, yTop = 9.36;
    box(sMid, d1, (yTop + G) / 2, sw + 0.06, yTop - G, 0.03, C("render"), { tone: 0.8 });
    for (const sx of [sL - 0.02, sR + 0.02]) box(sx, (d0 + d1) / 2, (yTop + G) / 2, 0.03, yTop - G, d0 - d1, C("render"), { tone: 0.85 });
    box(sMid, (d0 + d1) / 2, yTop, sw + 0.06, 0.03, d0 - d1, C("render"), { tone: 0.6 });
    for (let i = 0; i < 5; i++) {
      const front = -0.48 - i * 0.19, rise = 0.17, h = rise * (i + 1);
      box(sMid, (front + d1) / 2, G + 0.1 + h / 2, sw, h, front - d1, [C("render"), C("render"), C("concreteTop"), C("concreteTop"), C("concreteFront"), C("concreteFront")], { tone: 0.95 });
      box(sMid, front - 0.012, G + 0.1 + h - 0.012, sw, 0.024, 0.03, C("concreteFront"), { tone: 0.6 }); // worn nosing
    }
  }
  // Litter along the drain lip and the doorstep (cut-outs), a few pieces in the drain.
  for (const [s, d, size, cell, rot] of [[door0 - 0.05, 0.5, 0.11, 0, 0.4], [door0 - 0.13, 0.57, 0.07, 4, -0.7],
    [door1 + 0.3, 0.52, 0.13, 1, -0.6], [0.9, 0.5, 0.1, 2, 1.1], [1.8, 0.47, 0.04, 3, 0], [2.6, 0.52, 0.09, 4, 0.3],
    [3.3, 0.3, 0.16, 5, 2.0], [-0.3, 0.26, 0.09, 2, 0.8], [3.9, 0.55, 0.11, 0, -1.2], [4.02, 0.64, 0.1, 2, 0.46], [3.78, 0.62, 0.055, 1, -2.0]] as const)
    quad(s, d, G + 0.011, size * 1.6, size * 1.1, C("litter", [cell / 6, 0, (cell + 1) / 6, 1]), "up", 0.85, rot, cut);

  // 4. Services. PVC downpipe from the slab into the drain (a shoe at the bottom), GI pipe, conduits, boxes.
  const pipeS = door1 + 0.22;
  for (const [y0, y1] of [[10.0, 9.2], [9.2, 8.2], [8.2, G + 0.4], [G + 0.4, G + 0.32]] as const) cylinder(at(pipeS, 0.075, y0), at(pipeS, 0.075, y1), 0.045, C("pvc"));
  cylinder(at(pipeS, 0.075, G + 0.32), at(pipeS, 0.2, G + 0.2), 0.045, C("pvc"));
  for (const y of [9.2, 8.2, G + 0.4]) cylinder(at(pipeS, 0.075, y - 0.045), at(pipeS, 0.075, y + 0.045), 0.052, C("pvc"), 0.85); // couplers
  for (const y of [9.55, 8.7, 7.9]) { // pipe clips: a steel band and two screws into the wall
    sink.steel.push(strut(at(pipeS - 0.055, 0.02, y), at(pipeS + 0.055, 0.02, y), 0.006), strut(at(pipeS - 0.055, 0.125, y), at(pipeS + 0.055, 0.125, y), 0.006));
    sink.steel.push(strut(at(pipeS - 0.055, 0.0, y), at(pipeS - 0.055, 0.125, y), 0.006), strut(at(pipeS + 0.055, 0.0, y), at(pipeS + 0.055, 0.125, y), 0.006));
  }
  const giS = win0 - 0.2;
  for (const [y0, y1, u] of [[9.98, 9.4, 0.08], [9.4, 8.4, 0.28], [8.4, G + 0.18, 0.12]] as const)
    cylinder(at(giS, 0.05, y0), at(giS, 0.05, y1), 0.022, C("grimeMetal", [u, 0.12, u + 0.62, 0.87]));
  for (const y of [9.4, 8.4]) { // wall flanges and clamps
    box(giS, 0.004, y, 0.07, 0.07, 0.008, C("grimeMetal"), { tone: 0.8 });
    cylinder(at(giS, 0.0, y), at(giS, 0.03, y), 0.008, C("grimeMetal"), 0.7);
    cylinder(at(giS, 0.05, y - 0.02), at(giS, 0.05, y + 0.028), 0.027, C("grimeMetal", [0.3, 0.09, 0.75, 0.4]), 0.82);
  }
  // Conduits run tight to the wall (behind the downpipe and its clips).
  for (const [y, rad] of [[9.84, 0.013], [9.79, 0.011]] as const) cylinder(at(span0 + 0.1, 0.014, y), at(giS - 0.12, 0.014, y), rad, C("pvc"), 0.95);
  cylinder(at(giS - 0.28, 0.014, 9.79), at(giS - 0.28, 0.014, 9.72), 0.011, C("pvc"));
  const boxS = giS - 0.28;
  box(boxS, 0.06, 9.55, 0.26, 0.34, 0.11, [C("grimeMetal"), C("grimeMetal"), C("grimeMetal"), C("grimeMetal"), C("meterFace"), C("grimeMetal")], { radius: 0.01 });
  box(door0 - 0.3, 0.04, 8.95, 0.14, 0.2, 0.07, [C("boxMetal"), C("boxMetal"), C("boxMetal"), C("boxMetal"), C("boxMetal"), C("boxMetal")], { radius: 0.008 });
  // A loose cable loop under the junction box, and a run to the switch box beside the door.
  const sag = (a: THREE.Vector3, b: THREE.Vector3, dip: number, rad: number) => {
    for (let i = 0; i < 8; i++) {
      const p = (t: number) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -dip * 4 * t * (1 - t), 0));
      sink.steel.push(strut(p(i / 8), p((i + 1) / 8), rad));
    }
  };
  sag(at(boxS - 0.08, 0.06, 9.38), at(boxS + 0.08, 0.06, 9.38), 0.22, 0.006);
  // To the switch box beside the door: up over the boards, along under the slab, down beside the door.
  sink.steel.push(strut(at(boxS - 0.1, 0.03, 9.5), at(boxS - 0.1, 0.03, 9.7), 0.005));
  sag(at(boxS - 0.1, 0.03, 9.7), at(door0 - 0.3, 0.03, 9.68), 0.05, 0.005);
  sink.steel.push(strut(at(door0 - 0.3, 0.03, 9.68), at(door0 - 0.3, 0.03, 9.05), 0.005));
  // 5. Two split-AC outdoor units right of the window: the lower on a steel stand over the plinth, the upper on wall
  //    brackets; a drain hose from each into the drain.
  const acS = win1 + 1.55;
  const acFaces = (front: Region): Region[] => [C("acSide"), C("acSide"), C("acSide"), C("acSide"), front, C("acSide")];
  box(acS, 0.2, G + 0.14 + 0.06 + 0.28, 0.82, 0.56, 0.3, acFaces(C("acFront")), { radius: 0.02 });
  box(acS, 0.2, G + 0.14 + 0.06 + 0.28 + 0.66, 0.82, 0.56, 0.3, acFaces(C("acFront")), { radius: 0.02, tone: 0.95 });
  for (const ds of [-0.34, 0.34]) { // stand legs and wall brackets
    sink.steel.push(strut(at(acS + ds, 0.05, G + 0.14), at(acS + ds, 0.05, G + 0.2), 0.012), strut(at(acS + ds, 0.36, G + 0.14), at(acS + ds, 0.36, G + 0.2), 0.012));
    sink.steel.push(strut(at(acS + ds, 0.0, G + 0.86), at(acS + ds, 0.38, G + 0.86), 0.012), strut(at(acS + ds, 0.0, G + 0.6), at(acS + ds, 0.36, G + 0.86), 0.01));
  }
  // The utility run follows the soffit behind the service lamp and turns back into the wall at its end.
  const servicePipe = C("grimeMetal");
  const pipeY = 9.91, pipeDepth = 0.2;
  cylinder(at(1.57, pipeDepth, pipeY), at(4.82, pipeDepth, pipeY), 0.032, servicePipe);
  cylinder(at(4.82, 0.02, pipeY), at(4.82, pipeDepth, pipeY), 0.033, servicePipe, 0.83);
  for (const s of [1.65, 2.64, 3.85, 4.76]) {
    cylinder(at(s - 0.035, pipeDepth, pipeY), at(s + 0.035, pipeDepth, pipeY), 0.042, servicePipe, 0.84);
    box(s, 0.103, pipeY + 0.038, 0.037, 0.034, 0.204, servicePipe, { tone: 0.79 });
  }
  // Upper waste pipe steps over the projecting balcony face, then returns below the soffit.
  const upperS = -0.57;
  const upperRun = [[-0.25, 12.95], [-0.25, 11.72], [0.114, 11.48], [0.114, 10.31], [-0.04, 10.05]];
  for (let i = 1; i < upperRun.length; i++) {
    const [da, ya] = upperRun[i - 1], [db, yb] = upperRun[i];
    cylinder(at(upperS, da, ya), at(upperS, db, yb), 0.041, servicePipe, 0.85);
  }
  for (const [depth, y] of [[-0.25, 12.23], [0.114, 11.32], [0.114, 10.58]]) {
    cylinder(at(upperS, depth, y - 0.035), at(upperS, depth, y + 0.035), 0.054, servicePipe, 0.73);
    box(upperS, depth - 0.055, y, 0.15, 0.038, 0.11, servicePipe, { tone: 0.77 });
  }
  sag(at(acS + 0.38, 0.12, G + 0.92), at(acS + 0.5, 0.3, G + 0.02), 0.08, 0.011);
  sag(at(acS - 0.38, 0.12, G + 0.26), at(acS - 0.55, 0.3, G + 0.01), 0.05, 0.011);
  cylinder(at(acS + 0.22, 0.03, G + 1.25), at(acS + 0.22, 0.03, 9.95), 0.02, C("insulation")); // insulated refrigerant line up the wall
  cylinder(at(acS + 0.22, 0.03, G + 1.25), at(acS + 0.3, 0.16, G + 1.2), 0.02, C("insulation"));
  for (let y = G + 1.45; y < 9.9; y += 0.42) cylinder(at(acS + 0.22, 0.03, y), at(acS + 0.22, 0.03, y + 0.03), 0.0215, C("concreteTop"), 1.25); // pale tape bands
  // A clipped condensate hose drops from the wall bracket and leaves a loose turn next to the drain.
  const outlet = new THREE.CatmullRomCurve3([
    at(acS - 0.39, 0.17, G + 0.98), at(acS - 0.55, 0.12, G + 0.86), at(acS - 0.57, 0.09, G + 0.35),
    at(acS - 0.6, 0.17, G + 0.1), at(acS - 0.62, 0.46, G + 0.025), at(acS - 0.8, 0.54, G + 0.021),
    at(acS - 0.98, 0.45, G + 0.021), at(acS - 0.84, 0.34, G + 0.021),
  ]);
  const hose = outlet.getPoints(20);
  for (let i = 1; i < hose.length; i++) cylinder(hose[i - 1], hose[i], 0.018, C("insulation"), 0.86);
  for (const y of [G + 0.32, G + 0.79]) {
    box(acS - 0.56, 0.024, y, 0.058, 0.052, 0.016, C("grimeMetal"), { radius: 0.004 });
  }
  // 6. Hero clutter: a red plastic chair by the boards, cardboard by the door.
  {
    const cs = (door1 + 0.25 + 0) + 0.55, cd = 0.82, yaw = 0.45, pl = C("plastic");
    const seatY = G + 0.43;
    const local = (x: number, z: number): [number, number] => [cs + x * Math.cos(yaw) + z * Math.sin(yaw), cd - x * Math.sin(yaw) + z * Math.cos(yaw)];
    const [ss, sd] = local(0, 0.01);
    box(ss, sd, seatY, 0.45, 0.03, 0.42, pl, { yaw, bend: -0.012 });
    box(ss, sd, seatY - 0.035, 0.42, 0.04, 0.4, pl, { radius: 0.012, yaw, tone: 0.7 }); // the seat's skirt
    const [bs, bd] = local(0, -0.23);
    box(bs, bd, seatY + 0.21, 0.43, 0.46, 0.028, [pl, pl, pl, pl, C("plasticBack"), pl], { yaw, pitch: -0.2, bend: -0.06, arch: 0.035 });
    const P3 = (x: number, z: number, y: number) => { const [s2, d2] = local(x, z); return at(s2, d2, y); };
    for (const [lx, lz] of [[-0.2, 0.17], [0.2, 0.17], [-0.2, -0.18], [0.2, -0.18]]) {
      const foot = P3(lx * 1.18, lz * 1.18, G + 0.005);
      cylinder(foot, P3(lx, lz, seatY - 0.03), 0.026, pl, 0.9, 0.017);
      const shadow = new THREE.PlaneGeometry(0.16, 0.12);
      shadow.rotateX(-Math.PI / 2).translate(foot.x, G + 0.007, foot.z);
      sink.blobs.push(shadow);
    }
    for (const lx of [-0.225, 0.225]) { // arms: one smooth arc from mid-back down onto the front leg
      const arc = (t: number) => P3(lx * (1 + 0.04 * Math.sin(Math.PI * t)), -0.2 + 0.37 * t, seatY + 0.22 - 0.23 * t * t + 0.05 * Math.sin(Math.PI * t));
      for (let i = 0; i < 6; i++) cylinder(arc(i / 6), arc((i + 1) / 6), 0.017, pl);
    }
  }
  quad(door0 - 0.3, 0.75, G + 0.012, 0.62, 0.42, C("cardboard"), "up", 0.85, 0.3);
  quad(door0 - 0.05, 0.62, G + 0.016, 0.5, 0.36, C("cardboard", [0, 0, 1, 1]), "up", 0.75, -0.5);
  box(door0 - 0.55, 0.3, G + 0.16, 0.4, 0.3, 0.32, C("cardboard"), { radius: 0.005, yaw: 0.25, tone: 0.85 });
  for (const [fs, fd, w, d, pitch, yaw] of [[-0.55, 0.47, 0.38, 0.14, 0.9, 0.25], [-0.55, 0.13, 0.38, 0.14, -0.9, 0.25], [-0.74, 0.3, 0.14, 0.3, 0, 0.25 + 0.7], [-0.36, 0.3, 0.14, 0.3, 0, 0.25 - 0.7]] as const)
    box(door0 + fs, fd, G + 0.33, w, 0.005, d, C("cardboard"), { yaw, pitch, tone: 0.8 }); // open flaps

  // Contact shadows and drip stains on the wall, kept in the courtyard's existing shadow batch.
  for (const [s, y, w, h, depth] of [[acS, G + 0.85, 1.35, 1.75, 0.003], [pipeS, 8.6, 0.32, 2.9, 0.003],
    [upperS, 10.89, 0.24, 1.14, 0.076],
    [boxS, 9.52, 0.55, 0.62, 0.003], [giS, 8.6, 0.2, 2.8, 0.003], [(win0 + win1) / 2, sill - 0.06, 1.44, 0.35, 0.019]] as const) {
    const g = new THREE.PlaneGeometry(w, h); g.applyQuaternion(turn);
    const c = at(s, depth, y); g.translate(c.x, c.y, c.z); sink.blobs.push(g);
  }
  for (const [s, d, rad] of [[door0 - 0.05, 0.5, 0.12], [door1 + 0.3, 0.52, 0.13], [3.3, 0.3, 0.16]] as const) {
    const g = new THREE.PlaneGeometry(rad * 2, rad * 1.4); g.rotateX(-Math.PI / 2); g.applyQuaternion(turn);
    const c = at(s, d, G + 0.004); g.translate(c.x, c.y, c.z); sink.blobs.push(g);
  }
  // Contact shadows under the props (the blob family).
  for (const [s, d, rad] of [[acS, 0.3, 0.55], [(door1 + 0.8), 0.82, 0.42], [door0 - 0.55, 0.3, 0.3]] as const) {
    const g = new THREE.PlaneGeometry(rad * 2, rad * 2); g.rotateX(-Math.PI / 2);
    const c = at(s, d, G + 0.004); g.translate(c.x, c.y, c.z); sink.blobs.push(g);
  }

  // Merge: the opaque kit (early-Z stays on) and the alpha cut-outs (litter), sharing the atlas.
  const mergeAll = (list: THREE.BufferGeometry[]) => {
    const merged = new THREE.BufferGeometry();
    const P: number[] = [], Nn: number[] = [], U: number[] = [], Cc: number[] = [];
    for (const g of list) {
      P.push(...g.getAttribute("position").array); Nn.push(...g.getAttribute("normal").array); U.push(...g.getAttribute("uv").array); Cc.push(...g.getAttribute("color").array);
      g.dispose();
    }
    merged.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    merged.setAttribute("normal", new THREE.Float32BufferAttribute(Nn, 3));
    merged.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    merged.setAttribute("color", new THREE.Float32BufferAttribute(Cc, 3));
    merged.computeBoundingSphere();
    return merged;
  };
  const material = (alphaTest: number, key: string) => {
    const m = new THREE.MeshStandardMaterial({
      map: kit.map, normalMap: kit.normal, normalScale: new THREE.Vector2(1, 1), aoMap: kit.orm, aoMapIntensity: 1,
      roughnessMap: kit.orm, metalnessMap: kit.orm, roughness: 1, metalness: 1, vertexColors: true, alphaTest, envMapIntensity: 0.55,
    });
    m.name = "Facade kit";
    // Fill matched to the baked wall behind it (the wall base reads ~0.08 linear; tiles are ~0.75 albedo), so the kit
    // sits in the same light as the plaster instead of going black outside the lamp pools.
    const wallOrigin = at(0, 0, G);
    m.onBeforeCompile = shader => {
      sink.fidelity.patchProp(shader, null, 0.06);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vFacadeKitPosition;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvFacadeKitPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vFacadeKitPosition;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec3 foot = vFacadeKitPosition;
          float aboveGround = foot.y - ${G.toFixed(3)};
          float runoff = 0.63 + 0.22 * sin(foot.z * 9.3 + sin(foot.x * 5.8)) + 0.15 * sin(foot.z * 28.1 + foot.x * 6.3);
          float saltLine = 0.12 + 0.22 * runoff * runoff;
          float dampness = 1.0 - smoothstep(0.026, saltLine, aboveGround);
          float residue = (1.0 - smoothstep(0.003, 0.024, abs(aboveGround - saltLine * 0.8))) * runoff;
          vec2 delta = foot.xz - vec2(${wallOrigin.x.toFixed(4)}, ${wallOrigin.z.toFixed(4)});
          float along = dot(delta, vec2(${r.x.toFixed(4)}, ${r.z.toFixed(4)}));
          float depth = dot(delta, vec2(${f.x.toFixed(4)}, ${f.z.toFixed(4)}));
          float tile = abs(fract(along * 10.0 + 0.5) - 0.5);
          float wicking = 1.0 - smoothstep(0.07, 0.30, tile + 0.06 * sin(aboveGround * 54.0));
          float course = runoff * (1.0 - smoothstep(0.145, 0.46, aboveGround));
          float skirt = (1.0 - smoothstep(0.09, 0.21, abs(depth))) * smoothstep(0.10, 0.16, aboveGround);
          float soiling = skirt * max(0.85 * course, wicking * course * 1.4);
          dampness = max(dampness, soiling);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.61, 0.55, 0.43), dampness);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.41, 0.32), residue * 0.095);
        `)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.45, dampness * 0.35);");
    };
    m.customProgramCacheKey = () => sink.fidelity.propKey(null, 0.06) + key + `-damp-${G}`;
    return m;
  };
  const solid = mergeAll(parts), cutGeometry = mergeAll(cut);
  const solidMaterial = material(0, "-facade-kit"), cutMaterial = material(0.5, "-facade-kit-cut");
  const mesh = new THREE.Mesh(solid, solidMaterial);
  mesh.name = "Facade kit (accommodation)";
  mesh.add(Object.assign(new THREE.Mesh(cutGeometry, cutMaterial), { name: "Facade kit cut-outs" }));
  return { mesh, atlas: kit, dispose() { solid.dispose(); cutGeometry.dispose(); solidMaterial.dispose(); cutMaterial.dispose(); kit.map.dispose(); kit.normal.dispose(); kit.orm.dispose(); } };
}

/** Street-level construction in the existing route coordinates. The plaza and approach each share two draws
 * and use the accommodation atlas, including its corresponding normal and roughness maps. */
export function mountStreetFrontages(sink: DressingSink, atlas: Kit) {
  const lane = new THREE.Group(), plaza = new THREE.Group();
  lane.name = "Market and gate frontage";
  plaza.name = "Courtyard frontage";
  const parts = {
    lane: { solid: [] as THREE.BufferGeometry[], litter: [] as THREE.BufferGeometry[] },
    plaza: { solid: [] as THREE.BufferGeometry[], litter: [] as THREE.BufferGeometry[] },
  };
  const textures = atlas.region;
  const concrete = textures("concreteFront"), streetMetal = textures("grimeMetal");
  const up = new THREE.Vector3(0, 1, 0);

  for (const site of streetFrontages) {
    const group = site.lane ? parts.lane : parts.plaza;
    const normal = new THREE.Vector3(site.facing[0], 0, site.facing[1]).normalize();
    const across = new THREE.Vector3(normal.z, 0, -normal.x);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const at = (s: number, d: number, y: number) => new THREE.Vector3(site.centre[0], y, site.centre[1])
      .addScaledVector(across, s).addScaledVector(normal, d);
    const grade = (s: number, d: number) => streetGrade(at(s, d, 0).z);
    const finish = (g: THREE.BufferGeometry, tone: number, target = group.solid) => {
      g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(tone), 3));
      if (g.index) {
        target.push(g.toNonIndexed());
        g.dispose();
      } else target.push(g);
    };
    const surfaceUv = (g: THREE.BufferGeometry, region: Region) => {
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, region[0] + uv.getX(i) * (region[2] - region[0]), region[1] + uv.getY(i) * (region[3] - region[1]));
    };
    const box = (s: number, d: number, y: number, w: number, h: number, depth: number, region: Region,
      tone: number, front = region, tilt = 0, followGrade = false) => {
      const g = new THREE.BoxGeometry(w, h, depth);
      faceUv(g, [w, h, depth], [region, region, region, region, front, region]);
      g.rotateX(tilt).applyQuaternion(rotation);
      const origin = at(s, d, y);
      g.translate(origin.x, origin.y, origin.z);
      if (followGrade && site.lane) {
        const position = g.getAttribute("position");
        for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) + streetGrade(position.getZ(i)) - streetGrade(origin.z));
        g.computeVertexNormals();
      }
      finish(g, tone);
    };
    const rod = (a: THREE.Vector3, b: THREE.Vector3, radius: number, region: Region, tone: number) => {
      const dir = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(radius, radius, dir.length(), 9, 1);
      surfaceUv(g, region);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
      const mid = a.clone().lerp(b, 0.5);
      g.translate(mid.x, mid.y, mid.z);
      finish(g, tone);
    };

    for (const [start, end, height] of site.tileRuns) {
      const scale = site.tileScale ?? 1;
      const tileDepth = site.tileDepth ?? 0;
      const step = 0.82 * scale;
      for (let s = start; s < end - 0.035; s += step) {
        const w = Math.min(step, end - s), centre = s + w / 2, base = grade(centre, 0);
        const tone = 0.77 + 0.15 * Math.abs(Math.sin(s * 7.1));
        const u = s / scale - Math.floor(s / scale * 10) / 10;
        box(centre, tileDepth + 0.055, base + 0.045, w - 0.012, 0.13, 0.11, concrete, tone, concrete, 0, true);
        for (let y = 0.11; y < height - 0.016; y += scale) {
          const tileHeight = Math.min(scale, height - y);
          box(centre, tileDepth + 0.0035, base + y + tileHeight / 2, w, tileHeight, 0.009, concrete, tone,
            textures("tiles", [u, 1 - tileHeight / scale, u + w / scale, 1]), 0, true);
        }
        // Past-event posters are pasted straight over the tiles, so the trim stays flush behind the paper.
        const capDepth = site.name === "events" ? -0.012 : 0.014;
        box(centre, tileDepth + capDepth, base + height, w - 0.011, 0.023, 0.035, concrete, tone * 0.85, concrete, 0, true);
      }
    }

    for (const s of site.drains) {
      const d = site.name.startsWith("market") ? 0.52 : 0.36, base = grade(s, d);
      box(s, d, base + 0.004, 0.47, 0.02, 0.20, concrete, 0.57, concrete, 0, true);
      box(s, d, base + 0.014, 0.424, 0.013, 0.166, streetMetal, 0.48, streetMetal, 0, true);
      for (let i = -4; i <= 4; i++) {
        box(s + i * 0.043, d, base + 0.022, 0.014, 0.007, 0.157, streetMetal, 0.72, streetMetal, 0, true);
      }
      // Foil, paper and caps accumulate at different ends of the drains.
      for (let i = 0; i < 2; i++) {
        const cell = (Math.round(Math.abs(s * 11)) + i * 3) % 6;
        const scrap = new THREE.PlaneGeometry(0.11 + 0.03 * i, 0.065);
        surfaceUv(scrap, textures("litter", [cell / 6, 0, (cell + 1) / 6, 1]));
        scrap.rotateZ(s + i * 1.8).rotateX(-Math.PI / 2);
        const point = at(s + (i ? -0.29 : 0.25), d + 0.105, grade(s, d) + 0.016);
        scrap.translate(point.x, point.y, point.z);
        finish(scrap, 0.82, group.litter);
      }
    }

    const mountDepth = site.serviceMountDepth ?? 0;
    for (const [s, y] of site.pipes ?? []) {
      const base = grade(s, 0.15);
      rod(at(s, mountDepth + 0.125, y), at(s, mountDepth + 0.125, base + 0.25), 0.045, streetMetal, 0.82);
      rod(at(s, mountDepth + 0.125, base + 0.25), at(s, mountDepth + 0.28, base + 0.13), 0.044, streetMetal, 0.71);
      for (const t of [base + 0.53, base + (y - base) * 0.61, y - 0.13]) {
        box(s, mountDepth + 0.034, t, 0.16, 0.064, 0.077, streetMetal, 0.71);
        rod(at(s, mountDepth + 0.125, t - 0.033), at(s, mountDepth + 0.125, t + 0.033), 0.057, streetMetal, 0.9);
      }
    }
    for (const [s, y] of site.serviceBoxes ?? []) {
      const base = grade(s, 0.1), keepContact = site.name === "contact";
      const cover = keepContact ? textures("grimeMetal", [0.12, 0.2, 0.74, 0.78]) : textures("meterFace");
      const width = keepContact ? 0.315 : 0.375, height = keepContact ? 0.43 : 0.49;
      const cables = keepContact ? [-0.08, 0.025] : [-0.11, -0.05, 0.025, 0.086];
      box(s, mountDepth + 0.049, y, width, height, 0.109, streetMetal, 0.74);
      box(s, mountDepth + 0.113, y, width - 0.011, height - 0.019, 0.018, streetMetal, 1.10, cover);
      box(s + 0.106, mountDepth + 0.128, y - 0.015, 0.041, 0.085, 0.025, streetMetal, 0.62);
      rod(at(s - 0.082, mountDepth + 0.065, y + 0.2), at(s - 0.082, mountDepth + 0.065, y + 0.56), 0.013, streetMetal, 0.68);
      for (const offset of cables) {
        const radius = keepContact ? 0.011 : 0.017;
        rod(at(s + offset, mountDepth + 0.09, y - 0.2), at(s + offset - 0.06, mountDepth + 0.068, y - 0.42), radius, streetMetal, 0.55);
        rod(at(s + offset - 0.06, mountDepth + 0.068, y - 0.42),
          at(s + offset - 0.06, mountDepth + 0.068, base + 0.16), radius, streetMetal, 0.58);
      }
      if (!keepContact) {
        for (const level of [base + 0.27, base + (y - base) * 0.46, y - 0.47]) {
          box(s - 0.072, mountDepth + 0.072, level, 0.264, 0.047, 0.05, streetMetal, 0.75);
          for (const side of [-1, 1]) {
            rod(at(s - 0.072 + side * 0.102, mountDepth + 0.094, level),
              at(s - 0.072 + side * 0.102, mountDepth + 0.111, level), 0.014, streetMetal, 0.82);
          }
        }
      }
    }
    if (site.canopy) {
      const [a, b, y, depth] = site.canopy;
      const width = b - a;
      if (site.name === "contact") {
        box((a + b) / 2, depth / 2, y - 0.047, width, 0.034, depth, streetMetal, 0.69, streetMetal, 0.135);
        for (let s = a + 0.035; s < b - 0.025; s += 0.083) {
          box(s, depth / 2, y - 0.022, 0.028, 0.024, depth, streetMetal, 0.71 + Math.abs(Math.sin(s * 5.4)) * 0.19, streetMetal, 0.135);
        }
        box((a + b) / 2, depth - 0.025, y - 0.11, width, 0.06, 0.042, streetMetal, 0.73);
        for (const s of [a + 0.18, b - 0.18]) rod(at(s, 0.045, y - 0.36), at(s, depth - 0.064, y - 0.092), 0.019, streetMetal, 0.74);
      } else {
        const drop = depth * 0.193, bays = Math.ceil(width / 1.16);
        for (let i = 0; i < bays; i++) {
          const bay = width / bays + 0.021, centre = a + (width / bays) * (i + 0.5);
          const waveCount = Math.round(bay / 0.091);
          for (const top of [false, true]) {
            const sheet = new THREE.PlaneGeometry(bay, depth, waveCount * 5, 2);
            const position = sheet.getAttribute("position");
            for (let k = 0; k < position.count; k++) {
              const x = position.getX(k), d = position.getY(k) + depth / 2;
              const wave = 0.026 * Math.cos((x / bay + 0.5) * waveCount * 2 * Math.PI);
              const overhang = d / depth;
              const bentLip = Math.exp(-((x / bay - 0.34) ** 2) * 110) * (i % 3 === 1 ? 0.084 : 0.016);
              const centreY = y - drop * overhang + wave + (top ? 0.009 : 0)
                - overhang ** 2 * (bentLip + 0.037 * Math.sin(i * 2.83));
              const p = at(centre + x, d, centreY);
              position.setXYZ(k, p.x, p.y, p.z);
            }
            if (top && sheet.index) {
              for (let k = 0; k < sheet.index.count; k += 3) {
                const b = sheet.index.getX(k + 1);
                sheet.index.setX(k + 1, sheet.index.getX(k + 2));
                sheet.index.setX(k + 2, b);
              }
            }
            sheet.computeVertexNormals();
            surfaceUv(sheet, streetMetal);
            finish(sheet, 0.91 + 0.14 * Math.cos(i * 3.7));
          }
          box(centre, depth - 0.09, y - drop - 0.036, bay, 0.031, 0.036, streetMetal, 0.75);
        }
        const supports = [a + 0.36, a + width * 0.32, a + width * 0.70, b - 0.40];
        for (const s of supports) {
          rod(at(s, 0.045, y - drop - 0.25), at(s, depth - 0.135, y - drop - 0.045), 0.025, streetMetal, 0.76);
        }
      }
    }
    const condensers = site.condenser ? [[...site.condenser, 0] as const, ...(site.upperCondensers ?? [])] : [];
    for (const [s, y, back] of condensers) {
      box(s, back + 0.2, y, 0.66, 0.48, 0.31, textures("acSide"), 0.85, textures("acFront"));
      for (const side of [-0.23, 0.23]) {
        rod(at(s + side, back + 0.02, y - 0.25), at(s + side, back + 0.35, y - 0.25), 0.019, streetMetal, 0.78);
        rod(at(s + side, back + 0.05, y - 0.43), at(s + side, back + 0.31, y - 0.25), 0.014, streetMetal, 0.72);
      }
      rod(at(s + 0.32, back + 0.17, y), at(s + 0.43, back + 0.1, y - 0.19), 0.019, textures("insulation"), 0.83);
      rod(at(s + 0.43, back + 0.1, y - 0.19), at(s + 0.43, back + 0.1, back ? y - 0.65 : grade(s, 0.1) + 0.18), 0.017, textures("insulation"), 0.78);
    }
    if (site.name === "events" || site.name === "team" || site.name === "contact") {
      // The curb catches loose packaging in small, irregular pockets. Keep it clear of the walk line.
      const clusters = site.name === "contact" ? [[-2.31, 0.83], [2.59, 0.81]]
        : site.name === "events" ? [[-3.72, 0.91], [2.98, 0.89]] : [[-4.54, 0.91], [4.84, 0.89]];
      for (const [along, depth] of clusters) {
        for (let piece = 0; piece < 6; piece++) {
          const seed = piece * 4.37 + along * 7.19;
          const width = 0.08 + 0.15 * (0.5 + Math.sin(seed) * 0.5);
          const length = width * (0.68 + Math.abs(Math.cos(seed * 0.8)) * 0.69);
          const sheet = new THREE.PlaneGeometry(width, length, 2, 2);
          const positions = sheet.getAttribute("position");
          const albedo = piece % 3 ? textures("cardboard") : textures("litter", [0.5, 0, 2 / 3, 1]);
          surfaceUv(sheet, albedo);
          for (let i = 0; i < positions.count; i++) {
            const u = positions.getX(i), v = positions.getY(i);
            const curl = Math.max(0, u / width + v / length - 0.26);
            positions.setZ(i, curl * (0.018 + 0.036 * Math.abs(Math.cos(seed))));
            positions.setX(i, u * (0.91 + 0.11 * Math.sin(i * 2.4 + seed)));
          }
          sheet.computeVertexNormals();
          sheet.rotateZ(seed).rotateX(-Math.PI / 2);
          const s = along + 0.23 * Math.cos(seed), d = depth + 0.18 * Math.sin(seed * 1.47);
          const point = at(s, d, grade(s, d) + 0.022 + piece * 0.0015);
          sheet.translate(point.x, point.y, point.z);
          finish(sheet, 0.65 + 0.24 * Math.abs(Math.sin(seed)), piece % 3 ? group.solid : group.litter);
        }
      }
    }
    if (site.name === "events" || site.name === "team") {
      // A salvaged corrugated panel and crushed cartons sit behind the walking curb.
      const s = site.name === "events" ? -2.96 : -3.79;
      const depth = site.name === "events" ? 0.59 : 0.46;
      box(s, depth, 7.65, 0.59, 0.90, 0.022, streetMetal, 0.78, streetMetal, -0.28);
      for (let i = -4; i <= 4; i++) {
        box(s + i * 0.061, depth + 0.019, 7.65, 0.018, 0.90, 0.021, streetMetal,
          0.79 + 0.09 * Math.cos(i * 6.7), streetMetal, -0.28);
      }
      for (const [offset, d, y, angle] of [[0.54, depth + 0.12, 7.21, 0.14], [0.76, depth + 0.18, 7.23, -0.18],
        [-0.36, depth + 0.13, 7.22, 0.07]] as const) {
        const piece = new THREE.PlaneGeometry(0.36, 0.28);
        surfaceUv(piece, textures("cardboard"));
        piece.rotateZ(angle).rotateX(-Math.PI / 2);
        const centre = at(s + offset, d, y);
        piece.translate(centre.x, centre.y, centre.z);
        finish(piece, 0.73 + offset * 0.11);
      }
      const bags = site.name === "events"
        ? [[-3.91, 0.75, 0.38, 0.76], [3.27, 0.68, 0.31, 0.63], [3.63, 0.80, 0.48, 0.60]] as const
        : [[-3.99, 0.83, 0.41, 0.64], [-4.30, 0.74, 0.28, 0.55]] as const;
      for (const [s, d, size, tone] of bags) {
        const bag = new THREE.SphereGeometry(0.5, 13, 9);
        const vertices = bag.getAttribute("position");
        for (let i = 0; i < vertices.count; i++) {
          const vx = vertices.getX(i), vy = vertices.getY(i), vz = vertices.getZ(i);
          const crumple = 1 + 0.14 * Math.sin(vx * 31 + vz * 19) * Math.cos(vy * 23) + 0.08 * Math.sin(vz * 53 - vy * 17);
          const pad = Math.max(-0.36, vy) + 0.38;
          const taper = 1 - 0.41 * Math.max(0, vy) / 0.5;
          vertices.setXYZ(i, vx * crumple * taper, pad * crumple, vz * crumple * taper);
        }
        bag.scale(size * 1.08, size * 0.82, size * 0.81);
        bag.computeVertexNormals();
        surfaceUv(bag, textures("insulation"));
        const ground = at(s, d, grade(s, d) + 0.075);
        bag.translate(ground.x, ground.y, ground.z);
        finish(bag, tone + 0.34);
        const seam = at(s + 0.018, d + 0.012, ground.y + size * 0.71);
        rod(seam, seam.clone().add(new THREE.Vector3(0.028, 0.029, 0.013)), 0.018, textures("insulation"), tone + 0.38);
      }
      if (site.name === "events") {
        for (const s of [-3.50, 3.52]) {
          const stepTop = textures("concreteTop");
          box(s, 0.25, 7.332, 0.96, 0.21, 0.47, stepTop, 0.74, concrete);
          box(s + 0.036, 0.51, 7.285, 1.00, 0.15, 0.29, stepTop, 0.59, concrete);
          box(s - 0.03, 0.645, 7.297, 0.83, 0.044, 0.062, concrete, 0.47);
          box(s + 0.30, 0.662, 7.304, 0.11, 0.037, 0.071, concrete, 0.58);
        }
        // Small scraps collect at the curb and in the lee of the drum, outside the doorway paths.
        const scraps = [[-3.08, 0.92, 0.38, 5], [-2.77, 0.98, 0.17, 2], [-2.54, 1.02, 0.09, 3],
          [1.82, 0.79, 0.24, 1], [2.91, 0.75, 0.16, 2], [3.20, 1.02, 0.08, 4]] as const;
        for (const [s, d, size, cell] of scraps) {
          const scrap = new THREE.PlaneGeometry(size, size * 0.72);
          surfaceUv(scrap, textures("litter", [cell / 6, 0, (cell + 1) / 6, 1]));
          scrap.rotateZ(s * 1.9).rotateX(-Math.PI / 2);
          const centre = at(s, d, grade(s, d) + 0.034);
          scrap.translate(centre.x, centre.y, centre.z);
          finish(scrap, 0.60, group.litter);
        }
      }
    }
  }

  const resources: { dispose(): void }[] = [];
  for (const [root, source] of [[lane, parts.lane], [plaza, parts.plaza]] as const) {
    for (const [geometries, alphaTest] of [[source.solid, 0], [source.litter, 0.5]] as const) {
      if (!geometries.length) continue;
      const geometry = mergeGeometries(geometries);
      geometries.forEach(g => g.dispose());
      if (!geometry) throw new Error("Could not merge street frontage geometry");
      const material = new THREE.MeshStandardMaterial({
        map: atlas.map, normalMap: atlas.normal, aoMap: atlas.orm, roughnessMap: atlas.orm,
        roughness: 1, metalness: 0.13, envMapIntensity: 0.6, vertexColors: true, alphaTest,
      });
      material.onBeforeCompile = shader => {
        sink.fidelity.patchProp(shader, null, 0.061);
        const surfaceNoise = sink.fidelity.surfaces?.detail;
        if (root !== plaza || alphaTest || !surfaceNoise) return;
        shader.uniforms.breezeFacadePores = { value: surfaceNoise };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vFrontage;\nvarying float vFrontageUp;")
          .replace("#include <project_vertex>", `#include <project_vertex>
            vFrontage = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vFrontageUp = abs(normalize(mat3(modelMatrix) * objectNormal).y);`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
            varying vec3 vFrontage;
            varying float vFrontageUp;
            uniform sampler2D breezeFacadePores;
            ${contactPlaneCode()}`)
          .replace("#include <color_fragment>", `#include <color_fragment>
            float dirt = 0.0, ceramicGlaze = 0.0, glazeTexture = 0.5, glazeLoss = 0.0;
            if (vFrontageUp < 0.55 && vFrontage.y > 7.18 && vFrontage.y < 8.08) {
              vec2 contact = breezeContactPlane(vFrontage);
              bool isContact = abs(contact.x) < 2.53 && abs(contact.y) < 0.24 && vFrontage.x > 14.0 && vFrontage.z > -23.0;
              bool isEvents = abs(vFrontage.z + 30.98) < 4.5 && abs(vFrontage.x + 15.85) < 0.16;
              bool isTeam = abs(vFrontage.z + 31.445) < 5.65 && abs(vFrontage.x - 15.11) < 0.18;
              if (isContact || isEvents || isTeam) {
                float u = isContact ? contact.x : vFrontage.z;
                float height = vFrontage.y - 7.20;
                vec4 waterPaths = texture2D(breezeFacadePores, vec2(u * 8.15, height * 0.84) + vec2(0.27, 0.53));
                vec4 dampStains = texture2D(breezeFacadePores, vec2(u * 1.08, height * 2.37) + vec2(0.11, 0.33));
                vec4 glazePores = texture2D(breezeFacadePores, vec2(u, height) * 4.47 + vec2(0.86, 0.4));
                vec2 tile = vec2(u, height) / (isContact ? 0.065 : 0.08);
                vec2 tileId = floor(tile);
                float chipSeed = fract(sin(dot(tileId, vec2(43.157, 67.549))) * 2457.81);
                vec2 chipUv = fract(tile) - vec2(0.86, 0.19);
                float damaged = step(0.891, chipSeed) * (1.0 - smoothstep(0.14, 0.31, length(chipUv) + glazePores.r * 0.09));
                glazeLoss = damaged * smoothstep(0.11, 0.24, height);
                glazeTexture = glazePores.b - glazeLoss * 0.57;
                float narrow = sin(u * 66.2 + waterPaths.r * 2.4 + sin(height * 8.0 + u * 4.0) * 0.6);
                float irregular = 0.55 + 0.31 * sin(u * 37.1 + 0.3) + 0.14 * sin(u * 82.1);
                float drips = smoothstep(0.13, 0.91, narrow) * smoothstep(0.16, 0.42, irregular);
                float foot = 1.0 - smoothstep(0.075, 0.36 + 0.19 * irregular, height);
                float underside = isContact ? smoothstep(0.53, 0.72, height) * 0.59 : 0.0;
                float stem = smoothstep(0.26, 0.83, waterPaths.b * 1.39 - 0.22);
                float pooling = smoothstep(0.29, 0.74, dampStains.g * 0.69 + waterPaths.a * 0.23);
                if (isContact) {
                  drips *= 0.23 + 0.8 * dampStains.r;
                  pooling = max(pooling, 0.38 * smoothstep(1.12, 2.53, abs(u)));
                }
                float wick = stem * pooling * smoothstep(0.18, 0.62, irregular) *
                  (1.0 - smoothstep(0.15, 0.27 + 0.40 * pooling * irregular, height));
                float intrusion = (1.0 - smoothstep(0.09, 0.41 + 0.19 * pooling, height)) *
                  smoothstep(-0.13, 0.82, sin(u * 15.2) * 0.73 + sin(u * 28.0 + height * 8.5) * 0.27);
                float saltLine = smoothstep(0.07, 0.59, pooling) * smoothstep(0.15, 0.19, height) *
                  (1.0 - smoothstep(0.20, 0.40, height)) * (0.23 + irregular * 0.62);
                dirt = clamp(foot * (0.39 + 0.53 * pooling + 0.51 * drips) + wick * 0.92 +
                  drips * irregular * 0.31 + intrusion * 0.47 + underside, 0.0, 0.95);
                float nearTile = 1.0 - smoothstep(1.9, 4.8, length(vViewPosition));
                float tileGrain = (glazePores.r - 0.56) * (isEvents ? 0.87 : 0.50);
                diffuseColor.rgb *= mix(vec3(1.0), vec3(0.19, 0.211, 0.14), dirt);
                diffuseColor.rgb *= 1.0 + tileGrain * nearTile;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.128, 0.087) * (0.65 + 0.55 * waterPaths.r), glazeLoss * 0.82);
                diffuseColor.rgb += vec3(0.023, 0.020, 0.014) * saltLine;
                ceramicGlaze = smoothstep(0.13, 0.23, height) * (1.0 - dirt) * smoothstep(0.17, 0.65, irregular);
              }
            }`)
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, 0.27, ceramicGlaze * 0.72);
            roughnessFactor = mix(roughnessFactor, 0.92, max(dirt * 0.64, glazeLoss * 0.83));`)
          .replace("#include <normal_fragment_maps>", `
            float tileRelief = 1.0 + 1.08 * ceramicGlaze + 0.57 * dirt;
            #include <normal_fragment_maps>
            normal = normalize(mix(nonPerturbedNormal, normal, tileRelief) -
              vec3(dFdx(glazeTexture), dFdy(glazeTexture), 0.0) * 0.84);`);
      };
      material.customProgramCacheKey = () => sink.fidelity.propKey(null, 0.061) +
        (root === plaza && !alphaTest && sink.fidelity.surfaces ? "-street-frontages-plaza-finish" : "-street-frontages");
      root.add(new THREE.Mesh(geometry, material));
      resources.push(geometry, material);
    }
    sink.plaza.add(root);
  }
  return {
    update(camera: THREE.Camera) {
      // Both sides may be visible during the short approach through the gate.
      lane.visible = camera.position.z > -21;
      plaza.visible = camera.position.z < -11.5;
    },
    dispose() {
      lane.removeFromParent(); plaza.removeFromParent();
      resources.forEach(resource => resource.dispose());
    },
  };
}
