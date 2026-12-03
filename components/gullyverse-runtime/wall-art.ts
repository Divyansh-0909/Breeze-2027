import * as THREE from "three";
import type { Region } from "./dressing-textures";

/**
 * Canvas art for the zones (user requests, 28 Nov): the white EVENTS throw-up on the events shutter, the contact
 * counter's lanyards and stickers, and the accommodation wall's three enamel boards (ACCOMMODATION / HOSTEL & STAY
 * PASSES / CHECK-IN DESK →, after the user's reference). The atlas is drawn locally with the bundled signage fonts.
 */

function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Hand-sprayed capitals. The shutter's hit proxy samples the clear lower-left corner. */
export function sprayEvents(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.clearRect(x, y, w, h);
  // The individual strokes follow the supplied shutter reference in a 240 × 104 paint space.
  const strokes = [
    [[26, 35], [26, 51], [28, 68], [31, 87]], [[26, 38], [53, 29]], [[27, 61], [48, 51]], [[30, 85], [60, 72]],
    [[61, 37], [70, 61], [77, 83], [89, 31]],
    [[99, 36], [99, 59], [101, 82]], [[99, 37], [119, 30]], [[100, 59], [124, 49]], [[101, 81], [125, 70]],
    [[134, 74], [131, 31], [152, 61], [159, 76], [155, 24]],
    [[165, 29], [183, 26], [199, 25]], [[179, 27], [181, 53], [184, 77]],
    [[216, 38], [213, 31], [204, 29], [197, 34], [196, 42], [200, 48], [211, 51],
      [222, 56], [229, 62], [230, 69], [225, 78], [216, 83], [205, 80], [198, 73]],
  ];
  const rand = random(0xb597);
  g.save();
  g.translate(x - w * 0.081, y - h * 0.003);
  g.scale(w * 1.082 / 240, h / 104);
  g.lineJoin = "round";
  g.lineCap = "round";
  for (const [i, stroke] of strokes.entries()) {
    g.beginPath();
    stroke.forEach(([sx, sy], point) => point === 0 ? g.moveTo(sx, sy) : g.lineTo(sx, sy));
    const width = 6.5 + (i % 3) * 0.5;
    for (const [spread, colour] of [[6.2, "rgba(241,241,224,.07)"], [3.5, "rgba(241,241,224,.19)"],
      [1.8, "rgba(241,241,224,.52)"], [0, "#edece0"]] as const) {
      g.strokeStyle = colour;
      g.lineWidth = width + spread;
      g.stroke();
    }
    // Airborne paint follows the stroke at the edges and collects at changes in direction.
    for (let k = 1; k < stroke.length; k++) {
      const [ax, ay] = stroke[k - 1], [bx, by] = stroke[k];
      const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
      for (let dot = 0; dot < length * 2.2; dot++) {
        const t = rand(), offset = (width * 0.49 + rand() ** 1.8 * 4.5) * (dot % 2 ? -1 : 1);
        g.fillStyle = `rgba(241,239,224,${0.1 + 0.42 * rand()})`;
        g.fillRect(ax + t * dx - offset * dy / length, ay + t * dy + offset * dx / length, 0.35 + rand() * 0.46, 0.85);
      }
    }
  }
  for (const [left, top, length, width] of [[31, 87, 10, 1.4], [48, 78, 6, 0.7],
    [77, 82, 19, 0.9], [101, 81, 20, 1.05], [106, 80, 12, 0.7], [134, 73, 10, 0.9],
    [159, 75, 13, 0.65], [184, 75, 19, 1.05], [216, 82, 13, 0.8], [224, 78, 8, 0.7]]) {
    g.beginPath();
    g.moveTo(left - width, top);
    g.quadraticCurveTo(left + 0.4, top + length * 0.64, left + 0.25, top + length);
    g.lineTo(left + width, top);
    g.fillStyle = "#dfdfd0b3";
    g.fill();
  }
  g.restore();
}

/** Titles for the older, half-covered gig posters around the live ones. */
export const pastGigs = ["CYPHER NIGHT", "B-BOY JAM", "OPEN MIC", "DJ CLASH", "SPRAY JAM", "BARS & BEATS", "GULLY FEST", "BEAT BATTLE",
  "RAP WAR", "BLOCK PARTY", "MIC CHECK", "KRUMP SESSION", "FREESTYLE FRIDAY", "VINYL NIGHT", "STREET SOUND", "UNDERGROUND"];

export type SignSheet = { texture: THREE.CanvasTexture; glow: THREE.CanvasTexture; normal: THREE.CanvasTexture; orm: THREE.CanvasTexture; boards: Region[]; lanyards: Region[]; stickers: Region[]; curtain: Region };

const signFonts = [
  ["Gully Khand", "Khand", "600"],
  ["Gully Arimo", "Arimo", "700"],
  ["Gully Devanagari", "Noto", "600"],
] as const;
let signFontsReady: Promise<void> | undefined;

export function loadSignFonts() {
  if (!signFontsReady) {
    signFontsReady = Promise.allSettled(signFonts.map(async ([family, file, weight]) => {
      const face = new FontFace(family, `url(/fonts/gully-signage/${file}.woff2) format("woff2")`, { weight });
      document.fonts.add(await face.load());
    })).then(() => {});
  }
  return signFontsReady;
}

/**
 * One 1024 × 1536 sheet (half on small tiers): three 4:1 enamel boards, a strip of four lanyards (128 × 256 each) and
 * eight stickers (128 × 128 each), then the accommodation window's backlit curtain (384 × 512). `glow` is the matching
 * emissive map: black except the curtain.
 */
export function signSheet(big: boolean, lifetime: { aborted: boolean }): SignSheet {
  const S = 1024, SH = 1536, k = big ? 1 : 0.5;
  const c = document.createElement("canvas"); c.width = S * k; c.height = SH * k;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const rand = random(0x51a7);
  const region = (x: number, y: number, w: number, h: number): Region => [x / S, 1 - (y + h) / SH, (x + w) / S, 1 - y / SH];
  // Material pass: a height layer (-> normal map) and a roughness layer for the enamel boards. Everything else on the
  // sheet stays flat and satin-matte.
  const layer = (fill: string) => { const cv = document.createElement("canvas"); cv.width = S * k; cv.height = SH * k; const lg = cv.getContext("2d")!; lg.scale(k, k); lg.fillStyle = fill; lg.fillRect(0, 0, S, SH); return { cv, lg }; };
  const H = layer("rgb(128,128,128)"), Rf = layer("rgb(191,191,191)");
  const enamel = (x: number, y: number, w: number, h: number) => {
    Rf.lg.fillStyle = "rgb(126,126,126)"; Rf.lg.fillRect(x, y, w, h);
    for (let i = 0; i < 12; i++) { // rolled, pressed edge: the face falls off over the outer 12 px
      const v = 128 - (12 - i) * 6; H.lg.strokeStyle = `rgb(${v},${v},${v})`; H.lg.lineWidth = 1; H.lg.strokeRect(x + i + 0.5, y + i + 0.5, w - 2 * i - 1, h - 2 * i - 1);
    }
  };

  const wear = (x: number, y: number, w: number, h: number, rust: string, seed: number, rim: "top" | "bottom") => {
    enamel(x, y, w, h);
    const sample = random(seed);
    const trace = (layer: CanvasRenderingContext2D, sx: number, sy: number, width: number, length: number, colour: string) => {
      const run = layer.createLinearGradient(0, sy, 0, sy + length);
      run.addColorStop(0, colour); run.addColorStop(1, "rgba(0,0,0,0)");
      layer.fillStyle = run; layer.fillRect(sx - width / 2, sy, width, length);
    };
    // Water collects along the pressed lip and under the fasteners. Leave the main enamel face readable.
    for (let i = 0; i < 42; i++) {
      const sx = x + sample() * w, width = 2 + sample() * 8, length = h * (0.1 + sample() * 0.48);
      trace(g, sx, y + 5, width, length, "rgba(65,40,24,0.15)");
      trace(Rf.lg, sx, y + 5, width, length, "rgba(205,205,205,0.22)");
    }
    const lip = rim === "top" ? y : y + h;
    const direction = rim === "top" ? 1 : -1;
    for (const [fraction, reach, spread] of [[0.04, 64, 87], [0.29, 29, 59], [0.7, 42, 74], [0.96, 62, 94]]) {
      const sx = x + w * fraction;
      const stain = g.createRadialGradient(sx, lip, 4, sx, lip, spread);
      stain.addColorStop(0, rust);
      stain.addColorStop(0.45, "rgba(106,69,41,0.24)");
      stain.addColorStop(1, "rgba(106,69,41,0)");
      g.fillStyle = stain;
      const left = Math.max(x, sx - spread), right = Math.min(x + w, sx + spread);
      g.fillRect(left, rim === "top" ? y : y + h - reach, right - left, reach);
    }
    for (let i = 0; i < 33; i++) {
      const sx = x + 8 + sample() * (w - 16), chip = (i % 7 === 0 ? 12 : 4) + sample() * 9;
      const reach = 1 + sample() * (i % 7 === 0 ? 19 : 8);
      const points = [[sx - chip, lip], [sx + chip, lip], [sx + chip * 0.6, lip + direction * reach * 0.62],
        [sx + 0.8, lip + direction * reach], [sx - chip * 0.29, lip + direction * reach * 0.5],
        [sx - chip * 0.7, lip + direction * reach * 0.68]];
      for (const [layer, colour] of [[g, rust], [H.lg, "rgb(103,103,103)"], [Rf.lg, "rgb(216,216,216)"]] as const) {
        layer.fillStyle = colour; layer.beginPath(); points.forEach(([px, py]) => layer.lineTo(px, py)); layer.fill();
      }
    }
    for (let i = 0; i < 1300; i++) {
      const px = x + sample() * w, py = y + sample() * h;
      g.fillStyle = `rgba(38,30,22,${0.035 + 0.06 * sample()})`;
      g.fillRect(px, py, 1 + sample() * 2, 1 + sample() * 2);
    }
    // Fine scratches cross the dried lettering as well as the blank enamel.
    const scratch = random(seed ^ 0x3fd9);
    for (let i = 0; i < 45; i++) {
      const px = x + w * (0.15 + 0.7 * scratch()), py = y + h * (0.22 + 0.57 * scratch());
      const run = 4 + 13 * scratch();
      g.strokeStyle = i % 4 === 0 ? "rgba(219,202,170,0.28)" : "rgba(70,52,34,0.17)";
      g.lineWidth = 0.9 + scratch() * 0.7;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + run, py + run * (0.05 + 0.3 * scratch())); g.stroke();
    }
    const edge = g.createRadialGradient(x + w / 2, y + h / 2, h * 0.4, x + w / 2, y + h / 2, w * 0.55);
    edge.addColorStop(0, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(20,12,6,0.45)");
    g.fillStyle = edge; g.fillRect(x, y, w, h);
    for (const rx of [x + 14, x + w / 2, x + w - 14]) {
      for (const ry of [y + 15, y + h - 15]) {
        const length = Math.min(y + h - ry, 55 + sample() * 92);
        trace(g, rx, ry, 15, length, "rgba(131,67,33,0.57)");
        trace(g, rx + 2, ry, 4, length * 0.82, "rgba(77,46,29,0.58)");
        trace(Rf.lg, rx, ry, 14, length * 0.9, "rgba(224,224,224,0.64)");
      }
    }
  };
  const line = (text: string, x: number, y: number, maxWidth: number, size: number, face: string) => {
    const setFont = (px: number) => { g.font = face.replace("SIZE", String(px)); };
    setFont(size);
    const width = g.measureText(text).width;
    if (width > maxWidth) setFont(Math.floor(size * maxWidth / width));
    g.fillText(text, x, y);
  };
  const khand = '600 SIZEpx "Gully Khand", "Nirmala UI", sans-serif';
  const arimo = '700 SIZEpx "Gully Arimo", Arial, sans-serif';
  const hindi = '600 SIZEpx "Gully Devanagari", "Nirmala UI", sans-serif';

  const paintBoards = () => {
    const w = 1024, h = 256;
    g.save();
    g.textBaseline = "alphabetic";

    // Main fascia. The Devanagari and the Latin are both painted in Khand.
    g.fillStyle = "#d4a635"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#604721"; g.lineWidth = 4; g.strokeRect(22, 19, w - 44, h - 38);
    g.fillStyle = "#241d13"; g.textAlign = "center";
    line("आवास", w / 2, 102, w - 120, 92, khand);
    line("ACCOMMODATION", w / 2, 209, w - 130, 135, khand);
    wear(0, 0, w, h, "rgba(105,56,32,0.8)", 0x512c, "bottom");

    // Counter information uses the same baselines and left margin on both panels.
    g.fillStyle = "#f6eedb"; g.fillRect(0, h, w, h);
    g.fillStyle = "#242017"; g.textAlign = "left";
    line("हॉस्टल और ठहरने के पास", 53, h + 111, w - 106, 75, hindi);
    line("Hostel & stay passes", 53, h + 204, w - 106, 92, arimo);
    wear(0, h, w, h, "rgba(115,69,44,0.77)", 0x34b1, "top");

    const y = 2 * h;
    g.fillStyle = "#213f66"; g.fillRect(0, y, w, h);
    g.fillStyle = "#fff9e8";
    line("चेक-इन काउंटर", 53, y + 111, w - 265, 75, hindi);
    line("Check-in desk", 53, y + 204, w - 265, 92, arimo);
    g.strokeStyle = "#fff9e8"; g.lineWidth = 10; g.lineCap = "butt"; g.lineJoin = "miter";
    const ay = y + h / 2;
    g.beginPath(); g.moveTo(w - 197, ay); g.lineTo(w - 66, ay);
    g.moveTo(w - 110, ay - 44); g.lineTo(w - 66, ay); g.lineTo(w - 110, ay + 44); g.stroke();
    const scuff = random(0x4b8a);
    for (let i = 0; i < 58; i++) {
      const px = w - 191 + scuff() * 121, py = ay + (scuff() - 0.5) * 10;
      g.fillStyle = `rgba(36,48,58,${0.095 + scuff() * 0.23})`;
      g.fillRect(px, py, 1 + scuff() * 5, 0.7 + scuff() * 1.2);
    }
    wear(0, y, w, h, "rgba(85,48,35,0.84)", 0x761a, "bottom");
    g.restore();
  };
  paintBoards();

  // 4. Lanyards (128 × 256): the printed card lies on the counter, with the loop over its front edge.
  const lanyards: Region[] = [];
  const roles: [string, string][] = [["CREW", "#2f5d63"], ["STAFF", "#7a3324"], ["ARTIST", "#b98527"], ["VOLUNTEER", "#2f5d63"]];
  roles.forEach(([role, colour], i) => {
    const x = i * 128, y = 768;
    const slack = i % 2 ? +9 : -7;
    g.strokeStyle = "rgba(32,24,18,0.52)"; g.lineWidth = 12; g.lineCap = "round";
    const strap = () => {
      g.beginPath();
      g.moveTo(x + 60, y + 126);
      g.bezierCurveTo(x + 33 + slack, y + 104, x + 27 + slack, y + 75, x + 32 + slack, y + 37);
      g.bezierCurveTo(x + 35 + slack, y + 2, x + 102 + slack, y + 5, x + 94 + slack, y + 51);
      g.bezierCurveTo(x + 88 + slack, y + 88, x + 75, y + 104, x + 68, y + 126);
      g.stroke();
    };
    strap();
    g.strokeStyle = colour; g.lineWidth = 8; strap();
    g.strokeStyle = "rgba(231,221,206,0.23)"; g.lineWidth = 1.25; strap();
    g.fillStyle = "#8d8f91"; g.fillRect(x + 54, y + 120, 20, 20);
    g.fillStyle = "#4a4c4e"; g.fillRect(x + 58, y + 124, 12, 12);
    // Card.
    const cx = x + 16, cy = y + 140, cw = 96, ch = 112;
    // Keep the print upright for the visitor when the card is laid with its clip toward the edge.
    g.save();
    g.translate(cx * 2 + cw, cy * 2 + ch);
    g.rotate(Math.PI);
    g.fillStyle = "#d4c6ae"; g.fillRect(cx, cy, cw, ch);
    g.fillStyle = colour; g.fillRect(cx, cy, cw, 30);
    g.fillStyle = "#f3efe6"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = '900 17px Impact, "Arial Black", sans-serif'; g.fillText(role, cx + cw / 2, cy + 16, cw - 8);
    g.fillStyle = "#6f6a62"; g.fillRect(cx + 10, cy + 40, 34, 40);
    g.fillStyle = "#a59c8e"; g.beginPath(); g.arc(cx + 27, cy + 54, 9, 0, Math.PI * 2); g.fill();
    g.fillRect(cx + 15, cy + 66, 24, 14);
    g.fillStyle = "#2a2724"; for (let l = 0; l < 3; l++) g.fillRect(cx + 50, cy + 44 + l * 12, 36 - l * 8, 5);
    g.font = '700 12px "Arial Narrow", Arial, sans-serif'; g.fillText("BREEZE '27", cx + cw / 2, cy + 96);
    g.strokeStyle = "rgba(40,36,30,0.35)"; g.lineWidth = 2; g.strokeRect(cx + 1, cy + 1, cw - 2, ch - 2);
    for (let n = 0; n < 160; n++) { g.fillStyle = `rgba(40,30,20,${0.12 * rand()})`; g.fillRect(cx + rand() * cw, cy + rand() * ch, 2, 2); }
    g.restore();
    lanyards.push(region(x, y, 128, 256));
  });

  // 5. Stickers (128 × 128): crew and gully slaps, scuffed.
  const stickers: Region[] = [];
  const slaps: [string, string, string, "round" | "rect" | "tag"][] = [
    ["B'27", "#6e4127", "#eee6d6", "round"], ["CYPHER", "#151515", "#eee6d6", "rect"], ["GULLY", "#2f5d63", "#eee6d6", "tag"],
    ["HIP HOP", "#eee6d6", "#151515", "rect"], ["BARS", "#b98527", "#1c140c", "round"], ["B-BOY", "#7a3324", "#eee6d6", "tag"],
    ["RAP", "#eee6d6", "#7a3324", "round"], ["VERSE", "#1d3c4c", "#e4dccb", "rect"]];
  slaps.forEach(([text, bg, fg, shape], i) => {
    const x = 512 + (i % 4) * 128, y = 768 + Math.floor(i / 4) * 128, mx = x + 64, my = y + 64;
    g.save(); g.translate(mx, my); g.rotate((rand() - 0.5) * 0.4);
    g.fillStyle = "#f3efe6";
    if (shape === "round") { g.beginPath(); g.arc(0, 0, 54, 0, Math.PI * 2); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(0, 0, 48, 0, Math.PI * 2); g.fill(); }
    else if (shape === "rect") { g.fillRect(-58, -34, 116, 68); g.fillStyle = bg; g.fillRect(-53, -29, 106, 58); }
    else { g.fillRect(-58, -42, 116, 84); g.fillStyle = bg; g.fillRect(-53, -37, 106, 74); g.fillStyle = "#f3efe6"; g.fillRect(-53, -37, 106, 22); }
    g.fillStyle = shape === "tag" ? "#151515" : fg; g.textAlign = "center"; g.textBaseline = "middle";
    if (shape === "tag") { g.font = '800 15px "Arial Black", Arial, sans-serif'; g.fillText("HELLO", 0, -26); g.fillStyle = fg; }
    let px = 40; g.font = `900 ${px}px Impact, "Arial Black", sans-serif`;
    while (g.measureText(text).width > 96 && px > 14) { px -= 2; g.font = `900 ${px}px Impact, "Arial Black", sans-serif`; }
    g.fillText(text, 0, shape === "tag" ? 10 : 2);
    g.restore();
    // Scuffs and a torn corner.
    g.save(); g.beginPath(); g.rect(x, y, 128, 128); g.clip();
    g.globalCompositeOperation = "destination-out";
    for (let n = 0; n < 40; n++) { g.fillStyle = "rgba(0,0,0,0.9)"; g.fillRect(x + rand() * 128, y + rand() * 128, 1 + rand() * 6, 1 + rand() * 2); }
    if (i % 3 === 0) { g.beginPath(); g.moveTo(x + 128, y + 128); g.lineTo(x + 128, y + 82); g.lineTo(x + 84, y + 128); g.closePath(); g.fill(); }
    g.restore();
    for (let n = 0; n < 120; n++) { g.fillStyle = `rgba(30,24,16,${0.15 * rand()})`; g.fillRect(x + 10 + rand() * 108, y + 10 + rand() * 108, 2, 2); }
    stickers.push(region(x, y, 128, 128));
  });

  // 6. The curtain behind the accommodation window's bars: two sheer panels lit from behind by a bulb (upper right),
  // soft vertical folds, a darker parting, a grimy hem.
  const curtain = (ink: CanvasRenderingContext2D, gain: number) => {
    const x = 0, y = 1024, w = 384, h = 512;
    const back = ink.createRadialGradient(x + w * 0.68, y + h * 0.3, 8, x + w * 0.68, y + h * 0.3, w * 0.95);
    back.addColorStop(0, `rgba(255,228,180,${gain})`); back.addColorStop(0.4, `rgba(214,150,84,${gain})`); back.addColorStop(1, `rgba(86,48,22,${gain})`);
    ink.fillStyle = back; ink.fillRect(x, y, w, h);
    const thread = random(0x3609);
    ink.save(); ink.beginPath(); ink.rect(x, y, w, h); ink.clip();
    for (let f = 0; f < 21; f++) { // folds spread at the hem under the weight of the cloth
      const fw = w / 21, fx = x + f * fw + Math.sin(f * 1.7) * 4, sway = 6 * Math.sin(f * 1.15);
      const fold = ink.createLinearGradient(fx, 0, fx + fw, 0);
      fold.addColorStop(0, `rgba(40,20,8,${(0.24 + 0.11 * thread()) * gain})`);
      fold.addColorStop(0.56, `rgba(255,236,200,${0.115 * gain})`);
      fold.addColorStop(1, "rgba(40,20,8,0)");
      ink.fillStyle = fold; ink.beginPath(); ink.moveTo(fx, y);
      ink.lineTo(fx + fw, y); ink.bezierCurveTo(fx + fw, y + h * 0.54, fx + fw + sway, y + h * 0.78, fx + fw + sway, y + h);
      ink.lineTo(fx + sway, y + h); ink.bezierCurveTo(fx + sway, y + h * 0.78, fx, y + h * 0.54, fx, y); ink.fill();
    }
    for (let i = 0; i < 1550; i++) {
      const px = x + thread() * (w - 5), py = y + thread() * (h - 3), alpha = (0.035 + 0.08 * thread()) * gain;
      ink.fillStyle = i % 3 === 0 ? `rgba(247,214,160,${alpha})` : `rgba(70,44,28,${alpha})`;
      ink.fillRect(px, py, 1.5 + thread() * 2.7, 0.7 + thread() * 0.75);
    }
    ink.restore();
    ink.fillStyle = `rgba(30,16,6,${0.55 * gain})`; ink.fillRect(x + w * 0.47, y, w * 0.05, h); // the parting
    ink.fillStyle = `rgba(30,16,6,${0.5 * gain})`; ink.fillRect(x, y, w, 14); // the rod
    const hem = ink.createLinearGradient(0, y + h * 0.8, 0, y + h);
    hem.addColorStop(0, "rgba(30,18,8,0)"); hem.addColorStop(1, `rgba(30,18,8,${0.6 * gain})`);
    ink.fillStyle = hem; ink.fillRect(x, y + h * 0.8, w, h * 0.2);
  };
  curtain(g, 1);
  const e = document.createElement("canvas"); e.width = S * k; e.height = SH * k;
  const eg = e.getContext("2d")!;
  eg.scale(k, k); eg.fillStyle = "#000"; eg.fillRect(0, 0, S, SH); curtain(eg, 0.74);

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  // Keep the sign readable immediately, then repaint these three cells with the bundled faces.
  void loadSignFonts().then(() => {
    if (lifetime.aborted) return;
    paintBoards();
    texture.needsUpdate = true;
  });
  const glow = new THREE.CanvasTexture(e);
  glow.colorSpace = THREE.SRGBColorSpace;
  // Normal map from the height layer (Sobel) and a packed AO / roughness / metalness map (G = roughness).
  const Wp = H.cv.width, Hp = H.cv.height, hd = H.lg.getImageData(0, 0, Wp, Hp).data, rd = Rf.lg.getImageData(0, 0, Wp, Hp).data;
  const N = document.createElement("canvas"); N.width = Wp; N.height = Hp;
  const O = document.createElement("canvas"); O.width = Wp; O.height = Hp;
  const nImg = N.getContext("2d")!.createImageData(Wp, Hp), oImg = O.getContext("2d")!.createImageData(Wp, Hp);
  const hAt = (x: number, y: number) => hd[(Math.min(Hp - 1, Math.max(0, y)) * Wp + Math.min(Wp - 1, Math.max(0, x))) * 4] / 255;
  for (let y = 0; y < Hp; y++) for (let x = 0; x < Wp; x++) {
    const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * 2.6 * k, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 2.6 * k;
    const inv = 1 / Math.hypot(dx, dy, 1), i = (y * Wp + x) * 4;
    nImg.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255); nImg.data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
    nImg.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255); nImg.data[i + 3] = 255;
    oImg.data[i] = 255; oImg.data[i + 1] = rd[i]; oImg.data[i + 2] = 0; oImg.data[i + 3] = 255;
  }
  N.getContext("2d")!.putImageData(nImg, 0, 0); O.getContext("2d")!.putImageData(oImg, 0, 0);
  const normal = new THREE.CanvasTexture(N); normal.colorSpace = THREE.NoColorSpace; normal.anisotropy = 8;
  const orm = new THREE.CanvasTexture(O); orm.colorSpace = THREE.NoColorSpace;
  return { texture, glow, normal, orm, curtain: region(0, 1024, 384, 512), boards: [region(0, 0, 1024, 256), region(0, 256, 1024, 256), region(0, 512, 1024, 256)], lanyards, stickers };
}
