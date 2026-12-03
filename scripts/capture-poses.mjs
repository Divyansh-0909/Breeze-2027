// Captures fixed camera poses (?reviewCamera) for before / after comparisons.
//   node scripts/capture-poses.mjs <out folder> <poses: accommodation | path to json>
// Each pose: { name, eye: [x,y,z], at: [x,y,z], fov }. Uses BREEZE_BASE_URL (default http://127.0.0.1:3001) and CHROME_PATH.
import { chromium } from "playwright";
import * as THREE from "three";
import fs from "node:fs";
import path from "node:path";

const [, , out = "screenshots/poses", which = "accommodation", extra = ""] = process.argv;
const base = process.env.BREEZE_BASE_URL ?? "http://127.0.0.1:3001";
// The accommodation wall: centre (-16.884, 8.97, -17.546), facing (0.947, 0, 0.3214); r = viewer's right along the wall.
const c = [-16.884, -17.546], f = [0.947, 0.3214], r = [0.3214, -0.947];
const wall = (s, d) => [c[0] + r[0] * s + f[0] * d, c[1] + r[1] * s + f[1] * d];
const pose = (name, s, d, y, ts, ty, fov) => {
  const [ex, ez] = wall(s, d), [ax, az] = wall(ts, 0);
  return { name, eye: [ex, y, ez], at: [ax, ty, az], fov };
};
const sets = {
  accommodation: [
    pose("close", 0.9, 0.7, 8.45, 1.0, 8.15, 60),   // 0.7 m: base of the wall beside the boards and the check-in strip
    pose("medium", 0.7, 3.0, 8.75, 0.7, 8.55, 60),  // 3 m: door, boards, window
    pose("long", 0.6, 8.0, 8.88, 0.6, 8.6, 60),     // 8 m: the whole façade and the ground in front
  ],
};
const poses = sets[which] ?? JSON.parse(fs.readFileSync(which, "utf8"));
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
for (const p of poses) {
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(...p.eye); cam.lookAt(...p.at);
  const q = cam.quaternion;
  const value = [...p.eye, q.x, q.y, q.z, q.w, p.fov].map(v => v.toFixed(5)).join(",");
  await page.goto(`${base}/runtime-preview/cypher?start=accommodation&stay=open${extra}&reviewCamera=${value}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => performance.getEntriesByName("breeze:world-ready").length > 0, null, { timeout: 280000 });
  await page.waitForFunction(() => !document.body.innerText.includes("LOADING"), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const file = path.join(out, `accommodation-${p.name}.png`);
  await page.screenshot({ path: file });
  console.log(file);
}
await browser.close();
