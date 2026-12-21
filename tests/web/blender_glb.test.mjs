import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readGlb(rel) {
  const p = path.resolve(rel);
  assert.ok(fs.existsSync(p), `missing GLB ${rel}`);
  const buf = fs.readFileSync(p);
  assert.ok(buf.length < 500 * 1024, `${rel} too large: ${buf.length}`);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  return { buf, json };
}

import * as THREE from '../../web/vendor/three.module.min.js';
import { GLTFLoader } from '../../web/vendor/GLTFLoader.js';

async function glbWorldSize(rel) {
  const buf = fs.readFileSync(path.resolve(rel));
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  box.getSize(size);
  return { size: [size.x, size.y, size.z], box };
}

function glbBounds(json) {
  const mins = [Infinity, Infinity, Infinity];
  const maxs = [-Infinity, -Infinity, -Infinity];
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const acc = json.accessors[prim.attributes.POSITION];
      for (let i = 0; i < 3; i++) {
        mins[i] = Math.min(mins[i], acc.min[i]);
        maxs[i] = Math.max(maxs[i], acc.max[i]);
      }
    }
  }
  return { mins, maxs, size: maxs.map((v, i) => v - mins[i]) };
}

const FILES = {
  caex: 'web/assets/models/caex.glb',
  excavadora: 'web/assets/models/excavadora.glb',
  bus: 'web/assets/models/bus_minero.glb',
  catedral: 'web/assets/models/catedral_calama.glb',
};

test('Blender hero GLBs exist, are <500KB, have meshes/materials and sane bounds', () => {
  for (const [name, rel] of Object.entries(FILES)) {
    const { json } = readGlb(rel);
    assert.ok((json.meshes || []).length >= 1, `${name} has no meshes`);
    assert.ok((json.materials || []).length >= 1, `${name} has no materials`);
    const { size } = glbBounds(json);
    assert.ok(size.every((v) => Number.isFinite(v) && v > 0), `${name} bad bounds ${size}`);
  }
});

test('CAEX GLB is vehicle-sized (~13 m long, ~8 m tall) not scene-sized', async () => {
  const { size } = await glbWorldSize(FILES.caex);
  const longest = Math.max(size[0], size[2]);
  assert.ok(longest > 9 && longest < 20, `caex longest=${longest} size=${size}`);
  assert.ok(size[1] > 5 && size[1] < 12, `caex height=${size[1]}`);
});

test('Excavadora GLB is mining-excavator sized and Bus GLB is bus-sized', async () => {
  const ex = (await glbWorldSize(FILES.excavadora)).size;
  assert.ok(Math.max(ex[0], ex[2]) > 15 && Math.max(ex[0], ex[2]) < 60, `excavadora=${ex}`);
  assert.ok(ex[1] > 8 && ex[1] < 30, `excavadora height=${ex[1]}`);
  const bus = (await glbWorldSize(FILES.bus)).size;
  assert.ok(Math.max(bus[0], bus[2]) > 8 && Math.max(bus[0], bus[2]) < 18, `bus=${bus}`);
  assert.ok(bus[1] > 2 && bus[1] < 6, `bus height=${bus[1]}`);
});

test('Landmarks loader swaps procedural cathedral for GLB and normalizes scale to 33.5 m', async () => {
  const { buildLandmarks3D } = await import('../../web/src/world/Landmarks3D.js');
  const fakeScene = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 67));
  mesh.position.y = 10;
  fakeScene.add(mesh);
  const fakeLoader = { load: (url, onLoad) => onLoad({ scene: fakeScene }) };
  const map = { landmarks: [{ kind: 'catedral', cx: 0, cz: 0, angle: 0, p: null }] };
  const res = buildLandmarks3D(THREE, map, null, fakeLoader);
  const item = res.items.find((i) => i.kind === 'catedral');
  assert.equal(item.object.userData.glbLoaded, true);
  assert.ok(Math.abs(fakeScene.scale.x - 0.5) < 0.02, `scale=${fakeScene.scale.x}`);
});

test('MiningRegion loader swaps CAEX/excavadora/bus GLBs with normalized landmarks', async () => {
  const { buildMiningRegion } = await import('../../web/src/world/MiningRegion.js');
  const mkScene = (w, h, d) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.y = h / 2;
    g.add(m);
    return g;
  };
  const fakeLoader = {
    load: (url, onLoad) => {
      if (url.includes('caex')) onLoad({ scene: mkScene(8, 8, 26) });
      else if (url.includes('excavadora')) onLoad({ scene: mkScene(16, 18, 34) });
      else if (url.includes('bus')) onLoad({ scene: mkScene(2.6, 3.4, 12.5) });
    },
  };
  const reg = buildMiningRegion(THREE, null, fakeLoader);
  assert.equal(reg.caexUnits[0].mesh.userData.glbLoaded, true);
  assert.equal(reg.excavatorGroup.userData.glbLoaded, true);
  assert.equal(reg.busGroup.userData.glbLoaded, true);
  const caexSrc = reg.caexUnits[0].mesh.children[0].children[0];
  assert.ok(Math.abs(caexSrc.scale.x - 0.5) < 0.02, `caex scale=${caexSrc.scale.x} (26m -> 13m)`);
});

test('Catedral GLB matches real footprint ~15.6 x 33.5 m and height ~31 m', async () => {
  const { size } = await glbWorldSize(FILES.catedral);
  const w = Math.min(size[0], size[2]);
  const l = Math.max(size[0], size[2]);
  assert.ok(w > 12 && w < 20, `cathedral width=${w}`);
  assert.ok(l > 26 && l < 42, `cathedral length=${l}`);
  assert.ok(size[1] > 24 && size[1] < 38, `cathedral height=${size[1]}`);
});
