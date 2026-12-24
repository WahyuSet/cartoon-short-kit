import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const threeUrl = pathToFileURL(path.join(rootDir, 'kit', 'vendor', 'three.module.js')).href;

// Map browser-relative './lib/three.module.js' imports in kit/engine/* to kit/vendor/three.module.js for Node tests.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './lib/three.module.js') {
      return { url: threeUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const THREE = await import(threeUrl);
const { PBR_LAYER, PBR_PACKS, pbrMat, markPbr, applyPbrScene } = await import('../kit/engine/pbr.js');
const { NOINK } = await import('../kit/engine/ink.js');

test('PBR_LAYER strictly matches NOINK = 3', () => {
  assert.equal(PBR_LAYER, 3);
  assert.equal(NOINK, 3);
  assert.equal(PBR_LAYER, NOINK);
});

test('all 15 PBR starter packs exist in kit/vendor/pbr/ and total <= 30 MB', () => {
  assert.deepEqual(PBR_PACKS, [
    'asphalt', 'brick', 'cobble', 'concrete', 'dirt', 'grass', 'marble',
    'metal', 'metal_clean', 'plaster', 'rock', 'roof',
    'wood', 'wood_light', 'wood_white',
  ]);
  let totalBytes = 0;
  for (const name of PBR_PACKS) {
    for (const map of ['diff.jpg', 'nor.jpg', 'rough.jpg']) {
      const p = path.join(rootDir, 'kit', 'vendor', 'pbr', name, map);
      assert.ok(fs.existsSync(p), `Missing PBR map: ${p}`);
      const sz = fs.statSync(p).size;
      assert.ok(sz > 1024, `Suspiciously small PBR map: ${p} (${sz} bytes)`);
      totalBytes += sz;
    }
  }
  const mb = totalBytes / (1024 * 1024);
  assert.ok(mb <= 30, `kit/vendor/pbr exceeded 30 MB budget: ${mb.toFixed(2)} MB`);
});

test('markPbr recursively tags Group and child meshes onto PBR_LAYER', () => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  g.add(m);
  markPbr(g);
  assert.equal(g.layers.mask, 1 << PBR_LAYER);
  assert.equal(m.layers.mask, 1 << PBR_LAYER);
});

test('applyPbrScene binds scene.environment and enables PBR_LAYER on camera', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  assert.equal(cam.layers.isEnabled(PBR_LAYER), false);
  const fakeEnv = new THREE.Texture();
  applyPbrScene(scene, cam, fakeEnv);
  assert.equal(scene.environment, fakeEnv);
  assert.equal(cam.layers.isEnabled(PBR_LAYER), true);
});

test('pbrMat defaults rx=1, ry=1 and clones textures on custom repeat without mutating source set', () => {
  const set = {
    map: new THREE.Texture(),
    normalMap: new THREE.Texture(),
    roughnessMap: new THREE.Texture(),
  };
  const m1 = pbrMat(set);
  assert.equal(m1.map, set.map);
  assert.equal(m1.normalScale.x, 1.5);
  assert.equal(m1.roughness, 1.0);
  assert.equal(m1.metalness, 0.0);

  const m2 = pbrMat(set, { rx: 4, ry: 8, metal: 0.85, norm: 2.0 });
  assert.notEqual(m2.map, set.map);
  assert.equal(m2.map.repeat.x, 4);
  assert.equal(m2.map.repeat.y, 8);
  assert.equal(set.map.repeat.x, 1, 'source texture repeat must never be mutated');
  assert.equal(set.map.repeat.y, 1);
  assert.equal(m2.metalness, 0.85);
  assert.equal(m2.normalScale.x, 2.0);
});
