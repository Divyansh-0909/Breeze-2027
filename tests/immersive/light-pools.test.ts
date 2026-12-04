import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import { LightPools } from "../../components/gullyverse-runtime/light-pools";
import type { Budget } from "../../components/gullyverse-runtime/device-tier";

const at = (pools: LightPools, x: number, z: number, frames = 30) => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, 8.9, z);
  for (let i = 0; i < frames; i++) pools.update(camera, 1 / 30);
  return pools.bound().filter(slot => slot.label).map(slot => slot.label).sort();
};

test("the pool registry binds the nearest pools for the camera and respects zone gates", () => {
  const pools = new LightPools({ tier: "low" } as Budget); // six slots
  pools.add({ x: 0, y: 11, z: -43.4 }, 15.5, "#9aa4b0", 0.3, { label: "screen" });
  pools.add({ x: 14.5, y: 18.4, z: -25.8 }, 13, "#c4883e", 2.6, { label: "balcony" });
  pools.add({ x: -11.5, y: 13.6, z: -49.2 }, 9, "#dbeaee", 0.75, { label: "back tube" });
  pools.add({ x: -2.4, y: 10.4, z: -11.8 }, 7.5, "#c4883e", 2, { label: "streetlamp", active: eye => eye.z > -24 });
  pools.add({ x: -14.9, y: 9.7, z: -31.1 }, 7, "#dbeaee", 1.1, { label: "events tube", active: eye => eye.x < -4 && eye.z < -22 });
  // At the gate: the streetlamp joins; the events tube is gated out.
  const gate = at(pools, 0, -8);
  assert.ok(gate.includes("streetlamp"));
  assert.ok(!gate.includes("events tube"));
  // At the events wall: the tube is bound, the streetlamp is gated out.
  const events = at(pools, -11, -31);
  assert.ok(events.includes("events tube"));
  assert.ok(!events.includes("streetlamp"));
  assert.equal(events.length, 3);
});

test("lamps in view stay lit at any distance, bind at full strength and only fade where a zone gates them", () => {
  const pools = new LightPools({ tier: "high" } as Budget);
  pools.portals = [{ z: -14.2, x: [-3, 3], y: [6.8, 12.4] }];
  const lane = [0, -4, -8, -12].map(z => pools.add({ x: 1.5, y: 11, z }, 7.2, "#ffcb91", 0.55, { label: `lane ${z}` }));
  pools.add({ x: -14, y: 10, z: -20 }, 5, "#ffcb91", 1, { label: "behind the wall" });
  const camera = new PerspectiveCamera(60, 16 / 9);
  // Far down the lane, looking along it: every lane lamp is bound, the far one included, and the lamp behind the
  // compound wall (not visible through the gate) takes no slot.
  camera.position.set(0, 8.9, 26); camera.lookAt(0, 8.9, -20); camera.updateMatrixWorld();
  pools.update(camera, 1 / 30);
  const bound = () => pools.bound().filter(slot => slot.label);
  assert.deepEqual(bound().map(s => s.label).sort(), lane.map(s => s.label).sort());
  // First frame in view: full weight at once (no fade-in as you approach).
  assert.ok(bound().every(s => s.weight === 1));
  // Turn round: out of view, the slots free at once.
  camera.lookAt(0, 8.9, 60); camera.updateMatrixWorld();
  pools.update(camera, 1 / 30);
  assert.equal(bound().length, 0);
});
