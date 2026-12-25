import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const Lights = await import('../kit/engine/lights.js');
const PBR = await import('../kit/engine/pbr.js');
const Post = await import('../kit/engine/post.js');
const Paint = await import('../kit/engine/paint.js');
const Ink = await import('../kit/engine/ink.js');
const Particles = await import('../kit/engine/particles.js');
const Actor3DMod = await import('../kit/engine/actor3d.js');

test('LIGHTS_PAINTERLY, LOOK_PAINTERLY, GRADES_PAINTERLY and lerpLight/lerpGradePreset work smoothly', () => {
  for (const mood of ['day', 'golden', 'night']) {
    const L = Lights.getLightPreset(mood, 'painterly');
    assert.equal(L, Lights.LIGHTS_PAINTERLY[mood]);
    assert.equal(L.aoStrength, 0);
    assert.ok(L.minShadowEl >= 25 && L.minShadowEl <= 40);
    assert.ok(typeof L.charKey === 'string' && L.charKey.startsWith('#'));
    assert.ok(typeof L.worldInk === 'string' && L.worldInk.startsWith('#'));
    assert.equal(Lights.getLookPreset(mood, 'painterly'), Lights.LOOK_PAINTERLY[mood]);
  }
  assert.equal(Lights.LIGHTS_PAINTERLY.night.charTint[2], 1.0, 'painterly night must keep golden rim OFF');

  const mid = Lights.lerpLight('day', 'golden', 0.5, 'painterly');
  assert.deepEqual(mid.gradeMix, { from: 'day', to: 'golden', t: 0.5 });
  assert.ok(Math.abs(mid.uGold - 0.45) < 1e-6, `expected uGold=0.45, got ${mid.uGold}`);
  assert.notEqual(mid.charKey, Lights.LIGHTS_PAINTERLY.day.charKey);
  assert.notEqual(mid.worldInk, Lights.LIGHTS_PAINTERLY.day.worldInk);
  assert.ok(mid.look && mid.look.sky.c.length === 5);

  const gMid = Post.lerpGradePreset('day', 'night', 0.5, 'painterly');
  assert.equal(gMid.ky.length, 7);
  assert.ok(Math.abs(gMid.vig[0] - (Post.GRADES_PAINTERLY.day.vig[0] + Post.GRADES_PAINTERLY.night.vig[0]) / 2) < 1e-6);
});

test('fitShadowToCamera produces finite texel-snapped bounds and createPaintedSky sets NOINK', () => {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff0d6', 3.4);
  scene.add(sun);
  scene.add(sun.target);
  const cam = new THREE.PerspectiveCamera(48, 9 / 16, 0.08, 500);
  cam.position.set(0, 1.8, 5);
  cam.lookAt(0, 1.2, -2);
  cam.updateMatrixWorld();

  const sunDir = new THREE.Vector3(0.58, 0.64, 0.50).normalize();
  Lights.fitShadowToCamera(sun, sunDir, cam, 24, 10, 4096);
  const sc = sun.shadow.camera;
  assert.ok(Number.isFinite(sc.right) && sc.right > 2 && sc.right < 40, `unexpected shadow right: ${sc.right}`);
  assert.equal(sc.left, -sc.right);
  assert.equal(sc.bottom, -sc.top);
  assert.ok(Number.isFinite(sun.target.position.x) && Number.isFinite(sun.position.y));

  const sky = Lights.createPaintedSky(scene);
  assert.equal(sky.mesh.layers.mask, 1 << Ink.NOINK);
  assert.equal(sky.mesh.userData.sky, true);
  assert.equal(sky.mesh.userData.depthSkip, true);
});

test('gradoPbrMat, paintedWoodMat and paintedStoneMat preserve inputs and expose expected cache keys', () => {
  const dummySet = {
    map: new THREE.Texture(),
    normalMap: new THREE.Texture(),
    roughnessMap: new THREE.Texture(),
  };
  const mBox = PBR.gradoPbrMat(dummySet, { tinte: '#d8be98', mezcla: 0.32, metros: 2.4, caja: true });
  const mUv = PBR.gradoPbrMat(dummySet, { caja: false, rx: 3, ry: 2 });
  assert.equal(mBox.customProgramCacheKey(), 'gradoPbr_box');
  assert.equal(mUv.customProgramCacheKey(), 'gradoPbr_uv');
  assert.equal(dummySet.map.repeat.x, 1, 'source texture repeat must not be mutated');
  assert.equal(mUv.map.repeat.x, 3);
  assert.equal(mUv.map.repeat.y, 2);

  const wood = Paint.paintedWoodMat({ base: '#cf9354', metros: 1.8 });
  const stone = Paint.paintedStoneMat({ base: '#d4c3aa', metros: 4.0 });
  assert.equal(wood.customProgramCacheKey(), 'paintedWoodBox');
  assert.equal(stone.customProgramCacheKey(), 'paintedStoneBox');
});

test('entintar adds nTinta + NOINK BackSide hulls for Mesh and InstancedMesh while skipping excluded materials', () => {
  const root = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#c88040' }));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#88c8ff', transparent: true, opacity: 0.5 }));
  const unlit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const tagged = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#88aa66' }));
  tagged.userData.sinTinta = true;

  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: '#668844' }), 4);
  for (let i = 0; i < 4; i++) inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 0, 0));

  root.add(box, glass, unlit, tagged, inst);
  const hulls = Ink.entintar(root, { grosor: 0.016, min: 2.2, max: 5.5, tono: 0.65 });
  assert.equal(hulls.length, 2, 'only opaque front-side standard Mesh + InstancedMesh should be outlined');
  assert.ok(box.geometry.attributes.nTinta, 'box geometry must receive welded nTinta attribute');
  assert.ok(inst.geometry.attributes.nTinta, 'instanced geometry must receive welded nTinta attribute');
  for (const h of hulls) {
    assert.equal(h.material.side, THREE.BackSide);
    assert.equal(h.layers.mask, 1 << Ink.NOINK);
    assert.equal(h.userData.esTinta, true);
  }
  const instHull = hulls.find((h) => h.isInstancedMesh);
  assert.ok(instHull, 'InstancedMesh should get an InstancedMesh hull');
  assert.equal(instHull.instanceMatrix, inst.instanceMatrix, 'InstancedMesh hull must share instanceMatrix buffer');
});

test('Emisor is 100% deterministic across all 5 presets and makeLantern3Layer exposes valid lightSpec', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(48, 9 / 16, 0.1, 100);

  for (const preset of ['humo', 'chispas', 'polvo', 'nieve', 'salpicadura']) {
    const em = new Particles.Emisor(scene, preset, { max: 80 });
    em.rafaga(0.5, 24, [1, 1, 0], { dir: [0, 1, 0] });
    em.chorro(0.2, 2.0, (t) => [t * 0.2, 0.5, 0], { ritmo: 16 });
    if (preset === 'polvo') em.motes([0, 2, 0], [4, 3, 4], 0.8);
    if (preset === 'nieve') em.caidaEnvuelta([0, 2, 0], [6, 4, 6], 0.8, 0.9, [0.3, 0, 0]);

    em.update(1.1, cam, 1440);
    const snapCount = em.geo.drawRange.count;
    const snapPos = em.pos.slice(0, snapCount * 3);
    const snapAlpha = em.alpha.slice(0, snapCount);
    assert.ok(snapCount > 0, `preset ${preset} should emit active particles at t=1.1`);

    em.update(0.1, cam, 1440);
    em.update(2.4, cam, 1440);
    em.update(1.1, cam, 1440);
    assert.equal(em.geo.drawRange.count, snapCount, `preset ${preset} count must be deterministic`);
    assert.deepEqual(em.pos.slice(0, snapCount * 3), snapPos, `preset ${preset} positions must be deterministic`);
    assert.deepEqual(em.alpha.slice(0, snapCount), snapAlpha, `preset ${preset} alphas must be deterministic`);
    assert.equal(em.points.layers.mask, 1 << Ink.NOINK);
    em.dispose();
  }

  const lamp = Particles.makeLantern3Layer(scene, { pos: [2, 2.4, -1], color: '#ffb048', intensity: 16, range: 8, charForce: 1.8 });
  lamp.setLevel(0.75, true);
  assert.ok(Math.abs(lamp.pointLight.intensity - 12) < 1e-6);
  assert.equal(lamp.pointLight.castShadow, false);
  const spec = lamp.lightSpec();
  assert.deepEqual(spec.pos, [2, 2.4, -1]);
  assert.ok(Math.abs(spec.force - 1.35) < 1e-6);
  assert.equal(lamp.halo.layers.mask, 1 << Ink.NOINK);
});

test('Actor3D painterly mode activates pintura shader, bodyCurve, _contactBlob and syncPainterlyLight without affecting bright/ricks', () => {
  const actorP = new Actor3DMod.Actor3D(
    { jacket: '#3f6fb5', hat: 'cap', hatCol: '#cc4433' },
    { renderMode: 'D', lightStyle: 'painterly' },
  );
  const headKey = actorP.headMesh.material.customProgramCacheKey();
  const torsoKey = actorP.torsoMesh.material.customProgramCacheKey();
  assert.ok(headKey.includes('pintura_ab_'), `expected pintura_ab_ in painterly head key, got ${headKey}`);
  assert.ok(headKey.includes('chin2_obj_'), `expected chin2_obj_ in painterly head key, got ${headKey}`);
  assert.ok(torsoKey.includes('pintura_ab_'), `expected pintura_ab_ in painterly torso key, got ${torsoKey}`);
  assert.equal(actorP._inkCol, Actor3DMod.PLUM_INK);
  assert.ok(actorP._contactBlob, 'painterly Actor3D should create _contactBlob');

  actorP.applyState({ bodyCurve: [0.06, 0.04], jumpY: 0.5 });
  assert.ok(Math.abs(actorP._spineBend.value.x - (-0.06)) < 1e-6);
  assert.ok(Math.abs(actorP._spineBend.value.y - (-0.04)) < 1e-6);
  assert.ok(Math.abs(actorP.headPivot.position.x - 0.03) < 1e-6);
  assert.ok(actorP._contactBlob.scale.x < 0.75, 'contactBlob should shrink on jump');
  assert.ok(actorP._contactBlob.position.y < 0, 'contactBlob should stay anchored near ground during jump');

  actorP.applyState({ contactBlob: false });
  assert.equal(actorP._contactBlob.visible, false);

  // Verify legacy bright/ricks remain untouched on flatCel2_env_
  const actorB = new Actor3DMod.Actor3D({ jacket: '#3f6fb5' }, { renderMode: 'D', lightStyle: 'bright' });
  assert.ok(actorB.headMesh.material.customProgramCacheKey().startsWith('flatCel2_env_'));
  assert.equal(actorB._contactBlob, null);

  // syncPainterlyLight updates shared uniforms cleanly
  Actor3DMod.syncPainterlyLight({
    sunDir: [1, 1, 0],
    keyColor: '#ffdbb0',
    ambColor: '#8899cc',
    pointLights: [{ pos: [1, 2, 3], color: '#ff9933', force: 1.6, range: 7 }],
  });
  assert.ok(Math.abs(Actor3DMod.PAINTERLY_LIGHT.uSunDir.value.length() - 1) < 1e-5);
  assert.equal(Actor3DMod.PAINTERLY_LIGHT.uPLForce.value[0], 1.6);
  assert.equal(Actor3DMod.PAINTERLY_LIGHT.uPLForce.value[1], 0);
  assert.deepEqual(Actor3DMod.PAINTERLY_LIGHT.uPLPos.value[0].toArray(), [1, 2, 3]);

  actorP.dispose();
  actorB.dispose();
});

test('core.js wires painterly lightStyle and exposes all painterly world helpers on ctx', () => {
  const coreSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'core.js'), 'utf8');
  for (const needle of [
    "story.LIGHT_STYLE === 'painterly'",
    'Lights.fitShadowToCamera',
    'Lights.createPaintedSky',
    'PBR.makeCleanPbrEnv',
    'gradoPbrMat: PBR.gradoPbrMat',
    'paintedWoodMat: P.paintedWoodMat',
    'paintedStoneMat: P.paintedStoneMat',
    'entintar,',
    'Emisor: Particles.Emisor',
    'makeLantern3Layer: Particles.makeLantern3Layer',
    'worldCtrl.getPointLights',
    'satMul: L.satMul ?? S.satMul ?? 1.0',
  ]) {
    assert.ok(coreSrc.includes(needle), `core.js missing expected wiring: ${needle}`);
  }
});
