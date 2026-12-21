import test from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../../web/vendor/three.module.min.js';
import { buildPitGeometry, buildMiningRegion, route24Graph } from '../../web/src/world/MiningRegion.js';
import { CHUQUI, HALES } from '../../web/src/world/TerrainNorth.js';

test('buildPitGeometry for Chuquicamata spans real radii and 1000 m depth in one geometry', () => {
  const geo = buildPitGeometry(THREE, CHUQUI);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  assert.ok(Math.abs((bb.min.x + bb.max.x) / 2 - CHUQUI.cx) < 200, `centerX=${(bb.min.x + bb.max.x) / 2}`);
  assert.ok(bb.max.x - bb.min.x > CHUQUI.rx * 2, 'width at least pit diameter');
  assert.ok(bb.max.x - bb.min.x < CHUQUI.rx * 2.5, 'width not wildly beyond apron');
  assert.ok(bb.max.z - bb.min.z > CHUQUI.rz * 2);
  assert.ok(Math.abs(bb.min.y - (CHUQUI.rimY - CHUQUI.depthM)) < 15, `minY=${bb.min.y} expected ~${CHUQUI.rimY - CHUQUI.depthM}`);
  assert.ok(bb.max.y > CHUQUI.rimY - 10 && bb.max.y < CHUQUI.rimY + 30, `maxY=${bb.max.y}`);
  const n = geo.attributes.position.count;
  assert.ok(n > 10000 && n < 150000, `vertex count ${n}`);
  for (let i = 0; i < geo.attributes.position.array.length; i += 997) {
    assert.equal(Number.isFinite(geo.attributes.position.array[i]), true);
  }
});

test('buildMiningRegion exposes real pit outlines and animates a larger CAEX fleet without NaN', () => {
  const reg = buildMiningRegion(THREE);
  assert.equal(reg.pitOutline.cx, CHUQUI.cx);
  assert.equal(reg.pitOutline.cz, CHUQUI.cz);
  assert.equal(reg.pitOutline.rx, CHUQUI.rx);
  assert.equal(reg.halesOutline.cx, HALES.cx);
  assert.ok(reg.caexCount >= 10, `caexCount=${reg.caexCount}`);

  reg.update(2.0, 1.5);
  reg.group.traverse((o) => {
    if (o.isMesh) {
      assert.equal(Number.isFinite(o.position.x + o.position.y + o.position.z), true);
    }
  });
  // CAEX must stay inside its own pit ellipse (Chuqui or Hales, with margin)
  for (const c of reg.caexUnits || []) {
    const p = c.mesh.position;
    const rChuqui = Math.hypot((p.x - CHUQUI.cx) / CHUQUI.rx, (p.z - CHUQUI.cz) / CHUQUI.rz);
    const rHales = Math.hypot((p.x - HALES.cx) / HALES.rx, (p.z - HALES.cz) / HALES.rz);
    assert.ok(rChuqui < 1.05 || rHales < 1.05, `CAEX outside pits chuqui=${rChuqui} hales=${rHales}`);
  }
});

test('route24Graph connects sequentially from city edge to Chuqui mirador', () => {
  const base = 1000;
  const { nodes, edges } = route24Graph(base);
  assert.ok(nodes.length >= 10);
  assert.ok(edges.length >= 5);
  for (const [u, v, roadIdx] of edges) {
    assert.equal(roadIdx, -1);
    assert.equal(Math.abs(v - u), 1, 'sequential connection (ida y vuelta)');
    assert.ok(u >= base && v < base + nodes.length / 2);
  }
  // Forward chain exists: every node except last has an outgoing edge to next
  for (let i = 0; i < nodes.length / 2 - 1; i++) {
    assert.ok(edges.some(([u, v]) => u === base + i && v === base + i + 1), `missing forward edge ${i}`);
  }
  const last = nodes.length / 2 - 1;
  const lx = nodes[last * 2], lz = nodes[last * 2 + 1];
  assert.ok(Math.abs(lx - CHUQUI.cx) < 200 && Math.abs(lz - (CHUQUI.cz + CHUQUI.rz + 180)) < 300, `last node (${lx},${lz})`);
  // Nodes every ~800-1200 m along the route (drivable segments, not one 14 km jump)
  for (let i = 1; i < nodes.length / 2; i++) {
    const d = Math.hypot(nodes[i * 2] - nodes[(i - 1) * 2], nodes[i * 2 + 1] - nodes[(i - 1) * 2 + 1]);
    assert.ok(d > 300 && d < 1600, `segment ${i} length ${d}`);
  }
});
