import * as THREE from "three";
import contactConfig from "./contact-space.json";
import frontage from "@/public/models/gullyverse/locked-rev15z-clean-v2/contact.json";
import { contactSpace } from "./native-space";
import { loadSignFonts } from "./wall-art";

/**
 * Contact booth as a railway-style enquiry counter (user request, 28 Nov; reference: an Indian "unreserved ticket counter"
 * board): a bilingual (Hindi / English) enamel board over the window in the gully's night palette, a see-through grille
 * with a semicircular speaking cut at the bottom middle, and a clerk (one of the crowd's Rocketbox people) inside.
 *
 * The wall behind the window is solid, so the opening is cut in the shader: the facade and window materials discard
 * their fragments inside `windowHole` (fidelity.ts), and a booth box is built behind it (zone-dressing.ts).
 */
const { point } = contactSpace(contactConfig);
const normal = contactConfig.normal.map(x => x / Math.hypot(...contactConfig.normal));
const tangent = contactConfig.tangent.map(x => x / Math.hypot(...contactConfig.tangent));
const [left, right] = frontage.messageBoundsU, [bottom, top] = frontage.messageBoundsZ;

/** Booth depths along the contact frame's outward axis (the wall face is at frontage.depth, −22.01). */
export const booth = { left, right, bottom, top, mid: (left + right) / 2, grille: -21.9, clerk: -22.55, back: -23.2 };
export const contactCards = [[0.24, -0.19], [0.44, 0.09], [0.65, -0.13], [-0.70, 0.24]] as const;

/**
 * The window opening as an oriented box: [t0, t1, n0, n1, u0, u1, y0, y1, d0, d1] (u = x·t0 − z·t1, d = x·n0 − z·n1).
 * Inside the frame's reveal, from just in front of the old panel to past the wall's back face.
 */
export const windowHole = [tangent[0], tangent[1], normal[0], normal[1], left + 0.02, right - 0.02, bottom - 0.03, top + 0.03, -22.4, -21.83];

/** GLSL: discard inside the hole, or each of several holes (needs vBreezeWorld). */
export function holeCode(hole: number[] | number[][]): string {
  if (Array.isArray(hole[0])) return (hole as number[][]).map(h => holeCode(h)).join(`
`);
  const [t0, t1, n0, n1, u0, u1, y0, y1, d0, d1] = (hole as number[]).map(v => v.toFixed(4));
  return `{
  float hu = vBreezeWorld.x * ${t0} - vBreezeWorld.z * ${t1}, hd = vBreezeWorld.x * ${n0} - vBreezeWorld.z * ${n1};
  if (hu > ${u0} && hu < ${u1} && vBreezeWorld.y > ${y0} && vBreezeWorld.y < ${y1} && hd > ${d0} && hd < ${d1}) discard;
}`;
}


/** The clerk inside the booth (a crowd placement; rocketbox-crowd.ts). Faces out of the window. */
export function contactClerk() {
  const [x, , z] = point(booth.mid, booth.clerk, 0);
  const out = [normal[0], -normal[1]]; // world xz of +depth
  return { avatar: "Male_Adult_03", pose: "idle", position: [x, 7.2, z] as [number, number, number], yaw: Math.atan2(out[0], out[1]),
    height: 1.7, source: "BREEZE contact booth clerk" };
}

/**
 * Two more of the crew sitting inside on tall counter stools (user request, 28 Nov), one each side of the clerk, turned
 * different ways. Seat tops at 0.72 m so head and shoulders clear the 1 m sill; `stools` are the seat centres (u, d)
 * for the stool geometry (zone-dressing.ts).
 */
export const sitters = [
  { avatar: "Female_Adult_05", u: booth.mid - 1.55, d: -22.78, turn: 0.55, height: 1.62 },
  { avatar: "Male_Adult_10", u: booth.mid + 1.65, d: -22.88, turn: -1.05, height: 1.74 },
];
export const stoolSeat = 0.72;
export function contactSitters() {
  return sitters.map(s => {
    const [x, , z] = point(s.u, s.d, 0);
    const out = [normal[0], -normal[1]];
    const yaw = Math.atan2(out[0], out[1]) + s.turn;
    // The mesh's thighs rest sitAt.under × height above its feet; lift them onto the seat.
    const lift = contactConfig.floor + stoolSeat - 0.245 * s.height;
    return { avatar: s.avatar, pose: "sit", position: [x, lift, z] as [number, number, number], yaw, height: s.height,
      source: "BREEZE contact booth crew (seated)" };
  });
}

/** Front-lit dark-green enamel with the bilingual title used by the enquiry booth. */
export function enquiryBoard(lifetime: { aborted: boolean }) {
  const width = 2048, height = 224;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext("2d")!;
  const packed = document.createElement("canvas");
  packed.width = width / 2; packed.height = height / 2;
  const relief = packed.getContext("2d", { willReadFrequently: true })!;
  const paint = () => {
    let seed = 0x3c71;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const enamel = g.createLinearGradient(0, 0, 0, height);
    enamel.addColorStop(0, "#344530"); enamel.addColorStop(1, "#27372b");
    g.fillStyle = enamel; g.fillRect(0, 0, width, height);
    g.strokeStyle = "#b4aa8a"; g.lineWidth = 3.2; g.strokeRect(19, 16, width - 38, height - 32);
    g.fillStyle = "#c5ae82"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.font = '700 139px "Gully Arimo", Arial, sans-serif';
    g.fillText("CONTACT US", width / 2, 124, width - 160);
    // The second, smaller line (the Contact reference): the Hindi heading and the site's own address after a slash.
    g.font = '600 56px "Gully Devanagari", "Nirmala UI", "Mangal", sans-serif';
    g.textAlign = "right";
    g.fillText("संपर्क करें", width / 2 - 34, 186);
    g.font = '400 50px "Gully Arimo", Arial, sans-serif';
    g.textAlign = "left";
    g.fillText("/  breezesnu.com", width / 2 - 6, 184);
    g.textAlign = "center";
    const wear = g.createLinearGradient(0, height * 0.61, 0, height);
    wear.addColorStop(0, "rgba(45,31,21,0)");
    wear.addColorStop(1, "rgba(45,31,21,0.34)");
    g.fillStyle = wear; g.fillRect(0, 0, width, height);
    for (let k = 0; k < 2800; k++) {
      const x = rand() * width, y = rand() * height;
      const scar = rand();
      g.fillStyle = `rgba(50,39,25,${0.10 + 0.60 * scar})`;
      g.fillRect(x, y, 1.2 + 6.2 * rand(), 0.72 + 3.9 * rand());
      if (scar > 0.91) {
        g.fillStyle = "rgba(186,150,89,0.45)";
        g.fillRect(x, y + 0.9, 1.0 + 5 * rand(), 0.85);
      }
    }
    for (let k = 0; k < 43; k++) {
      const x = 10 + rand() * (width - 20), run = 34 + rand() * 133, spread = 3 + rand() * 14;
      const streak = g.createLinearGradient(0, 3, 0, run);
      streak.addColorStop(0, "rgba(67,46,28,0.72)");
      streak.addColorStop(0.26, "rgba(58,43,29,0.43)");
      streak.addColorStop(1, "rgba(62,41,26,0)");
      g.fillStyle = streak;
      g.beginPath(); g.moveTo(x - spread, 3); g.lineTo(x + spread * 0.6, 3);
      g.quadraticCurveTo(x + spread * 0.21, run * 0.53, x + 1, run);
      g.quadraticCurveTo(x - 2.4, run * 0.60, x - spread, 3); g.fill();
    }
    for (let k = 0; k < 80; k++) {
      const x = 11 + rand() * (width - 22), y = height - 2 - rand() * (k % 6 ? 6 : 13);
      g.fillStyle = k % 3 ? "#51402f" : "#a17349";
      g.beginPath(); g.moveTo(x, height); g.lineTo(x + rand() * 15 + 1, height); g.lineTo(x + 3, y); g.fill();
    }
    for (let k = 0; k < 28; k++) {
      const x = 18 + rand() * (width - 36), y = 17 + rand() * 4, span = 3 + rand() * 11;
      g.fillStyle = k % 4 ? "#594432" : "#ac8955";
      g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x + span, y); g.lineTo(x + span * 0.51, y + 2 + rand() * 6); g.fill();
    }
    for (const x of [31, width - 31]) {
      for (const y of [23, height - 23]) {
        const oxide = g.createRadialGradient(x, y, 2, x + 4, y + 8, 39);
        oxide.addColorStop(0, "rgba(80,47,27,0.70)");
        oxide.addColorStop(1, "rgba(80,47,27,0)");
        g.fillStyle = oxide; g.fillRect(x - 44, y - 34, 88, 84);
      }
    }
    // Derive matching roughness and height from the already painted wear.
    relief.drawImage(canvas, 0, 0, packed.width, packed.height);
    const pixels = relief.getImageData(0, 0, packed.width, packed.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const r = pixels.data[i] / 255, green = pixels.data[i + 1] / 255, b = pixels.data[i + 2] / 255;
      const exposed = Math.max(0, r - green * 0.92);
      pixels.data[i] = Math.round(112 + 28 * (r + green + b) / 3 - 19 * exposed);
      pixels.data[i + 1] = Math.min(226, Math.round(129 + 64 * green + 40 * exposed + rand() * 16));
      pixels.data[i + 2] = 0; pixels.data[i + 3] = 255;
    }
    relief.putImageData(pixels, 0, 0);
  };
  paint();
  const texture = new THREE.CanvasTexture(canvas);
  const finish = new THREE.CanvasTexture(packed);
  finish.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  void loadSignFonts().then(() => {
    if (lifetime.aborted) return;
    paint();
    texture.needsUpdate = true;
    finish.needsUpdate = true;
  });
  return { texture, finish };
}
