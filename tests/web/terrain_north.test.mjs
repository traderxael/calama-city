import test from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../../web/vendor/three.module.min.js';
import { CHUQUI, HALES, elevationAt, buildNorthTerrain } from '../../web/src/world/TerrainNorth.js';
import { PlayerController } from '../../web/src/entities/PlayerController.js';
import { VehicleController } from '../../web/src/entities/VehicleController.js';

test('buildNorthTerrain covers the route corridor up to the Chuqui pit', () => {
  const mesh = buildNorthTerrain(THREE);
  assert.ok(mesh, 'north terrain mesh should exist');
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  assert.ok(bb.min.z < -20000, `minZ=${bb.min.z}`);
  assert.ok(bb.max.y > 450, `maxY=${bb.max.y} should reach mine rim height`);
  assert.ok(mesh.geometry.attributes.position.count > 2000);
});

test('buildNorthTerrain has no faces cutting across the Chuqui pit interior', () => {
  const mesh = buildNorthTerrain(THREE);
  const pos = mesh.geometry.attributes.position;
  const idx = mesh.geometry.index.array;
  for (let f = 0; f < idx.length; f += 3) {
    const cx = (pos.getX(idx[f]) + pos.getX(idx[f + 1]) + pos.getX(idx[f + 2])) / 3;
    const cz = (pos.getZ(idx[f]) + pos.getZ(idx[f + 1]) + pos.getZ(idx[f + 2])) / 3;
    const r = Math.hypot((cx - CHUQUI.cx) / CHUQUI.rx, (cz - CHUQUI.cz) / CHUQUI.rz);
    assert.ok(r > 1.0, `face centroid inside Chuqui pit r=${r.toFixed(2)} at (${cx|0},${cz|0})`);
    const rh = Math.hypot((cx - HALES.cx) / HALES.rx, (cz - HALES.cz) / HALES.rz);
    assert.ok(rh > 1.0, `face centroid inside Hales pit r=${rh.toFixed(2)}`);
  }
});

test('Player and Vehicle stand on elevated ground at the mine mirador (groundAt)', () => {
  const miradorZ = CHUQUI.cz + CHUQUI.rz + 180;
  const expected = elevationAt(CHUQUI.cx, miradorZ);
  assert.ok(expected > 450);

  const player = new PlayerController(THREE, { x: CHUQUI.cx, z: miradorZ, groundAt: elevationAt });
  player.teleportTo(CHUQUI.cx, miradorZ, null);
  assert.ok(Math.abs(player.mesh.position.y - expected) < 1, `player y=${player.mesh.position.y} expected ${expected}`);
  assert.ok(Math.abs(player.y - expected) < 1);

  const veh = new VehicleController(THREE, { variant: 'pickup_minera', x: CHUQUI.cx + 10, z: miradorZ, groundAt: elevationAt });
  assert.ok(Math.abs(veh.mesh.position.y - expected) < 2, `vehicle y=${veh.mesh.position.y} expected ~${expected}`);

  // City stays at y=0 (no regression for the existing map)
  const p0 = new PlayerController(THREE, { x: 0, z: 0, groundAt: elevationAt });
  p0.teleportTo(0, 0, null);
  assert.equal(p0.mesh.position.y, 0);
});
