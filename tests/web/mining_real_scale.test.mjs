import test from 'node:test';
import assert from 'node:assert/strict';

import { latLonToWorld } from '../../web/src/ui/MapGPS.js';
import {
  CHUQUI,
  HALES,
  elevationAt,
  pitBowlY,
  ROUTE24_POINTS,
} from '../../web/src/world/TerrainNorth.js';
import { EXPANDED_LANDMARKS } from '../../web/src/world/MiningRegion.js';

test('Chuquicamata real-scale constants match OSM bbox transformed from Plaza 23 de Marzo', () => {
  // OSM landuse quarry "Mina Chuquicamata": bbox lon -68.91518..-68.88477, lat -22.30347..-22.25615
  const c = latLonToWorld(-22.27981, -68.899975);
  assert.ok(Math.abs(CHUQUI.cx - c.x) < 150, `cx=${CHUQUI.cx} expected ~${c.x}`);
  assert.ok(Math.abs(CHUQUI.cz - c.z) < 150, `cz=${CHUQUI.cz} expected ~${c.z}`);
  assert.ok(CHUQUI.rx > 1400 && CHUQUI.rx < 1700, `rx=${CHUQUI.rx} (OSM width ~3.1km)`);
  assert.ok(CHUQUI.rz > 2400 && CHUQUI.rz < 2800, `rz=${CHUQUI.rz} (OSM height ~5.2km)`);
  assert.equal(CHUQUI.depthM, 1000);
  // South rim is ~17.6 km north of the plaza: a real trip, not the old compressed 4.8 km
  assert.ok(CHUQUI.cz + CHUQUI.rz < -16000, `south rim z=${CHUQUI.cz + CHUQUI.rz}`);
});

test('Ministro Hales sits at its OSM quarry bbox, not the old compressed spot', () => {
  const c = latLonToWorld(-22.38092, -68.91359);
  assert.ok(Math.abs(HALES.cx - c.x) < 150, `cx=${HALES.cx} expected ~${c.x}`);
  assert.ok(Math.abs(HALES.cz - c.z) < 150, `cz=${HALES.cz} expected ~${c.z}`);
  assert.ok(HALES.rz > 1000 && HALES.rx > 600);
});

test('EXPANDED_LANDMARKS spawn on the south rim mirador of the real pit', () => {
  const chuqui = EXPANDED_LANDMARKS.find((l) => l.kind === 'chuquicamata');
  assert.ok(chuqui);
  assert.equal(chuqui.cx, CHUQUI.cx);
  assert.equal(chuqui.cz, CHUQUI.cz);
  assert.ok(chuqui.spawnZ < -16000 && chuqui.spawnZ > CHUQUI.cz + CHUQUI.rz, `spawnZ=${chuqui.spawnZ}`);
  assert.ok(Math.abs(chuqui.spawnX - CHUQUI.cx) < 50);
});

test('elevationAt is flat in the city and rises toward the mine latitude', () => {
  assert.equal(elevationAt(0, 0), 0);
  assert.equal(elevationAt(500, -3000), 0);
  const rim = elevationAt(CHUQUI.cx, CHUQUI.cz + CHUQUI.rz + 100);
  assert.ok(rim > 450 && rim <= 600, `rim elevation=${rim}`);
  // The game ground reaches the real rim height right at the south rim, not only at pit center
  const southRim = elevationAt(CHUQUI.cx, CHUQUI.cz + CHUQUI.rz - 5);
  assert.ok(Math.abs(southRim - CHUQUI.rimY) < 12, `south rim ground=${southRim} vs rimY=${CHUQUI.rimY}`);
  // Inside the pit the ground descends toward the bottom (rim - 1000 m)
  const bottom = elevationAt(CHUQUI.cx, CHUQUI.cz);
  assert.ok(bottom < -300, `pit bottom=${bottom}`);
  assert.equal(pitBowlY(CHUQUI, 1), CHUQUI.rimY);
  assert.equal(pitBowlY(CHUQUI, 0), CHUQUI.rimY - CHUQUI.depthM);
});

test('Route 24 points run from the city edge to the Chuqui south rim, avoiding Hales pit', () => {
  assert.ok(ROUTE24_POINTS.length >= 5);
  assert.ok(ROUTE24_POINTS[0][1] > -3400, 'starts at city north edge');
  const last = ROUTE24_POINTS[ROUTE24_POINTS.length - 1];
  assert.ok(Math.abs(last[0] - CHUQUI.cx) < 400 && Math.abs(last[1] - (CHUQUI.cz + CHUQUI.rz + 180)) < 400);
  for (const [x, z] of ROUTE24_POINTS) {
    const r = Math.hypot((x - HALES.cx) / HALES.rx, (z - HALES.cz) / HALES.rz);
    assert.ok(r > 1.05, `route point (${x},${z}) inside Hales pit r=${r}`);
  }
});
