import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const threeUrl = pathToFileURL(path.join(rootDir, 'kit', 'vendor', 'three.module.js')).href;
const gltfLoaderUrl = pathToFileURL(path.join(rootDir, 'kit', 'vendor', 'GLTFLoader.js')).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './lib/three.module.js') return { url: threeUrl, shortCircuit: true };
    if (specifier === './lib/GLTFLoader.js') return { url: gltfLoaderUrl, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const THREE = await import(threeUrl);
const { parseGLB, disposeGLB } = await import('../kit/engine/gltf.js');
const { stylizePbr, pbrMat } = await import('../kit/engine/pbr.js');
const { scatterProps3D, scatterTufts3D, scatterWildGrass3D, scatterFlowers3D } = await import('../kit/engine/build.js');
const { Actor3D } = await import('../kit/engine/actor3d.js');
const { NOINK } = await import('../kit/engine/ink.js');

/** Build a valid minimal binary GLB (1 triangle mesh, height = 2.0 m sitting at y = 1..3) purely in memory. */
function makeMinimalGLB() {
  const positions = new Float32Array([
    -0.5, 1.0, 0.0,
     0.5, 1.0, 0.0,
     0.0, 3.0, 0.0,
  ]);
  const binBuf = Buffer.from(positions.buffer);
  const binPad = (4 - (binBuf.length % 4)) % 4;
  const binChunk = Buffer.concat([binBuf, Buffer.alloc(binPad)]);

  const jsonObj = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'TriProp' }],
    meshes: [{
      primitives: [{ attributes: { POSITION: 0 }, material: 0 }],
    }],
    materials: [{
      name: 'GlossyMetal',
      pbrMetallicRoughness: {
        baseColorFactor: [0.3, 0.5, 0.7, 1.0],
        metallicFactor: 0.9,
        roughnessFactor: 0.15,
      },
    }],
    buffers: [{ byteLength: binBuf.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binBuf.length, target: 34962 }],
    accessors: [{
      bufferView: 0, componentType: 5126, count: 3, type: 'VEC3',
      min: [-0.5, 1.0, 0.0], max: [0.5, 3.0, 0.0],
    }],
  };
  const jsonRaw = Buffer.from(JSON.stringify(jsonObj), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const glb = Buffer.alloc(totalLen);
  glb.writeUInt32LE(0x46546c67, 0); // 'glTF'
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLen, 8);
  glb.writeUInt32LE(jsonChunk.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonChunk.copy(glb, 20);
  const binOff = 20 + jsonChunk.length;
  glb.writeUInt32LE(binChunk.length, binOff);
  glb.writeUInt32LE(0x004e4942, binOff + 4); // 'BIN\0'
  binChunk.copy(glb, binOff + 8);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
}

test('parseGLB loads binary .glb, normalizes height onto y=0, applies stylized matte PBR & NOINK, and adds outline shell', async () => {
  const ab = makeMinimalGLB();
  const res = await parseGLB(ab, {
    normalizeHeight: 1.0,
    stylized: true,
    noInk: true,
    outline: { width: 0.012, color: '#2d1f1d' },
  });

  assert.ok(Math.abs(res.size.y - 1.0) < 1e-3, `expected normalized height 1.0, got ${res.size.y}`);
  assert.ok(Math.abs(res.box.min.y) < 1e-3, `expected grounded base y=0, got ${res.box.min.y}`);

  let propMesh = null;
  res.scene.traverse((o) => { if (o.isMesh && o.name === 'TriProp') propMesh = o; });
  assert.ok(propMesh, 'expected TriProp mesh inside parsed GLB');
  assert.equal(propMesh.layers.isEnabled(NOINK), true);
  assert.ok(propMesh.material.roughness >= 0.78, `stylized should raise roughness, got ${propMesh.material.roughness}`);
  assert.ok(propMesh.material.metalness <= 0.15, `stylized should cap metalness, got ${propMesh.material.metalness}`);
  assert.ok(propMesh.children.length >= 1, 'outline option should attach BackSide outline shell');
  disposeGLB(res.scene);
});

test('pbrMat stylized mode and stylizePbr enforce matte roughness and subtle normal scale', () => {
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const set = { map: dummyTex, normalMap: dummyTex, roughnessMap: dummyTex };
  const mat = pbrMat(set, { stylized: true });
  assert.ok(mat.normalScale.x <= 0.45);
  assert.ok(mat.roughness >= 0.90);
  assert.equal(mat.roughnessMap, null);

  const shiny = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0.95, normalScale: new THREE.Vector2(2.0, 2.0) }),
  );
  stylizePbr(shiny);
  assert.ok(shiny.material.roughness >= 0.78);
  assert.ok(shiny.material.metalness <= 0.14);
  assert.ok(shiny.material.normalScale.x <= 0.45);
});

test('scatterProps3D and scatterTufts3D produce single-draw-call InstancedMeshes with matrices and colors', () => {
  const geo = new THREE.DodecahedronGeometry(0.1, 0);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const im = scatterProps3D(geo, mat, [
    { x: 1, y: 0, z: 2, s: 0.5, color: '#aa9988' },
    { x: -2, y: 0.5, z: 3, sx: 1, sy: 2, sz: 1, color: '#776655' },
  ], { noInk: true });
  assert.equal(im.isInstancedMesh, true);
  assert.equal(im.count, 2);
  assert.equal(im.layers.isEnabled(NOINK), true);
  const m0 = new THREE.Matrix4();
  im.getMatrixAt(0, m0);
  const pos = new THREE.Vector3().setFromMatrixPosition(m0);
  assert.ok(Math.abs(pos.x - 1) < 1e-6 && Math.abs(pos.z - 2) < 1e-6);

  const tex = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1);
  const tufts = scatterTufts3D(tex, [{ x: 0, z: 0 }, { x: 2, z: -1, ry: 1.2, s: 1.4 }]);
  assert.equal(tufts.isInstancedMesh, true);
  assert.equal(tufts.count, 2);
  assert.equal(tufts.layers.isEnabled(NOINK), true);
});

test('scatterWildGrass3D and scatterFlowers3D build upward-lit 3D instanced meadows without tinting stems', () => {
  const grass = scatterWildGrass3D(
    [{ x: 0, z: 0 }, { x: 1.5, z: -2, ry: 0.9, s: 1.2 }],
    { height: 0.78, plumes: 2 },
  );
  assert.equal(grass.isInstancedMesh, true);
  assert.equal(grass.count, 2);
  assert.equal(grass.layers.isEnabled(NOINK), true);
  assert.equal(grass.material.vertexColors, true);
  assert.ok(grass.geometry.attributes.color.count > 100);
  // Upward-blended normals prevent dark backfaces on thin blades
  const ny0 = grass.geometry.attributes.normal.getY(0);
  assert.ok(ny0 > 0.35, `expected upward-biased normal.y > 0.35, got ${ny0}`);

  const grassNoPlumes = scatterWildGrass3D([{ x: 0, z: 0 }], { plumes: 0 });
  assert.ok(grass.geometry.attributes.position.count > grassNoPlumes.geometry.attributes.position.count);

  const flowers = scatterFlowers3D(
    [{ x: 0, z: 0, color: '#ff6472' }, { x: 1, z: 1 }],
    { height: 0.5, blooms: 3 },
  );
  assert.equal(flowers.isGroup, true);
  assert.equal(flowers.children.length, 3, 'flowers must split into stems, petals, and centers');
  const [stems, petals, centers] = flowers.children;
  for (const m of [stems, petals, centers]) {
    assert.equal(m.isInstancedMesh, true);
    assert.equal(m.count, 2);
    assert.equal(m.layers.isEnabled(NOINK), true);
  }
  assert.equal(stems.instanceColor, null, 'stems must stay green instead of receiving petal instanceColor');
  assert.ok(petals.instanceColor, 'petals must carry per-instance wildflower palette colors');
  assert.equal(centers.instanceColor, null, 'pollen centers must stay golden');
});

test('Actor3D Mode B + ricks auto-enables Flat-Cel 2D shader and supports Bendy legBendR curve', () => {
  const a = new Actor3D({ jacket: '#218270', hat: 'beanie', bangs: 'wavy', hair: '#2e1d18' }, { renderMode: 'B', lightStyle: 'ricks' });
  assert.equal(a.flatCel, true);
  assert.equal(a.headMesh.material.isMeshLambertMaterial, true, 'Flat-Cel head uses patched MeshLambertMaterial instead of glossy PBR');
  assert.ok(a.headMesh.material.customProgramCacheKey().startsWith('flatCel2_'));
  assert.ok(a.headMesh.material.customProgramCacheKey().includes('_chin2_'), 'head must chain unbroken chin contour shader');

  a.applyState({ footR: [0.18, 0.03, 0.22], legBendR: [0.34, 0.02, 0.14] });
  const keyBent = a.legR.tubeKey;
  a.applyState({ footR: [0.18, 0.03, 0.22] });
  assert.notEqual(keyBent, a.legR.tubeKey, 'legBendR must deform noodle curve cleanly');
  a.dispose();
});
