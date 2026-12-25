import test from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../../web/vendor/three.module.min.js';
import { CHUQUI, HALES, HALES_ACCESS, elevationAt, buildNorthTerrain } from '../../web/src/world/TerrainNorth.js';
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

test('north terrain mesh matches walkable elevationAt outside pits (player not buried/floating)', () => {
  const mesh = buildNorthTerrain(THREE);
  const pos = mesh.geometry.attributes.position;
  let xMinRow = 0;
  let zMinRow = 0;
  let rows = 0;
  for (let i = 0; i < pos.count; i++) {
    xMinRow = Math.min(xMinRow, pos.getX(i));
    zMinRow = Math.min(zMinRow, pos.getZ(i));
  }
  // descubrir NX y NZ a partir de la primera fila (z = zMin)
  let nx1 = 0;
  while (nx1 < pos.count && Math.abs(pos.getZ(nx1) - zMinRow) < 1e-3) nx1++;
  const NX = nx1 - 1;
  const NZ = Math.floor(pos.count / nx1) - 1;
  const xMax = pos.getX(NX);
  const zMax = pos.getZ(NZ * nx1);
  rows = NZ;
  assert.ok(rows > 0 && NX > 0);
  const dx = (xMax - xMinRow) / NX;
  const dz = (zMax - zMinRow) / NZ;
  const H = (i, j) => pos.getY(j * (NX + 1) + i);
  const meshYAt = (x, z) => {
    const fx = (x - xMinRow) / dx;
    const fz = (z - zMinRow) / dz;
    const i = Math.min(NX - 1, Math.max(0, Math.floor(fx)));
    const j = Math.min(NZ - 1, Math.max(0, Math.floor(fz)));
    const u = fx - i, v = fz - j;
    return H(i, j) * (1 - u) * (1 - v) + H(i + 1, j) * u * (1 - v)
         + H(i, j + 1) * (1 - u) * v + H(i + 1, j + 1) * u * v;
  };
  const probes = [
    [2650, -8507], [2600, -8700], [2850, -8507], [3000, -9465], [2500, -9000],
    [2700, -17200], [2900, -17400], [1500, -14000], [900, -6000], [2300, -15200],
    // Hales: antes la malla quedaba hasta ~68 m sobre/bajo el borde jugable y
    // enterraba el apron sur del rajo. El collado ahora se aplana a HALES.rimY.
    [HALES.cx, HALES.cz + HALES.rz], [HALES.cx, HALES.cz - HALES.rz],
    [HALES.cx, HALES.cz + HALES.rz + 40], [HALES.cx, HALES.cz + HALES.rz + 80],
    [HALES.cx, HALES.cz - HALES.rz - 40], [HALES.cx, HALES.cz - HALES.rz - 80],
    [HALES.cx - HALES.rx - 60, HALES.cz], [HALES.cx + HALES.rx + 60, HALES.cz],
    [HALES_ACCESS.x, HALES_ACCESS.z],
  ];
  for (const [x, z] of probes) {
    const err = Math.abs(meshYAt(x, z) - elevationAt(x, z));
    assert.ok(err < 1.6, `mesh off by ${err.toFixed(1)} m at (${x},${z})`);
  }
  // Explicit regression: both Hales rim points sit at the real shelf height ~209 m
  // (old mesh was ~+72/-67 m off), not just against a constant derived from the same formula.
  assert.ok(Math.abs(elevationAt(HALES.cx, HALES.cz + HALES.rz) - 209) < 1.5);
  assert.ok(Math.abs(elevationAt(HALES.cx, HALES.cz - HALES.rz) - 209) < 1.5);
  assert.ok(Math.abs(meshYAt(HALES.cx, HALES.cz + HALES.rz) - 209) < 2.5);
  assert.ok(Math.abs(meshYAt(HALES.cx, HALES.cz - HALES.rz) - 209) < 2.5);
  assert.ok(Math.abs(elevationAt(HALES_ACCESS.x, HALES_ACCESS.z) - 209) < 1.5);
  // El collado empalma sin saltos con la subida del desierto (r = 1.0 -> 1.45)
  let prevY = elevationAt(HALES.cx, HALES.cz + HALES.rz);
  for (let d = 10; d <= 1.45 * HALES.rz - HALES.rz; d += 10) {
    const y = elevationAt(HALES.cx, HALES.cz + HALES.rz + d);
    assert.ok(Math.abs(y - prevY) < 3.5, `Hales shelf seam jump at +${d} m: ${prevY.toFixed(1)} -> ${y.toFixed(1)}`);
    prevY = y;
  }
});

test('north terrain has a coarse horizon belt so the mirador never sees a mid-air edge', () => {
  const mesh = buildNorthTerrain(THREE);
  const outer = mesh.children.find((c) => c.isMesh && c.name === 'TerrenoNorteHorizonte');
  assert.ok(outer, 'outer horizon mesh should be attached to the north terrain');
  outer.geometry.computeBoundingBox();
  const bb = outer.geometry.boundingBox;
  assert.ok(bb.min.x <= -40000 && bb.max.x >= 40000, `outer X span ${bb.min.x}..${bb.max.x}`);
  assert.ok(bb.min.z <= -60000, `outer Z reaches horizon, minZ=${bb.min.z}`);
  const pos = outer.geometry.attributes.position;
  for (let i = 0; i < pos.count; i += 137) {
    assert.equal(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)), true);
  }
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
