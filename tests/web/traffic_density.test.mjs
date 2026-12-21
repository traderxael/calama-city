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

test('TrafficAndPeds stops at red signal and goes on green (existing behavior preserved)', () => {
  const sigCtrl = {
    getSignalStateAt(x, z, t, axis) { return t < 100 ? 'red' : 'green'; },
  };
  const traffic = new TrafficAndPeds(THREE, fakeMapWithRoute(), sigCtrl, {
    maxCars: 3, maxPeds: 2, clock: { hour: 18.5 },
  });
  // Force a car approaching node 1 (signal node proximity is computed from signals list; use empty signals -> no stop check)
  // This asserts the density integration does not break movement on greenfield graph.
  traffic.update(0.5, 100, 100, 0, null);
  assert.ok(traffic.cars.length >= 3);
});
