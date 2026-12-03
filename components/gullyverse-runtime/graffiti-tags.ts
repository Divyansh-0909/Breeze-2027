import type { Region } from "./dressing-textures";

/**
 * Cluttered, hand-sprayed graffiti (user request, 28 Nov, with a reference photo of a rooftop wall): not single tidy
 * tags but whole patches of wall built up the way a real one is — old faded tags underneath, a big outlined throw-up,
 * bold black handstyle tags on top, scribbled-out names, filled skulls, a screaming ghost, bows, outlined handprints,
 * stars, ":)" faces, drips and spatter, everything overlapping. Content: fest-appropriate words only.
 *
 * Paint looks like aerosol because every stroke is laid down with a round spray brush: dabs of a soft-edged core sprite
 * along a wobbly path, a wider low-alpha mist around it, spatter beside it, and drips where the can lingered. Each
 * element is painted on a scratch canvas, worn (specks punched out so the plaster shows), then composited.
 *
 * Six patches fill a 1 × 2 block (S × 2S) of the wall-decal atlas (dressing-textures.ts), so they join the existing
 * decal meshes and cost no draw call; zone-dressing.ts lays them over walls.
 */

type P = [number, number];
/** Letter skeletons in a 0.6-wide, 1-tall box (y down): hand-authored, never font glyphs. */
const GLYPHS: Record<string, P[][]> = {
  A: [[[0, 1], [0.3, 0], [0.6, 1]], [[0.12, 0.62], [0.5, 0.6]]],
  B: [[[0.05, 1], [0.05, 0], [0.4, 0.02], [0.53, 0.14], [0.48, 0.36], [0.3, 0.47], [0.05, 0.47]],
    [[0.3, 0.47], [0.52, 0.58], [0.58, 0.78], [0.48, 0.95], [0.05, 1]]],
  C: [[[0.58, 0.12], [0.42, 0], [0.18, 0.04], [0.03, 0.3], [0.03, 0.7], [0.18, 0.96], [0.42, 1], [0.58, 0.88]]],
  D: [[[0.05, 1], [0.05, 0], [0.32, 0.03], [0.55, 0.28], [0.56, 0.7], [0.34, 0.97], [0.05, 1]]],
  E: [[[0.58, 0], [0.05, 0.02], [0.05, 1], [0.58, 0.98]], [[0.05, 0.5], [0.45, 0.48]]],
  G: [[[0.58, 0.14], [0.42, 0], [0.16, 0.05], [0.02, 0.35], [0.04, 0.72], [0.2, 0.97], [0.45, 0.98], [0.6, 0.82], [0.6, 0.56], [0.36, 0.56]]],
  H: [[[0.04, 0], [0.04, 1]], [[0.56, 0], [0.56, 1]], [[0.04, 0.5], [0.56, 0.48]]],
  I: [[[0.15, 0], [0.15, 1]]],
  K: [[[0.05, 0], [0.05, 1]], [[0.55, 0], [0.05, 0.58]], [[0.2, 0.45], [0.58, 1]]],
  L: [[[0.05, 0], [0.05, 1], [0.55, 0.98]]],
  M: [[[0.02, 1], [0.08, 0], [0.36, 0.62], [0.64, 0], [0.7, 1]]],
  N: [[[0.04, 1], [0.04, 0], [0.56, 1], [0.56, 0]]],
  O: [[[0.3, 0], [0.08, 0.12], [0.02, 0.5], [0.1, 0.88], [0.3, 1], [0.5, 0.88], [0.58, 0.5], [0.52, 0.12], [0.3, 0], [0.18, 0.05]]],
  P: [[[0.05, 1], [0.05, 0], [0.42, 0.02], [0.56, 0.16], [0.52, 0.4], [0.36, 0.5], [0.05, 0.5]]],
  R: [[[0.05, 1], [0.05, 0], [0.42, 0.02], [0.56, 0.16], [0.52, 0.4], [0.36, 0.5], [0.05, 0.5]], [[0.3, 0.5], [0.58, 1]]],
  S: [[[0.56, 0.12], [0.4, 0], [0.16, 0.02], [0.04, 0.2], [0.14, 0.4], [0.44, 0.56], [0.58, 0.76], [0.46, 0.96], [0.2, 1], [0.02, 0.86]]],
  T: [[[0, 0], [0.6, 0.02]], [[0.3, 0.01], [0.3, 1]]],
  U: [[[0.04, 0], [0.04, 0.72], [0.16, 0.96], [0.42, 0.97], [0.56, 0.72], [0.56, 0]]],
  V: [[[0, 0], [0.3, 1], [0.6, 0]]],
  W: [[[0, 0], [0.15, 1], [0.33, 0.35], [0.51, 1], [0.66, 0]]],
  X: [[[0.02, 0], [0.58, 1]], [[0.58, 0], [0.02, 1]]],
  Y: [[[0, 0], [0.3, 0.5], [0.6, 0]], [[0.3, 0.5], [0.3, 1]]],
  Z: [[[0.02, 0], [0.58, 0], [0.02, 1], [0.6, 1]]],
  "2": [[[0.04, 0.2], [0.2, 0.02], [0.44, 0.02], [0.56, 0.2], [0.5, 0.42], [0.04, 1], [0.6, 1]]],
  "7": [[[0.02, 0], [0.58, 0], [0.22, 1]]],
};
const ADVANCE: Record<string, number> = { I: 0.36, M: 0.8, W: 0.78, " ": 0.38 };
const WORDS = ["GULLY", "VERSE", "BREEZE", "B27", "CYPHER", "BARS", "MIC CHECK", "KRAZZY", "BRUH", "RAW", "BEATBOX", "HIP HOP",
  "OKAYY", "GV", "DOPE", "YO", "BREEZE 27", "KRAZZY", "BRUHH", "GULLY VERSE"];

const INK = { black: [17, 16, 15], red: [118, 32, 26], blue: [44, 60, 92], chalk: [186, 180, 166], white: [204, 200, 188] } as const;
type Ink = keyof typeof INK;

/** The six patches in the S × 2S block (block units: S = 1024), and their aspect. */
const PATCH_RECTS = {
  wideA: [0, 0, 1024, 512], wideB: [0, 512, 1024, 512], strip: [0, 1024, 1024, 256],
  tall: [0, 1280, 384, 768], square: [384, 1280, 640, 512], band: [384, 1792, 640, 256],
} as const;
export type PatchId = keyof typeof PATCH_RECTS;
export type GraffitiPatches = Record<PatchId, { region: Region; aspect: number }>;

/**
 * Paints the six patches into the S × 2S block at y = `oy` of an atlas W × H (W = S); returns their regions.
 */
export function graffitiPatches(g: CanvasRenderingContext2D, oy: number, S: number, H: number): GraffitiPatches {
  const k = S / 1024; // block units → pixels
  let seed = 0x7a61;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];

  // Brush sprites per ink: a soft-edged core dab and a wide mist dab (radial gradients drawn once, stamped many times).
  const sprite = (ink: Ink, hard: number) => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const s = c.getContext("2d")!, [r, gg, b] = INK[ink];
    const grad = s.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `rgba(${r},${gg},${b},1)`); grad.addColorStop(hard, `rgba(${r},${gg},${b},0.9)`);
    grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    s.fillStyle = grad; s.fillRect(0, 0, 64, 64);
    return c;
  };
  const inks = Object.keys(INK) as Ink[];
  const core = Object.fromEntries(inks.map(i => [i, sprite(i, 0.55)])) as Record<Ink, HTMLCanvasElement>;
  const mist = Object.fromEntries(inks.map(i => [i, sprite(i, 0.05)])) as Record<Ink, HTMLCanvasElement>;

  // Each element is painted on a scratch canvas, worn, then composited onto the patch (keeps the layers honest).
  const scratch = document.createElement("canvas"); scratch.width = Math.ceil(1024 * k); scratch.height = Math.ceil(768 * k);
  const s = scratch.getContext("2d")!;
  let ox = 0, oy2 = 0; // scratch origin in patch pixels
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; // the element's bounds on the scratch canvas
  const grow = (x: number, y: number, r: number) => { bx0 = Math.min(bx0, x - r); by0 = Math.min(by0, y - r); bx1 = Math.max(bx1, x + r); by1 = Math.max(by1, y + r); };
  const begin = () => {
    s.setTransform(1, 0, 0, 1, 0, 0); s.globalAlpha = 1; s.globalCompositeOperation = "source-over";
    if (bx1 > bx0) s.clearRect(bx0 - 2, by0 - 2, bx1 - bx0 + 4, by1 - by0 + 4); else s.clearRect(0, 0, scratch.width, scratch.height);
    bx0 = by0 = Infinity; bx1 = by1 = -Infinity;
  };

  /** Subdivides and wobbles a path (hand shake), then smooths it. */
  const wobble = (pts: P[], amount: number): P[] => {
    const out: P[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.round(len / (amount * 6 + 1)));
      const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
      for (let j = 0; j < steps; j++) {
        const t = j / steps, w = gauss() * amount;
        out.push([ax + (bx - ax) * t + nx * w, ay + (by - ay) * t + ny * w]);
      }
    }
    out.push(pts[pts.length - 1]);
    // two rounds of Chaikin
    let p = out;
    for (let r = 0; r < 2; r++) {
      const nxt: P[] = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, ay] = p[i], [bx, by] = p[i + 1];
        nxt.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
      }
      nxt.push(p[p.length - 1]); p = nxt;
    }
    return p;
  };
  /** One aerosol stroke on the scratch canvas: mist, core dabs with wandering pressure, spatter, the odd drip. */
  const spray = (pts: P[], width: number, ink: Ink, opts: { drip?: number; mist?: number } = {}) => {
    if (pts.length < 2) return;
    const path = wobble(pts, width * 0.12);
    const step = Math.max(0.8, width * 0.22);
    let pressure = 0.85 + rand() * 0.15, carry = 0;
    for (const [x, y] of path) grow(x - ox, y - oy2, width * 2.2);
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i], [bx, by] = path[i + 1], len = Math.hypot(bx - ax, by - ay);
      let d = carry;
      for (; d < len; d += step) {
        const t = d / len, x = ax + (bx - ax) * t - ox, y = ay + (by - ay) * t - oy2;
        pressure = Math.min(1.15, Math.max(0.55, pressure + gauss() * 0.05));
        const mw = width * 2.3;
        s.globalAlpha = 0.013 * (opts.mist ?? 1); s.drawImage(mist[ink], x - mw / 2, y - mw / 2, mw, mw);
        const cw = width * pressure * 1.25;
        s.globalAlpha = 0.5; s.drawImage(core[ink], x - cw / 2, y - cw / 2, cw, cw);
        if (rand() < 0.12) { // spatter
          const sr = Math.max(0.6, width * 0.06 * (0.5 + rand())), sx = x + gauss() * width * 1.6, sy = y + gauss() * width * 1.6;
          s.globalAlpha = 0.5 + rand() * 0.4; s.drawImage(core[ink], sx - sr, sy - sr, sr * 2, sr * 2);
        }
      }
      carry = d - len;
    }
    // Paint pools where the can lingered (the ends, the lowest point): drips run straight down.
    const drips = (opts.drip ?? 0.2) * 0.45;
    for (const [x0, y0] of [path.reduce((a, b) => (b[1] > a[1] ? b : a))]) {
      if (rand() > drips) continue;
      const len = width * (1.2 + rand() * 4.5), w = Math.max(0.7, width * (0.18 + rand() * 0.12));
      grow(x0 - ox, y0 - oy2 + len, w * 2);
      for (let d = 0; d < len; d += Math.max(0.6, w * 0.5)) {
        const ww = w * (1 - (d / len) * 0.35);
        s.globalAlpha = 0.75; s.drawImage(core[ink], x0 - ox - ww / 2 + gauss() * 0.3, y0 - oy2 + d - ww / 2, ww, ww);
      }
      s.globalAlpha = 0.85; s.drawImage(core[ink], x0 - ox - w, y0 - oy2 + len - w * 0.6, w * 2, w * 2);
    }
    s.globalAlpha = 1;
  };
  /** Fills a polygon with sprayed paint: a flat fill plus a soft sprayed rim. */
  const fill = (poly: P[], ink: Ink, rim: number) => {
    const [r, gg, b] = INK[ink];
    s.fillStyle = `rgba(${r},${gg},${b},0.9)`;
    poly.forEach(([x, y]) => grow(x - ox, y - oy2, rim * 2));
    s.beginPath(); poly.forEach(([x, y], i) => (i ? s.lineTo(x - ox, y - oy2) : s.moveTo(x - ox, y - oy2))); s.closePath(); s.fill();
    spray([...poly, poly[0]], rim, ink, { drip: 0.15, mist: 0.6 });
  };
  /** Wear the scratch element (specks punched out, plus an overall fade), then composite it at alpha. */
  const commit = (target: CanvasRenderingContext2D, alpha: number, wear: number) => {
    if (!(bx1 > bx0)) return;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = "destination-out"; s.fillStyle = "#000";
    const x0 = Math.max(0, bx0), y0 = Math.max(0, by0), w = Math.min(scratch.width, bx1) - x0, h = Math.min(scratch.height, by1) - y0;
    if (w <= 0 || h <= 0) return;
    for (let n = 0; n < (w * h) / (380 * k * k) * wear * k * k; n++) {
      s.globalAlpha = 0.2 + rand() * 0.6;
      s.fillRect(x0 + rand() * w, y0 + rand() * h, 0.6 + rand() * 2.2 * k, 0.6 + rand() * 1.6 * k);
    }
    s.globalCompositeOperation = "source-over"; s.globalAlpha = 1;
    target.globalAlpha = alpha; target.drawImage(scratch, x0, y0, w, h, ox + x0, oy2 + y0, w, h); target.globalAlpha = 1;
  };

  /** A handstyle tag: tall narrow letters, a forward slant, per-letter tilt, size and baseline wobble. Returns width. */
  const tagPaths = (text: string, x: number, y: number, cap: number, roll: number) => {
    const strokes: P[][] = [];
    const narrow = 0.62 + rand() * 0.2, slant = 0.18 + rand() * 0.22;
    let pen = 0;
    for (const ch of text) {
      const adv = (ADVANCE[ch] ?? 0.6) * cap * (narrow + 0.14);
      const glyph = GLYPHS[ch];
      if (glyph) {
        const rot = gauss() * 0.07, sc = 0.86 + rand() * 0.3, base = gauss() * cap * 0.05;
        for (const st of glyph) strokes.push(st.map(([u, v]): P => {
          const lx = u * cap * narrow * sc, ly = v * cap * sc - cap * sc + cap + base;
          const sx = lx + (cap - ly) * slant;
          const rx = sx * Math.cos(rot) - (ly - cap / 2) * Math.sin(rot), ry = sx * Math.sin(rot) + (ly - cap / 2) * Math.cos(rot) + cap / 2;
          return [pen + rx, ry];
        }));
      }
      pen += adv;
    }
    const cr = Math.cos(roll), sr = Math.sin(roll);
    return { strokes: strokes.map(st => st.map(([px, py]): P => [x + px * cr - py * sr, y + px * sr + py * cr])), width: pen };
  };
  const tagWidth = (text: string, cap: number) => [...text].reduce((w, c) => w + (ADVANCE[c] ?? 0.6), 0) * cap * 0.86;

  /** Draws one patch (pixel rect in the atlas): layers of old tags, a throw-up, bold tags, scribble-outs, doodles. */
  const patch = (px: number, py: number, pw: number, ph: number, salt: number) => {
    seed = (0x51a7 + salt * 7919) >>> 0;
    g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip();
    g.clearRect(px, py, pw, ph);
    const unit = Math.min(pw, ph);
    // Stratified placement: a shuffled grid of slots over the patch, so elements spread over the wall (and still overlap).
    const cols = Math.max(2, Math.round((pw / unit) * 3)), rows = Math.max(2, Math.round((ph / unit) * 3));
    let slots: P[] = [];
    const refill = () => {
      slots = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) slots.push([(c + 0.5) / cols, (r + 0.5) / rows]);
      for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    };
    const fits = (w: number, h: number): P => {
      if (!slots.length) refill();
      const [u, vv] = slots.pop()!;
      const mx = unit * 0.03, top = unit * 0.05, bottom = unit * 0.1;
      const cx = px + u * pw + gauss() * (pw / cols) * 0.3, cy = py + vv * ph + gauss() * (ph / rows) * 0.3;
      return [Math.min(px + pw - w / 2 - mx, Math.max(px + w / 2 + mx, cx)), Math.min(py + ph - h / 2 - bottom, Math.max(py + h / 2 + top, cy))];
    };
    const setOrigin = () => { ox = px - 0; oy2 = py; };
    setOrigin();
    if (salt === 3) { // `strip`: hero words, as in the Events reference (black CYPHER, red BARS), bold and dripping
      const cap = ph * 0.6;
      let x = px + pw * 0.03;
      for (const [text, ink] of [["CYPHER", "black"], ["BARS", "red"]] as const) {
        const { strokes, width } = tagPaths(text, x, py + ph * 0.46 - cap / 2, cap, gauss() * 0.04);
        begin();
        strokes.forEach(st => spray(st, cap * 0.15, ink, { drip: 0.7 }));
        commit(g, 0.97, 0.15);
        x += width + cap * 0.45;
      }
      g.restore();
      return;
    }
    // The scratch canvas covers this patch (patch ≤ 1024 × 768 block units).
    const placeTag = (text: string, cap: number, ink: Ink, alpha: number, wear: number, scribbleOut = false) => {
      const w = Math.min(pw * 0.92, tagWidth(text, cap) + cap * 0.6), roll = gauss() * 0.12;
      const [cx, cy] = fits(w, cap * 1.6);
      const { strokes } = tagPaths(text, cx - w / 2, cy - cap / 2, Math.min(cap, (pw * 0.92) / Math.max(1, tagWidth(text, 1) + 0.6)), roll);
      begin();
      const width = cap * (0.09 + rand() * 0.08);
      strokes.forEach(st => spray(st, width, ink, { drip: ink === "black" ? 0.3 : 0.4 }));
      if (scribbleOut) { // a tight zigzag through it
        const zz: P[] = []; const n = 10 + Math.floor(rand() * 8);
        for (let i = 0; i <= n; i++) zz.push([cx - w / 2 + (w * i) / n, cy + (i % 2 ? -1 : 1) * cap * (0.32 + rand() * 0.15) + gauss() * cap * 0.05]);
        spray(zz, width * 0.9, "black", { drip: 0.2 });
      }
      commit(g, alpha, wear);
    };
    const throwUp = () => { // outlined letters: thick dark outline, then a lighter fill stroke inside
      const text = pick(["BREEZE", "GULLY", "CYPHER", "BARS", "B27", "GV"]), cap = ph * (0.35 + rand() * 0.15);
      const w = Math.min(pw * 0.8, tagWidth(text, cap) * 1.25 + cap * 0.5);
      const [cx, cy] = fits(w, cap * 1.4);
      const { strokes } = tagPaths(text, cx - w / 2, cy - cap / 2, Math.min(cap, (pw * 0.8) / Math.max(1, tagWidth(text, 1) * 1.25 + 0.5)), gauss() * 0.08);
      const fillInk: Ink = pick(["white", "chalk", "blue", "white"]), lineInk: Ink = fillInk === "blue" ? "white" : pick(["black", "blue", "black"]);
      begin();
      strokes.forEach(st => spray(st, cap * 0.2, lineInk, { drip: 0.25 }));
      strokes.forEach(st => spray(st, cap * 0.115, fillInk, { drip: 0.1, mist: 0.4 }));
      commit(g, 0.92, 0.6);
    };
    const doodle = (kind: string, size: number, ink: Ink) => {
      const [cx, cy] = fits(size, size);
      begin();
      const w = size * 0.07;
      const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2, n = 22, sx = 1): P[] =>
        Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(a) * r * sx, y + Math.sin(a) * r]; });
      switch (kind) {
        case "skull": { // filled, with the sockets and teeth left as wall
          fill([...circle(cx, cy - size * 0.08, size * 0.3, Math.PI * 0.8, Math.PI * 2.2, 18), [cx + size * 0.18, cy + size * 0.32], [cx - size * 0.18, cy + size * 0.32]], ink, w);
          s.globalCompositeOperation = "destination-out";
          for (const sx of [-1, 1]) { s.beginPath(); s.ellipse(cx + sx * size * 0.11 - ox, cy - size * 0.05 - oy2, size * 0.08, size * 0.1, 0, 0, Math.PI * 2); s.fill(); }
          s.beginPath(); s.moveTo(cx - ox, cy + size * 0.07 - oy2); s.lineTo(cx - size * 0.04 - ox, cy + size * 0.15 - oy2); s.lineTo(cx + size * 0.04 - ox, cy + size * 0.15 - oy2); s.fill();
          for (const tx of [-0.08, 0, 0.08]) s.fillRect(cx + tx * size - size * 0.012 - ox, cy + size * 0.2 - oy2, size * 0.024, size * 0.13);
          s.globalCompositeOperation = "source-over";
          break;
        }
        case "ghost": { // the screaming face: outline, dripping eyes, open mouth
          spray(circle(cx, cy, size * 0.36, 0, Math.PI * 2, 26, 0.72), w, ink, { drip: 0.2 });
          for (const sx of [-1, 1]) {
            fill(circle(cx + sx * size * 0.1, cy - size * 0.1, size * 0.07, 0, Math.PI * 2, 12, 0.8), ink, w * 0.5);
            spray([[cx + sx * size * 0.1, cy - size * 0.04], [cx + sx * size * 0.1, cy + size * 0.12]], w * 0.6, ink, { drip: 0.8 });
          }
          fill(circle(cx, cy + size * 0.16, size * 0.1, 0, Math.PI * 2, 14, 0.6), ink, w * 0.5);
          break;
        }
        case "bow": {
          for (const sx of [-1, 1]) spray([[cx, cy], [cx + sx * size * 0.32, cy - size * 0.2], [cx + sx * size * 0.36, cy + size * 0.12], [cx, cy]], w * 1.4, ink, { drip: 0.2 });
          fill(circle(cx, cy, size * 0.06, 0, Math.PI * 2, 10), ink, w);
          spray([[cx - size * 0.03, cy + size * 0.04], [cx - size * 0.14, cy + size * 0.34]], w, ink);
          spray([[cx + size * 0.03, cy + size * 0.04], [cx + size * 0.12, cy + size * 0.34]], w, ink);
          break;
        }
        case "hand": { // outlined handprint
          const pts: P[] = [[cx - size * 0.2, cy + size * 0.38], [cx - size * 0.24, cy + size * 0.02], [cx - size * 0.36, cy - size * 0.12], [cx - size * 0.3, cy - size * 0.18],
            [cx - size * 0.16, cy - size * 0.04], [cx - size * 0.18, cy - size * 0.38], [cx - size * 0.1, cy - size * 0.4], [cx - size * 0.06, cy - size * 0.1],
            [cx - size * 0.04, cy - size * 0.44], [cx + size * 0.04, cy - size * 0.44], [cx + size * 0.05, cy - size * 0.1], [cx + size * 0.1, cy - size * 0.4],
            [cx + size * 0.18, cy - size * 0.38], [cx + size * 0.15, cy - size * 0.06], [cx + size * 0.24, cy - size * 0.28], [cx + size * 0.3, cy - size * 0.24],
            [cx + size * 0.22, cy + size * 0.1], [cx + size * 0.18, cy + size * 0.38]];
          spray([...pts, pts[0]], w * 1.2, ink, { drip: 0.2 });
          break;
        }
        case "star": {
          const r = size * 0.42, pts: P[] = [];
          for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
          if (rand() < 0.5) fill(pts, ink, w); else spray(pts, w * 1.3, ink);
          break;
        }
        case "smile": { // ":)" or ":("
          for (const dy of [-0.18, 0.06]) fill(circle(cx - size * 0.12, cy + dy * size, size * 0.06, 0, Math.PI * 2, 10), ink, w * 0.4);
          spray(circle(cx - size * 0.15, cy - size * 0.05, size * 0.32, -Math.PI * 0.4, Math.PI * 0.4, 12), w * 1.4, ink);
          break;
        }
        case "arrow": {
          const a = gauss() * 0.4, len = size * 0.9, ex = cx + Math.cos(a) * len / 2, ey = cy + Math.sin(a) * len / 2;
          spray([[cx - Math.cos(a) * len / 2, cy - Math.sin(a) * len / 2], [cx, cy + gauss() * size * 0.04], [ex, ey]], w * 1.3, ink);
          spray([[ex - Math.cos(a - 0.5) * size * 0.22, ey - Math.sin(a - 0.5) * size * 0.22], [ex, ey], [ex - Math.cos(a + 0.5) * size * 0.22, ey - Math.sin(a + 0.5) * size * 0.22]], w * 1.3, ink);
          break;
        }
        case "loop": { // the blue clover / scribble loops
          const pts: P[] = [];
          for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI * 2; const r = size * 0.32 * Math.abs(Math.cos(1.5 * t)) + size * 0.05; pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
          spray(pts, w * 1.2, ink, { drip: 0.3 });
          break;
        }
      }
      commit(g, 0.94, 0.35);
    };

    const area = (pw * ph) / (unit * unit);
    // 1. Old faded layer: big light tags, mostly worn away.
    for (let i = 0; i < 1 + area * 1.1; i++) placeTag(pick(WORDS), ph * (0.22 + rand() * 0.25), pick(["chalk", "blue", "red", "chalk", "black"] as Ink[]), 0.3 + rand() * 0.15, 2.2);
    // 2. A throw-up on most patches.
    if (rand() < 0.75 && area > 1.3) throwUp();
    // 3. Bold handstyle tags, some scribbled out.
    for (let i = 0; i < 3 + area * 1.8; i++) {
      const ink: Ink = rand() < 0.74 ? "black" : rand() < 0.6 ? "red" : "blue";
      placeTag(pick(WORDS), ph * (0.1 + rand() * 0.2), ink, 0.92, 0.35, rand() < 0.18);
    }
    // 4. Doodles.
    const kinds = ["skull", "ghost", "bow", "hand", "star", "smile", "arrow", "loop", "star", "smile"];
    for (let i = 0; i < 2 + area * 1.3; i++) {
      const kind = pick(kinds), ink: Ink = kind === "loop" ? "blue" : rand() < 0.82 ? "black" : pick(["red", "blue"] as Ink[]);
      doodle(kind, ph * (0.14 + rand() * 0.16), ink);
    }
    // 5. Small fresh tags and scribbles on top.
    for (let i = 0; i < 1 + area * 1.0; i++) placeTag(pick(WORDS), ph * (0.06 + rand() * 0.07), rand() < 0.8 ? "black" : "blue", 0.95, 0.25);
    g.restore();
  };

  g.clearRect(0, oy, S, S * 2);
  const out = {} as GraffitiPatches;
  (Object.entries(PATCH_RECTS) as [PatchId, readonly [number, number, number, number]][]).forEach(([id, [x, y, w, h]], i) => {
    const px = x * k, py = oy + y * k, pw = w * k, ph = h * k;
    patch(px, py, pw, ph, i + 1);
    out[id] = { region: [px / S, 1 - (py + ph) / H, (px + pw) / S, 1 - py / H], aspect: w / h };
  });
  return out;
}
