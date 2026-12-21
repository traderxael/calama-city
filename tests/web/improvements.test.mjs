import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from '../../web/vendor/three.module.min.js';
import { computeRoutePolyline, MapGPSController } from '../../web/src/ui/MapGPS.js';
import { TrafficAndPeds } from '../../web/src/entities/TrafficAndPeds.js';
import { AudioSystem } from '../../web/src/audio/AudioSystem.js';
import { loadGameState, saveGameState, clearGameState, SAVE_KEY } from '../../web/src/core/SaveSystem.js';
import { MissionSystem } from '../../web/src/core/MissionSystem.js';

const mapData = JSON.parse(fs.readFileSync(path.resolve('web/data/calama_map.json'), 'utf-8'));

function makeMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('Cached MinHeap A* produces valid deterministic route quickly across repeated calls', () => {
  const estadio = mapData.landmarks.find((l) => l.kind === 'estadio');
  const codelco = mapData.landmarks.find((l) => l.kind === 'codelco');
  const r1 = computeRoutePolyline(mapData.graph, 0, 15, estadio.cx, estadio.cz);
  const r2 = computeRoutePolyline(mapData.graph, 0, 15, estadio.cx, estadio.cz);
  const r3 = computeRoutePolyline(mapData.graph, estadio.cx, estadio.cz, codelco.cx, codelco.cz);

  assert.deepEqual(r1, r2);
  assert.ok(r1.length >= 4);
  assert.ok(r3.length >= 4);
});

test('MapGPSController spatial index renders buildings and roads without errors on full Calama dataset', () => {
  const gps = new MapGPSController(mapData);
  let fills = 0;
  let strokes = 0;
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() { fills++; },
    stroke() { strokes++; },
    arc() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillText() {},
  };

  gps.renderToCanvas(fakeCtx, 210, 210, { centerX: 0, centerZ: 0, metersPerPixel: 1.55, showLabels: false });
  assert.ok(fills > 10, `Expected buildings/parks drawn near Plaza 23 de Marzo, got fills=${fills}`);
  assert.ok(strokes > 5, `Expected roads drawn near Plaza 23 de Marzo, got strokes=${strokes}`);
});

test('TrafficAndPeds car-following stops trailing car behind leader on same edge', () => {
  const fakeMap = {
    graph: {
      nodes: [0, 80, 0, 0],
      edges: [[0, 1, 0, 1]],
    },
    signals: [0, 0],
    plazas: [],
    parks: [],
  };
  const redCtrl = { getSignalStateAt: () => 'red' };
  const traffic = new TrafficAndPeds(THREE, fakeMap, redCtrl, { maxCars: 2, maxPeds: 0, clock: { hour: 18.5 } });
  const lead = traffic.cars[0];
  const trail = traffic.cars[1];
  lead.fromNode = 0;
  lead.toNode = 1;
  lead.progress = 0.88; // ~9.6m before signal -> stopped
  lead.speed = 0;

  trail.fromNode = 0;
  trail.toNode = 1;
  trail.progress = 0.80; // ~6.4m behind leader (< 8.5m safety gap)
  trail.speed = 8;

  for (let i = 0; i < 40; i++) {
    traffic.update(0.05, 0, 0, 1.0);
  }

  assert.ok(trail.speed < 0.6, `Trailing car failed to brake behind leader: speed=${trail.speed}`);
  assert.ok(trail.progress < lead.progress, `Trailing car overtook/clipped leader: trail=${trail.progress} lead=${lead.progress}`);
});

test('SaveSystem round-trips state and recovers cleanly from corrupted JSON or mismatched version', () => {
  const storage = makeMemoryStorage();
  const ok = saveGameState(
    {
      player: { x: 42.5, z: -18.2, yaw: 0.75, inVehicleVariant: 'pickup_minera' },
      timeIdx: 2,
      quality: 'low',
      audio: { muted: true, volume: 0.35 },
      gpsDestination: { x: 100, z: 200, label: 'Estadio' },
      discoveredLandmarks: ['Plaza 23 de Marzo', 'Plaza 23 de Marzo', 'Catedral San Juan Bautista'],
    },
    storage
  );
  assert.equal(ok, true);

  const loaded = loadGameState(storage);
  assert.equal(loaded.player.x, 42.5);
  assert.equal(loaded.timeIdx, 2);
  assert.equal(loaded.quality, 'low');
  assert.equal(loaded.audio.muted, true);
  assert.equal(loaded.discoveredLandmarks.length, 2);

  storage.setItem(SAVE_KEY, '{not valid json');
  assert.equal(loadGameState(storage), null);

  storage.setItem(SAVE_KEY, JSON.stringify({ version: 999 }));
  assert.equal(loadGameState(storage), null);

  assert.equal(clearGameState(storage), true);
  assert.equal(loadGameState(storage), null);
});

test('MissionSystem deduplicates OSM landmarks, detects proximity and restores progress', () => {
  const ms = new MissionSystem(mapData.landmarks, { discoverRadius: 60 });
  assert.equal(ms.totalCount, 16, 'Expected 16 unique landmark names in current calama_map.json');
  assert.equal(ms.discoveredCount, 0);

  const catedral = mapData.landmarks.find((l) => l.kind === 'catedral');
  const found = ms.checkProximity(catedral.cx, catedral.cz);
  assert.ok(found.some((t) => t.name === catedral.name));
  assert.ok(ms.discoveredCount >= 1);

  const again = ms.checkProximity(catedral.cx, catedral.cz);
  assert.equal(again.length, 0, 'Already discovered landmarks should not trigger twice');

  const savedList = ms.getDiscoveredList();
  ms.reset();
  assert.equal(ms.discoveredCount, 0);
  ms.restore(savedList);
  assert.equal(ms.discoveredCount, savedList.length);
});

test('AudioSystem safely no-ops without AudioContext and updates mute/volume state', () => {
  const audio = new AudioSystem({ AudioContext: null, muted: false, volume: 0.5 });
  assert.equal(audio.unlock(), false);
  assert.equal(audio.playHorn(), false);
  assert.equal(audio.playDiscoveryChime(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.setVolume(0.8), 0.8);
  audio.update(0.016, { inVehicle: true, speed: 12, braking: true });
  audio.dispose();
});
