import { test } from "node:test";
import assert from "node:assert/strict";
import { TIERS } from "../src/stats.js";
import { VOXEL_BOX, VOXEL_JS, voxels } from "../src/voxel.js";

const FILLS = { X: "#ff7a2f", o: "#b8306f", "#": "#8f8aa3" };

test("the page draws rank icons exactly like the server", () => {
  const source = VOXEL_JS.slice(0, VOXEL_JS.indexOf("\n(function(){"));
  const page = new Function(`${source};return voxels`)() as typeof voxels;
  for (const t of TIERS)
    for (const yaw of [-0.5, 0.4, 1.9, 3.3, 5.1]) assert.equal(page(t.sprite, FILLS, "#1a1030", yaw), voxels(t.sprite, FILLS, "#1a1030", yaw));
});

test("light comes from the left at every angle", () => {
  for (const yaw of [-0.5, 0.5, 2.6, 3.7]) {
    const faces = [...voxels(["X"], { X: "#ffffff" }, "#000000", yaw).matchAll(/d="M([^"]*)Z" fill="rgb\((\d+)/g)].slice(0, 2)
      .map((m) => ({ x: m[1].split("L").reduce((n, p) => n + parseFloat(p), 0), light: +m[2] }))
      .sort((a, b) => a.x - b.x);
    assert.ok(faces[0].light > faces[1].light, `yaw ${yaw}`);
  }
});

test("rank icons stay inside their box at every angle", () => {
  const [x, y, w, h] = VOXEL_BOX.split(" ").map(Number);
  for (const t of TIERS)
    for (let yaw = 0; yaw < 6.3; yaw += 0.2)
      for (const [, px, py] of voxels(t.sprite, FILLS, "#1a1030", yaw).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g))
        assert.ok(+px >= x && +px <= x + w && +py >= y && +py <= y + h, `${t.title} at ${yaw}: ${px} ${py}`);
});
