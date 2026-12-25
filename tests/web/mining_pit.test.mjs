import test from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../../web/vendor/three.module.min.js';
import { buildPitGeometry, buildMiningRegion, route24Graph } from '../../web/src/world/MiningRegion.js';
import { SpatialGrid } from '../../web/src/physics/SpatialGrid.js';
import {
  CHUQUI, HALES, HALES_ACCESS, MIRADOR, elevationAt, pitBowlY, pitRadius,
} from '../../web/src/world/TerrainNorth.js';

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

test('Mirador overhangs the real south rim and its spawn is on the deck', async () => {
  const { MIRADOR } = await import('../../web/src/world/TerrainNorth.js');
  const { EXPANDED_LANDMARKS } = await import('../../web/src/world/MiningRegion.js');
  const rimZ = CHUQUI.cz + CHUQUI.rz;
  assert.ok(Math.abs(MIRADOR.z - rimZ) < 1, 'deck centered on the south rim');
  assert.ok(MIRADOR.deckY >= CHUQUI.rimY && MIRADOR.deckY <= CHUQUI.rimY + 3);
  assert.equal(elevationAt(MIRADOR.x, MIRADOR.z), MIRADOR.deckY);
  assert.equal(elevationAt(MIRADOR.x, MIRADOR.z - 29), MIRADOR.deckY, 'deck extends over the pit');
  assert.ok(pitBowlY(CHUQUI, 0.98) < MIRADOR.deckY - 20, '20 m past rim the wall has dropped steeply');
  const chuqui = EXPANDED_LANDMARKS.find((l) => l.kind === 'chuquicamata');
  assert.ok(Math.abs(chuqui.spawnX - MIRADOR.x) < 2);
  assert.ok(chuqui.spawnZ > MIRADOR.z - MIRADOR.halfZ && chuqui.spawnZ < MIRADOR.z + MIRADOR.halfZ,
    `spawn should sit on the deck (spawnZ=${chuqui.spawnZ}, deck ${MIRADOR.z - MIRADOR.halfZ}..${MIRADOR.z + MIRADOR.halfZ})`);
});

test('Chuqui exterior apron hugs the south terrain instead of burying the mirador', () => {
  const geo = buildPitGeometry(THREE, CHUQUI);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  const mirZ = CHUQUI.cz + CHUQUI.rz + 180;
  const rc = new THREE.Raycaster(
    new THREE.Vector3(CHUQUI.cx, CHUQUI.rimY + 200, mirZ),
    new THREE.Vector3(0, -1, 0),
  );
  const hits = rc.intersectObject(mesh, false);
  assert.ok(hits.length > 0, 'pit mesh should cover the mirador area with its apron');
  const topY = hits[0].point.y;
  const groundY = elevationAt(CHUQUI.cx, mirZ);
  assert.ok(
    topY <= groundY + 1.2,
    `apron floats ${ (topY - groundY).toFixed(1) } m above the mirador ground (apron=${topY.toFixed(1)}, ground=${groundY.toFixed(1)})`,
  );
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

test('route24Graph connects city edge → Chuqui mirador and branches to Hales access', () => {
  const base = 1000;
  const g = route24Graph(base);
  const { nodes, edges, points, accessPoints } = g;
  const nodeCount = nodes.length / 2;
  assert.ok(nodeCount >= 15);
  assert.ok(edges.length >= 20);
  assert.ok(points.length >= 8, 'subdivided Ruta 24 points');
  assert.ok(accessPoints.length >= 4, 'subdivided Hales access points');

  const routeEdge = (u, v) => edges.some(([a, b, rc]) => rc === -1 && a === u && b === v);
  for (let i = 0; i < points.length - 1; i++) {
    assert.ok(routeEdge(base + i, base + i + 1), `missing forward Ruta 24 edge ${i}`);
    assert.ok(routeEdge(base + i + 1, base + i), `missing reverse Ruta 24 edge ${i}`);
  }
  // Route last node = Mirador deck approach, NOT Hales access terminal
  const lastRoute = points[points.length - 1];
  assert.ok(Math.abs(lastRoute[0] - MIRADOR.x) < 2 && Math.abs(lastRoute[1] - (MIRADOR.z + 16)) < 2,
    `last route point (${lastRoute})`);
  const lastAccess = accessPoints[accessPoints.length - 1];
  assert.ok(Math.abs(lastAccess[0] - HALES_ACCESS.x) < 1 && Math.abs(lastAccess[1] - HALES_ACCESS.z) < 1);

  // Access branch: accessPoints[0] is the shared Ruta 24 junction [620,-10900],
  // already present as a route node; branch nodes start at accessPoints[1].
  const branchBase = base + points.length;
  const branchNodes = accessPoints.length - 1;
  assert.equal(nodeCount, points.length + branchNodes, 'access start must reuse the route junction node');
  assert.equal(g.joinIndex >= 0, true);
  assert.ok(Math.abs(points[g.joinIndex][0] - 620) < 5 && Math.abs(points[g.joinIndex][1] + 10900) < 5,
    `join node should be [620,-10900], got ${points[g.joinIndex]}`);
  assert.ok(Math.abs(accessPoints[0][0] - points[g.joinIndex][0]) < 1 && Math.abs(accessPoints[0][1] - points[g.joinIndex][1]) < 1);
  assert.ok(edges.some(([a, b, rc]) => rc === -2 && a === base + g.joinIndex && b === branchBase), 'branch joins Ruta 24');
  assert.ok(edges.some(([a, b, rc]) => rc === -2 && a === branchBase && b === base + g.joinIndex), 'branch joins Ruta 24 bidirectionally');
  for (let i = 0; i < branchNodes - 1; i++) {
    assert.ok(edges.some(([a, b, rc]) => rc === -2 && a === branchBase + i && b === branchBase + i + 1), `access edge ${i}`);
    assert.ok(edges.some(([a, b, rc]) => rc === -2 && a === branchBase + i + 1 && b === branchBase + i), `reverse access edge ${i}`);
  }

  // Every edge must reference valid synthetic nodes and every node must be reachable
  for (const [u, v, rc] of edges) {
    assert.ok(Number.isInteger(u) && Number.isInteger(v));
    assert.ok(u >= base && u < base + nodeCount && v >= base && v < base + nodeCount, `edge out of range ${u},${v}`);
    assert.ok(rc === -1 || rc === -2, `unexpected roadIdx ${rc}`);
  }

  // Neither Ruta 24 nor the Hales access crosses a pit interior
  for (const poly of [points, accessPoints]) {
    for (let i = 0; i < poly.length - 1; i++) {
      const [ax, az] = poly[i];
      const [bx, bz] = poly[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 20));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        assert.ok(pitRadius(CHUQUI, x, z) > 1.002, `route enters Chuqui pit at (${x|0},${z|0})`);
        assert.ok(pitRadius(HALES, x, z) > 1.002, `route enters Hales pit at (${x|0},${z|0})`);
      }
    }
  }
  // Nodes every ~300-1600 m (drivable segments, not one 14 km jump)
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    assert.ok(d > 300 && d < 1600, `segment ${i} length ${d}`);
  }
});

test('route24Graph stitches to the nearest OSM node when an osmGraph is supplied', () => {
  // Fake OSM graph: node 0 at (0,0), node 1 near Ruta 24 start (1150,-3270)
  const osm = { nodes: [0, 0, 1150, -3270], edges: [[0, 1, 0, 0]] };
  const g = route24Graph(2, osm);
  const join = g.edges.find(([u, v, rc]) => rc === -3 && u === 1 && v === 2);
  assert.ok(join, `expected OSM stitch edge 1<->base, got ${JSON.stringify(g.edges.filter(e => e[2] === -3))}`);
  assert.ok(g.edges.some(([u, v, rc]) => rc === -3 && u === 2 && v === 1));
});

test('pit floor and apron align with walkable elevationAt (no +1 m float)', () => {
  for (const pit of [CHUQUI, HALES]) {
    const geo = buildPitGeometry(THREE, pit);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld(true);
    for (const r of [0.05, 0.12, 0.45, 0.7]) {
      for (const a of [0.3, 1.7, 3.0, 4.6]) {
        const x = pit.cx + Math.cos(a) * pit.rx * r;
        const z = pit.cz + Math.sin(a) * pit.rz * r;
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x, pit.rimY + 300, z),
          new THREE.Vector3(0, -1, 0),
        ).intersectObject(mesh, false);
        assert.ok(hits.length > 0, `pit mesh has a hole at r=${r}`);
        const diff = hits[0].point.y - elevationAt(x, z);
        // El fondo (r<=0.15) coincide exacto; en laderas la malla de bancos
        // (64 segmentos angulares + 50 anillos) queda <1.4 m sobre la cota
        // continua: nunca el viejo desfase de +1 m flotante en todo el rajo.
        if (r <= 0.15) {
          assert.ok(Math.abs(diff) < 0.1, `pit floor off by ${diff.toFixed(2)} m at r=${r} (${pit.cx})`);
        } else {
          assert.ok(diff > -0.2 && diff < 1.4, `pit surface off by ${diff.toFixed(2)} m at r=${r} (${pit.cx})`);
        }
      }
    }
    // Falda exterior: empalma ~0.35 m sobre elevationAt (antes el borde del
    // rajo quedaba elevado hasta 1 m y el apron en voladizo sobre el terreno).
    for (const r of [1.03, 1.12, 1.2]) {
      for (const a of [0.5, 2.2, 4.1]) {
        const x = pit.cx + Math.cos(a) * pit.rx * r;
        const z = pit.cz + Math.sin(a) * pit.rz * r;
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x, pit.rimY + 300, z),
          new THREE.Vector3(0, -1, 0),
        ).intersectObject(mesh, false);
        assert.ok(hits.length > 0, `apron has a hole at r=${r}`);
        const diff = hits[0].point.y - elevationAt(x, z);
        // El empalme del collado de Hales es empinado: la cuerda entre anillos
        // (1.17→1.22 = 36 m) puede quedar ~1 m sobre la cota continua.
        assert.ok(diff > -0.2 && diff < 1.6, `apron off by ${diff.toFixed(2)} m at r=${r} (${pit.cx})`);
      }
    }
  }
  assert.equal(pitBowlY(CHUQUI, 0.1), CHUQUI.rimY - CHUQUI.depthM);
  assert.equal(pitBowlY(HALES, 0.1), HALES.rimY - HALES.depthM);
});

test('Mining colliders leave spawns clear, block mirador rails and Hales garita', () => {
  const grid = new SpatialGrid(32);
  buildMiningRegion(THREE, grid);

  const halesSpawn = grid.resolveCircle(HALES_ACCESS.spawnX, HALES_ACCESS.spawnZ, 0.9);
  assert.equal(halesSpawn.hit, false, 'Hales spawn must be outside the garita collider');
  assert.ok(Math.abs(elevationAt(HALES_ACCESS.x, HALES_ACCESS.z) - HALES.rimY) < 2,
    'Hales access must sit on the flattened rim shelf, not a 68 m slope');
  assert.ok(pitRadius(HALES, HALES_ACCESS.x, HALES_ACCESS.z) > 1.2, 'Hales access outside pit');

  const mirSpawn = grid.resolveCircle(MIRADOR.spawnX, MIRADOR.spawnZ, 0.9);
  assert.equal(mirSpawn.hit, false, 'Mirador spawn must be walkable on the deck');

  const mx = MIRADOR.x, mz = MIRADOR.z;
  const blocked = [
    [mx, mz - 28.5], // north edge over the pit (previous 38 m gap fixed)
    [mx - 30, mz - 28.5],
    [mx + 30, mz - 28.5],
    [mx - 90.5, mz], // side rails
    [mx + 90.5, mz],
    [mx + 50, mz + 28.5], // south rail outside the access gap
    [mx - 50, mz + 28.5],
    [HALES.cx + HALES.rx + 240 - 8, HALES.cz], // inside garita
  ];
  for (const [x, z] of blocked) {
    const r = grid.resolveCircle(x, z, 0.5);
    assert.equal(r.hit, true, `expected railing/garita collision at (${x.toFixed(1)}, ${z.toFixed(1)})`);
  }
  const gap = grid.resolveCircle(mx, mz + 28.5, 0.5);
  assert.equal(gap.hit, false, 'south access gap must stay open to enter the mirador');
});
