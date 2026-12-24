import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const threeUrl = pathToFileURL(path.join(rootDir, 'kit', 'vendor', 'three.module.js')).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './lib/three.module.js') return { url: threeUrl, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const THREE = await import(threeUrl);
const { bevelBox, cliffRock3D, pineTree3D, leafyTree3D, broadleafTree3D, coniferTree3D, horizonHills3D, clouds3D, building3D } = await import('../kit/engine/build.js');
const { NOINK } = await import('../kit/engine/ink.js');

const assertFiniteGeo = (geo, label) => {
  assert.ok(geo && geo.attributes.position && geo.attributes.position.count > 0, `${label}: empty geometry`);
  assert.ok(geo.attributes.normal && geo.attributes.uv, `${label}: missing normal or uv`);
  const p = geo.attributes.position.array;
  for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]), `${label}: NaN/Inf position`);
};

test('bevelBox creates valid beveled geometry with finite UVs and exact approximate bounds', () => {
  const g = bevelBox(2.0, 1.0, 0.8, 0.05, 2);
  assertFiniteGeo(g, 'bevelBox');
  g.computeBoundingBox();
  const sz = new THREE.Vector3();
  g.boundingBox.getSize(sz);
  assert.ok(Math.abs(sz.x - 2.0) < 0.05 && Math.abs(sz.y - 1.0) < 0.05 && Math.abs(sz.z - 0.8) < 0.05);
});

test('cliffRock3D produces deterministic sculpted rock geometry (cliff & boulder)', () => {
  const g1 = cliffRock3D(8, 6, 4, { seed: 42 });
  const g2 = cliffRock3D(8, 6, 4, { seed: 42 });
  assertFiniteGeo(g1, 'cliffRock3D(cliff)');
  assert.deepEqual(Array.from(g1.attributes.position.array), Array.from(g2.attributes.position.array));

  const b = cliffRock3D(1.5, 1.1, 1.3, { seed: 9, boulder: true });
  assertFiniteGeo(b, 'cliffRock3D(boulder)');
});

test('pineTree3D and leafyTree3D construct multi-part organic 3D tree groups grounded at y=0', () => {
  const pine = pineTree3D({ height: 6.5, radius: 1.7, seed: 3 });
  const leafy = leafyTree3D({ height: 5.5, radius: 1.8, seed: 5 });
  for (const [name, tree] of [['pineTree3D', pine], ['leafyTree3D', leafy]]) {
    let meshes = 0;
    tree.traverse((o) => {
      if (o.isMesh) {
        meshes++;
        assertFiniteGeo(o.geometry, `${name}[${meshes}]`);
        assert.equal(o.castShadow, true);
      }
    });
    assert.ok(meshes >= 6, `${name}: expected multi-tier organic meshes, got ${meshes}`);
    const box = new THREE.Box3().setFromObject(tree);
    assert.ok(box.min.y >= -0.25 && box.min.y <= 0.1, `${name}: should be grounded near y=0 (got ${box.min.y})`);
    assert.ok(box.max.y > 4.5, `${name}: height too small (${box.max.y})`);
  }
});

test('broadleafTree3D and coniferTree3D build flared-bark trunks + leaf/pine sprig canopies on NOINK', () => {
  const oak = broadleafTree3D({ height: 6.2, radius: 2.2, seed: 11 });
  const autumn = broadleafTree3D({
    height: 5.8, radius: 2.0, seed: 12,
    shadeColor: '#722814', midColor: '#c8541c', litColor: '#ee9228', tipColor: '#f8c444',
  });
  const pine = coniferTree3D({ height: 7.2, radius: 1.9, seed: 13 });

  for (const [name, tree, minH] of [['broadleafTree3D', oak, 5.2], ['autumn', autumn, 4.8], ['coniferTree3D', pine, 6.2]]) {
    assert.equal(tree.isGroup, true);
    assert.equal(tree.children.length, 3, `${name}: expected bark + core + sprig foliage meshes`);
    const [bark, core, foliage] = tree.children;
    for (const m of [bark, core, foliage]) {
      assert.equal(m.isMesh, true);
      assert.equal(m.layers.isEnabled(NOINK), true, `${name}: Mode D trees default to NOINK`);
      assert.ok(m.geometry.attributes.position.count > 100, `${name}: empty mesh`);
    }
    assert.ok(bark.geometry.attributes.uv, `${name}: bark must have cylindrical UVs for PBR wood`);
    assert.ok(foliage.geometry.attributes.color && foliage.geometry.attributes.uv, `${name}: foliage needs vertex colors & UVs`);
    assert.equal(foliage.material.alphaTest > 0.3, true, `${name}: foliage uses cutout alphaTest`);
    const box = new THREE.Box3().setFromObject(tree);
    assert.ok(box.min.y >= -0.35 && box.min.y <= 0.05, `${name}: trunk base should ground near y=0 (got ${box.min.y})`);
    assert.ok(box.max.y >= minH, `${name}: expected height >= ${minH}, got ${box.max.y}`);
  }
});

test('horizonHills3D and clouds3D build 360-degree NOINK horizon rings and 3-tone visible sky clouds', () => {
  const hills = horizonHills3D({ seed: 7 });
  assert.equal(hills.isGroup, true);
  assert.equal(hills.children.length, 3, 'horizonHills3D defaults to 3 layered depth rings');
  for (const ring of hills.children) {
    assert.equal(ring.isMesh, true);
    assert.equal(ring.layers.isEnabled(NOINK), true);
    assert.equal(ring.castShadow, false);
    assert.equal(ring.material.vertexColors, true);
    assert.equal(ring.material.fog, true);
    assert.ok(ring.geometry.attributes.position.count > 1000);
  }

  const clouds = clouds3D({ count: 12, minRadius: 90, maxRadius: 140, minY: 16, maxY: 38 });
  assert.equal(clouds.isMesh, true, 'clouds3D merges all puffy clusters into 1 draw call');
  assert.equal(clouds.layers.isEnabled(NOINK), true);
  assert.equal(clouds.userData.depthSkip, true);
  assert.equal(clouds.material.vertexColors, true);
  assert.equal(clouds.material.fog, false);
  const cBox = new THREE.Box3().setFromObject(clouds);
  assert.ok(cBox.min.y >= 10 && cBox.max.y <= 55, `clouds must sit in visible 10-26 deg sky window, got Y=[${cBox.min.y}, ${cBox.max.y}]`);
});

test('building3D builds stepped plinth, 3D windows/shutters, doorway, gabled overhang roof, and chimney', () => {
  const b = building3D({ w: 5.4, h: 4.6, d: 4.6, floors: 2, cols: 2, litWindows: true, door: true, chimney: true });
  let meshes = 0;
  b.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      assertFiniteGeo(o.geometry, `building3D[${meshes}]`);
    }
  });
  // Plinth + wall + 4 corner posts + 2 belt beams + >=5 windows*8 parts + door + roof + rafters + chimney
  assert.ok(meshes >= 55, `expected richly detailed 3D building (>55 sub-meshes), got ${meshes}`);
  const box = new THREE.Box3().setFromObject(b);
  assert.ok(Math.abs(box.min.y) < 0.05, `building3D should sit flush at y=0, got ${box.min.y}`);
  assert.ok(box.max.y > 6.5, `building3D roof+chimney height expected > 6.5m, got ${box.max.y}`);
});
