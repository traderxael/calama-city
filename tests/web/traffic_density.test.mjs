import test from 'node:test';
import assert from 'node:assert/strict';

import * as THREE from '../../web/vendor/three.module.min.js';
import { densityAt, pedDensityAt, isShiftWindow } from '../../web/src/entities/TrafficDensity.js';
import { TrafficAndPeds } from '../../web/src/entities/TrafficAndPeds.js';

test('densityAt follows Calama rhythm: quiet night, shift peaks, evening rush', () => {
  assert.ok(densityAt(3, 'city') < 0.25, `3am city=${densityAt(3, 'city')}`);
  assert.ok(densityAt(7.5, 'city') > 0.55, `7:30 city=${densityAt(7.5, 'city')}`);
  assert.ok(densityAt(12.5, 'city') > 0.35);
  assert.ok(densityAt(18.5, 'city') > 0.7, `18:30 city=${densityAt(18.5, 'city')}`);
  assert.ok(densityAt(23, 'city') < 0.3);
  // Ruta minera: peaks are the shift changes
  assert.ok(densityAt(7, 'route') > 0.65);
  assert.ok(densityAt(19.5, 'route') > 0.65);
  assert.ok(densityAt(3, 'route') < 0.25);
  assert.ok(densityAt(15, 'route') < densityAt(7, 'route'));
});

test('pedDensityAt peaks at lunch/evening and is near zero at night', () => {
  assert.ok(pedDensityAt(3) < 0.2);
  assert.ok(pedDensityAt(13) > 0.55);
  assert.ok(pedDensityAt(18.5) > 0.65);
});

test('isShiftWindow covers 07:00 and 19:00 mining shift changes', () => {
  assert.equal(isShiftWindow(7.2), true);
  assert.equal(isShiftWindow(19.2), true);
  assert.equal(isShiftWindow(12), false);
  assert.equal(isShiftWindow(3), false);
});

function fakeMapWithRoute() {
  // City square 0..200 plus a route chain heading north (roadIdx=-1)
  const nodes = [0, 0, 200, 0, 200, 200, 0, 200];
  const edges = [
    [0, 1, 0, 0], [1, 2, 0, 0], [2, 3, 0, 0], [3, 0, 0, 0],
    [1, 0, 0, 0], [2, 1, 0, 0], [3, 2, 0, 0], [0, 3, 0, 0],
  ];
  const base = 4;
  const routePts = [[100, -900], [100, -1900], [100, -2900]];
  routePts.forEach(([x, z]) => nodes.push(x, z));
  for (let i = 0; i < routePts.length - 1; i++) {
    edges.push([base + i, base + i + 1, -1, 0]);
    edges.push([base + i + 1, base + i, -1, 0]);
  }
  return { graph: { nodes, edges }, signals: [], plazas: [], parks: [] };
}

test('TrafficAndPeds activates fewer city cars at night than at rush hour, route cars always assigned', () => {
  const night = new TrafficAndPeds(THREE, fakeMapWithRoute(), null, {
    maxCars: 20, maxPeds: 10, clock: { hour: 3 },
  });
  const routeCarsNight = night.cars.filter((c) => c.route);
  assert.ok(routeCarsNight.length >= 2 && routeCarsNight.length <= 6, `route cars=${routeCarsNight.length}`);
  for (const c of routeCarsNight) {
    assert.ok([ 'bus_minero', 'pickup_minera' ].includes(c.vehicle.variant), `route variant ${c.vehicle.variant}`);
  }
  night.update(0.1, 100, -900, 100, null);
  const activeNight = night.cars.filter((c) => !c.route && c.vehicle.mesh.visible).length;
  assert.ok(activeNight <= 6, `night active city cars=${activeNight}`);

  const rush = new TrafficAndPeds(THREE, fakeMapWithRoute(), null, {
    maxCars: 20, maxPeds: 10, clock: { hour: 18.5 },
  });
  rush.update(0.1, 100, 100, 100, null);
  const activeRush = rush.cars.filter((c) => !c.route && c.vehicle.mesh.visible).length;
  assert.ok(activeRush > activeNight, `rush active=${activeRush} should exceed night=${activeNight}`);
});

test('TrafficAndPeds scales active Ruta 24 vehicles with shift density and keeps them on the route', () => {
  const night = new TrafficAndPeds(THREE, fakeMapWithRoute(), null, {
    maxCars: 20, maxPeds: 10, clock: { hour: 3 },
  });
  const routeNight = night.cars.filter((c) => c.route);
  const nightBefore = routeNight.map((c) => [c.vehicle.x, c.vehicle.z]);
  night.update(0.2, 0, 0, 0, null);
  const nightMoved = routeNight.filter((c, i) => Math.hypot(c.vehicle.x - nightBefore[i][0], c.vehicle.z - nightBefore[i][1]) > 0.05).length;
  assert.equal(nightMoved, 1, `night should run only the minimal route car, moved=${nightMoved}`);

  const rush = new TrafficAndPeds(THREE, fakeMapWithRoute(), null, {
    maxCars: 20, maxPeds: 10, clock: { hour: 7 },
  });
  const routeRush = rush.cars.filter((c) => c.route);
  const rushBefore = routeRush.map((c) => [c.vehicle.x, c.vehicle.z]);
  rush.update(0.2, 0, 0, 0, null);
  const rushMoved = routeRush.filter((c, i) => Math.hypot(c.vehicle.x - rushBefore[i][0], c.vehicle.z - rushBefore[i][1]) > 0.05).length;
  assert.ok(rushMoved >= 4 && rushMoved <= routeRush.length, `07:00 shift should run most route cars, moved=${rushMoved}`);
  assert.ok(rushMoved > nightMoved);
  for (const c of rush.cars.filter((x) => x.route)) {
    const z = c.vehicle.z;
    assert.ok(z < 80, `route car escaped to city z=${z}`);
  }
});

test('route and city vehicle fleets stay confined to their own road domains across junctions', () => {
  // Ciudad real (roadIdx=0) + empalme -3 + Ruta 24 (-1) + ramal Hales (-2)
  const nodes = [0, 0, 200, 0, 200, 200, 0, 200, 100, 60, 100, 0, 100, -900, 100, -1900, 100, -2900, 500, -900];
  const edges = [
    [0, 1, 0, 0], [1, 0, 0, 0], [1, 2, 0, 0], [2, 1, 0, 0],
    [2, 3, 0, 0], [3, 2, 0, 0], [3, 0, 0, 0], [0, 3, 0, 0],
    [4, 5, -3, 0], [5, 4, -3, 0], // empalme OSM -> base Ruta 24
    [5, 6, -1, 0], [6, 5, -1, 0],
    [6, 7, -1, 0], [7, 6, -1, 0],
    [7, 8, -1, 0], [8, 7, -1, 0],
    [6, 9, -2, 0], [9, 6, -2, 0], // ramal Hales desde el cruce de la Ruta 24
  ];
  const map = { graph: { nodes, edges }, signals: [], plazas: [], parks: [] };
  const traffic = new TrafficAndPeds(THREE, map, null, { maxCars: 20, maxPeds: 0, clock: { hour: 7 } });
  const roadOf = (a, b) => edges.find(([u, v]) => u === a && v === b)?.[2];
  let sawJunction = false;
  let sawReturnToBase = false;
  for (let step = 0; step < 1800; step++) {
    traffic.update(0.5, 100, 0, step * 0.5, null);
    for (const c of traffic.cars) {
      const r = roadOf(c.fromNode, c.toNode);
      if (c.route) {
        assert.equal(r, -1, `route car escaped onto roadIdx=${r} (${c.fromNode}->${c.toNode}) at t=${step * 0.5}s`);
        if (c.fromNode === 6 || c.toNode === 6) sawJunction = true;
        if (c.fromNode === 5 && c.toNode === 6) sawReturnToBase = true;
      } else {
        assert.ok(r >= 0, `city car entered synthetic roadIdx=${r} (${c.fromNode}->${c.toNode})`);
      }
    }
  }
  assert.ok(sawJunction, 'simulation should exercise the Ruta 24 / Hales junction');
  assert.ok(sawReturnToBase, 'simulation should exercise a route-car turnaround at the city end');
});

test('city cars are not spawned on synthetic edges when no urban edge exists', () => {
  const nodes = [0, 0, 0, -1000, 0, -2000, 100, -1000];
  const edges = [
    [0, 1, -1, 0], [1, 0, -1, 0], [1, 2, -1, 0], [2, 1, -1, 0],
    [1, 3, -2, 0], [3, 1, -2, 0],
  ];
  const traffic = new TrafficAndPeds(THREE, { graph: { nodes, edges }, signals: [], plazas: [], parks: [] }, null, {
    maxCars: 6, maxPeds: 0,
  });
  assert.equal(traffic.cityCarCount, 0);
  assert.ok(traffic.cars.length > 0 && traffic.cars.every((c) => c.route),
    'only route cars should be created if there are no urban edges');
  assert.equal(traffic.vehicles.length, traffic.cars.length);
});

test('density-hidden cars do not act as stopped leaders that block active traffic', () => {
  const traffic = new TrafficAndPeds(THREE, fakeMapWithRoute(), null, {
    maxCars: 6, maxPeds: 0, clock: { hour: 3 }, // city limit = 1 active car
  });
  const active = traffic.cars[0];
  const hidden = traffic.cars[1];
  assert.equal(active.route, false);
  assert.equal(hidden.route, false);
  // Both on city edge 0->1 (200 m); hidden car frozen 8 m ahead of active car
  active.fromNode = 0; active.toNode = 1; active.progress = 0.20; active.speed = 8;
  hidden.fromNode = 0; hidden.toNode = 1; hidden.progress = 0.24; hidden.speed = 8;
  for (let i = 0; i < 25; i++) traffic.update(0.05, 0, 0, 1.0 + i * 0.05, null);
  assert.equal(hidden.vehicle.mesh.visible, false, 'hidden density car should stay hidden at night');
  assert.ok(active.speed > 3, `active car was blocked by hidden frozen car: speed=${active.speed}`);
  assert.ok(active.progress > hidden.progress + 0.005, `active car should pass the hidden slot: progress=${active.progress}`);
  assert.ok(Math.abs(hidden.progress - 0.24) < 1e-6, 'inactive car must stay frozen');
});

test('_pickSpawnEdge only returns real urban edges whose distance is inside [min,max]', () => {
  const nodes = [0, 60, 0, 0, 0, -60, 0, -120];
  const edges = [
    [0, 1, 0, 1], // city edge, start distance 60
    [1, 2, 0, 1], // city edge, start distance 0
    [2, 3, 0, 1], // city edge, start distance 60
    [1, 0, 0, 1],
    [2, 1, 0, 1],
    [3, 2, 0, 1],
  ];
  // Synthetic Ruta 24 edge passes right through (0,0) to catch fallbacks that ignore filters
  nodes.push(-50, 0, 50, 0);
  edges.push([4, 5, -1, 0], [5, 4, -1, 0]);
  const map = { graph: { nodes, edges }, signals: [], plazas: [], parks: [] };
  const traffic = new TrafficAndPeds(THREE, map, null, { maxCars: 2, maxPeds: 0 });
  assert.equal(traffic.cityEdgeIndices.length, 6, 'synthetic roadIdx<0 edges excluded from urban pool');

  const hit = traffic._pickSpawnEdge(0, 0, 30, 70, 3);
  assert.ok(hit, 'should find a real city edge starting ~60 m from center');
  assert.notEqual(map.graph.edges.find(([u, v]) => u === hit.u && v === hit.v)?.[2], -1, 'must never return synthetic route edge');
  const d = Math.hypot(map.graph.nodes[hit.u * 2], map.graph.nodes[hit.u * 2 + 1]);
  assert.ok(d >= 30 && d <= 70, `returned edge outside range: d=${d}`);

  // No urban edge starts within 40..55 m; the synthetic edge at 50 m must NOT be returned
  assert.equal(traffic._pickSpawnEdge(0, 0, 40, 55, 0), null);
  // No urban edge starts within 500..600 m -> null, never an out-of-range fallback
  assert.equal(traffic._pickSpawnEdge(0, 0, 500, 600, 3), null);
});

test('TrafficAndPeds stops at red signal and proceeds on green', () => {
  const map = {
    graph: {
      nodes: [0, 60, 0, 0, 60, 0],
      edges: [[0, 1, 0, 1], [1, 2, 0, 1], [2, 0, 0, 1]],
      // node 0 = (0,60), node 1 = (0,0) = signal location, node 2 = (60,0)
    },
    signals: [0, 0],
    plazas: [],
    parks: [],
  };
  let phase = 'red';
  const sigCtrl = { getSignalStateAt: () => phase };
  const traffic = new TrafficAndPeds(THREE, map, sigCtrl, {
    maxCars: 1, maxPeds: 0, clock: { hour: 18.5 },
  });
  const car = traffic.cars[0];
  car.fromNode = 0;
  car.toNode = 1;
  car.progress = 0.85; // 9 m before signal node 1 (edge length 60 m)
  car.speed = 8;

  for (let i = 0; i < 40; i++) traffic.update(0.05, 0, 0, i * 0.05, null);
  assert.equal(car.fromNode, 0, 'car should not cross red light');
  assert.equal(car.toNode, 1);
  assert.ok(car.speed < 0.5, `car should stop at red: speed=${car.speed}`);
  assert.ok(car.progress < 0.99, `car should remain before node 1: progress=${car.progress}`);

  phase = 'green';
  for (let i = 0; i < 80; i++) traffic.update(0.05, 0, 0, 2 + i * 0.05, null);
  assert.equal(car.fromNode, 1, 'car should cross and advance on green');
  assert.equal(car.toNode, 2);
  assert.ok(car.speed > 2, `car should accelerate on green: speed=${car.speed}`);
});
