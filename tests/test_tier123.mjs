import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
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
const Motion = await import('../kit/engine/motion.js');
const Actor3DMod = await import('../kit/engine/actor3d.js');
const Build = await import('../kit/engine/build.js');
const Water = await import('../kit/engine/water.js');
const Cloth = await import('../kit/engine/cloth.js');
const { NOINK } = await import('../kit/engine/ink.js');

const makeMockCtx = () => {
  let ops = 0;
  const noop = () => { ops++; };
  const grad = { addColorStop: noop };
  return {
    get ops() { return ops; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'round', lineJoin: 'round',
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '', textAlign: 'left', textBaseline: 'alphabetic',
    save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, bezierCurveTo: noop, quadraticCurveTo: noop,
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, strokeText: noop, translate: noop, scale: noop, rotate: noop, setTransform: noop,
    setLineDash: noop, createLinearGradient: () => grad, createRadialGradient: () => grad,
  };
};

test('Tier 1A: post.js, core.js, and render.mjs wire lensK, shockwave, loadWords, /work/*, and Tier 2 exports', () => {
  const postSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'post.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'core.js'), 'utf8');
  const renderSrc = fs.readFileSync(path.join(rootDir, 'kit', 'tools', 'render.mjs'), 'utf8');

  for (const needle of ['uniform float uLensK;', 'uniform vec2 uRes;', 'uniform vec4 uShockwave;', 'lensK = 0', 'shockwave = null']) {
    assert.ok(postSrc.includes(needle), `post.js missing: ${needle}`);
  }
  for (const needle of ['lensK: C.lensK ?? C.ojo ?? 0', 'shockwave,', 'loadWords:', 'fgPos: Motion.fgPos', 'PaintedWater: Water.PaintedWater', 'cloth3D: Cloth.cloth3D', 'RopeBatch: Cloth.RopeBatch']) {
    assert.ok(coreSrc.includes(needle), `core.js missing: ${needle}`);
  }
  assert.ok(renderSrc.includes("rel.startsWith('/work/')"), 'render.mjs must serve read-only /work/* route');
});

test('Tier 1B: toon.ts preserves 31 FACE presets, exports 9 VISEMES, and renders comic face accessories + Actor3D faceKey', async () => {
  const tsSrc = fs.readFileSync(path.join(rootDir, 'kit', 'vendor', 'toon.ts'), 'utf8');
  const jsSrc = stripTypeScriptTypes(tsSrc, { mode: 'transform' });
  const T = await import(`data:text/javascript;base64,${Buffer.from(jsSrc, 'utf8').toString('base64')}`);

  assert.equal(Object.keys(T.FACE).length, 31, 'must preserve exact 31 FACE presets');
  assert.deepEqual([...T.VISEMES], ['closed', 'M', 'F', 'L', 'A', 'E', 'I', 'O', 'U']);

  const ctx = makeMockCtx();
  const pen = new T.Pen(ctx);
  assert.equal(T.drawVisemeMouth(pen, 'closed', 512, 300, 3.2), false);
  for (const v of ['M', 'F', 'L', 'A', 'E', 'I', 'O', 'U']) {
    assert.equal(T.drawVisemeMouth(pen, v, 512, 300, 3.2), true, `viseme ${v} should render`);
  }

  T.drawFace(pen, 512, 270, 330, {
    expr: 'smug', viseme: 'A', wink: 1,
    glasses: { color: '#d4a23e', style: 'half' },
    eyepatch: { side: -1, color: '#1e1a22' },
    tongue: 0.85,
    cigar: { side: 1, lit: true, phase: 2.4 },
  });
  T.drawFace(pen, 512, 270, 330, { expr: 'neutral', glasses: true, eyepatch: 1, cigar: true });
  assert.ok(ctx.ops > 100, 'expected canvas draw ops for visemes and accessories');

  const rig = new Actor3DMod.Actor3D({ jacket: '#357650', pants: '#3d4440', boots: '#221618', hat: 'fedora' }, { T, lightStyle: 'painterly' });
  rig.applyState({ expr: 'neutral' });
  const k0 = rig.faceKey;
  rig.applyState({ expr: 'neutral', viseme: 'O' });
  const k1 = rig.faceKey;
  rig.applyState({ expr: 'neutral', viseme: 'O', wink: -1, glasses: { style: 'round' }, eyepatch: 1, tongue: 0.7, cigar: { lit: true, phase: 1.0 } });
  const k2 = rig.faceKey;
  rig.applyState({ expr: 'neutral', viseme: 'O', wink: -1, glasses: { style: 'round' }, eyepatch: 1, tongue: 0.7, cigar: { lit: true, phase: 3.5 } });
  const k3 = rig.faceKey;
  assert.notEqual(k0, k1, 'viseme change must invalidate faceKey');
  assert.notEqual(k1, k2, 'accessories change must invalidate faceKey');
  assert.notEqual(k2, k3, 'cigar smoke phase change must invalidate faceKey');
  rig.dispose();
});

test('Tier 1C: wordFrame, createWordClock, visemeAt, swapExpr, whipCam, viajeCam, orbitCam, pushCam, fgPos', () => {
  const words = [
    { w: 'Pria', s: 0.0, e: 0.30 },
    { w: 'ini,', s: 0.35, e: 0.55 },
    { w: 'BOOM!', s: 0.60, e: 1.00 },
    { w: 'pria', s: 1.10, e: 1.40 },
    { w: 'fluffy', s: 1.50, e: 2.00 },
  ];
  assert.equal(Motion.wordFrame(words, 'pria', 1, 30), 0);
  assert.equal(Motion.wordFrame(words, 'pria', 2, 30), 33);
  assert.equal(Motion.wordFrame(words, 'boom', 1, 30), 18);
  assert.equal(Motion.wordFrame(words, 'missing', 1, 30), -1);

  const clk = Motion.createWordClock({ words }, 30);
  assert.equal(clk.W('ini'), 11);
  assert.equal(clk.at('boom', -4), 14);
  assert.deepEqual(clk.span('pria', 'boom'), [0, 18]);

  // Viseme lip-sync: labial onset M on "Pria" & "BOOM!", labiodental F on "fluffy", closed in gaps
  assert.equal(Motion.visemeAt(0, words, 30).viseme, 'M');
  assert.equal(Motion.visemeAt(18, words, 30).viseme, 'M');
  assert.equal(Motion.visemeAt(22, words, 30).viseme, 'O');
  assert.equal(Motion.visemeAt(45, words, 30).viseme, 'F');
  assert.equal(Motion.visemeAt(10, words, 30).speaking, false);
  assert.equal(Motion.visemeAt(10, words, 30).viseme, 'closed');

  // Blink-hidden expression swap
  assert.equal(Motion.swapExpr('neutral', 'shock', 0).expr, 'neutral');
  const mid = Motion.swapExpr('neutral', 'shock', 0.42);
  assert.equal(mid.expr, 'shock');
  assert.ok(mid.blink >= 0.99, `expected peak blink at t=0.42, got ${mid.blink}`);
  assert.equal(Motion.swapExpr('neutral', 'shock', 1).blink, 0);

  // whipCam SLERP maintains spherical gaze direction
  const cA = { pos: [0, 1.5, 5], look: [0, 1.5, 0], fov: 42, roll: 0, lensK: 0 };
  const cB = { pos: [0, 1.5, 5], look: [5, 1.5, 5], fov: 50, roll: 6, lensK: 0.25 };
  const w0 = Motion.whipCam(cA, cB, 0);
  const wMid = Motion.whipCam(cA, cB, 0.5);
  const w1 = Motion.whipCam(cA, cB, 1);
  assert.ok(Math.abs(w0.look[2] - 0) < 1e-6);
  assert.ok(Math.abs(w1.look[0] - 5) < 1e-6 && Math.abs(w1.lensK - 0.25) < 1e-6);
  const midDist = Motion.dist3(wMid.pos, wMid.look);
  assert.ok(Math.abs(midDist - 5) < 1e-5, `spherical SLERP must preserve look distance (got ${midDist})`);
  assert.ok(Math.abs(wMid.whip - 1) < 1e-6);

  // viajeCam non-uniform Hermite + stop: true anti-overshoot
  const keys = [
    { f: 0, pos: [0, 2, 8], look: [0, 1.2, 0], fov: 48, lensK: 0.1 },
    { f: 30, pos: [0, 2, 4], look: [0, 1.2, 0], fov: 44, stop: true },
    { f: 60, pos: [4, 2, 4], look: [0, 1.2, 0], fov: 50, lensK: 0.2 },
  ];
  const v0 = Motion.viajeCam(keys, 0);
  const v30 = Motion.viajeCam(keys, 30);
  const v45 = Motion.viajeCam(keys, 45);
  assert.deepEqual(v0.pos, [0, 2, 8]);
  assert.deepEqual(v30.pos, [0, 2, 4]);
  assert.ok(v45.pos[2] >= 3.99 && v45.pos[2] <= 4.01, `stop: true must avoid Z overshoot (got z=${v45.pos[2]})`);

  // orbitCam, pushCam, fgPos
  const orb = Motion.orbitCam([0, 1, 0], 5, 1.5, 0, 90, 1, { fov: 46 });
  assert.ok(Math.abs(orb.pos[0] - 5) < 1e-5 && Math.abs(orb.pos[2]) < 1e-5);
  const push = Motion.pushCam([0, 1.5, 6], [0, 1.5, 0], 0.5, 1);
  assert.ok(Math.abs(push.pos[2] - 3) < 1e-5);
  const fg = Motion.fgPos({ pos: [0, 1.5, 5], look: [0, 1.5, 0] }, 2.0, 0.8);
  assert.ok(Math.abs(fg[0] - 0.8) < 1e-6 && Math.abs(fg[1] - 3.0) < 1e-6);
});

test('Tier 2A: water.js PaintedWater is linear-HDR PostPipeline safe, NOINK, deterministic, and supports buoyancy/foam/wakes', () => {
  const src = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'water.js'), 'utf8');
  assert.ok(!src.includes('#include <tonemapping_fragment>'), 'water.js must output linear HDR without double tonemapping');
  assert.ok(!src.includes('#include <colorspace_fragment>'), 'water.js must output linear HDR without double sRGB encode');
  assert.ok(Water.WATER_PALETTES.day && Water.WATER_PALETTES.golden && Water.WATER_PALETTES.night);

  const scene = new THREE.Scene();
  const w = new Water.PaintedWater(scene, { mood: 'golden', rings: 24, sides: 24 });
  assert.ok(w.mesh.layers.isEnabled(NOINK) && !w.mesh.layers.isEnabled(0), 'water must be on NOINK layer only');
  assert.equal(w.mesh.frustumCulled, false);
  assert.equal(w.mesh.renderOrder, -1);

  const h1 = w.heightAt(3.2, -4.5, 1.25);
  const h2 = w.heightAt(3.2, -4.5, 1.25);
  assert.equal(h1, h2);
  assert.ok(Number.isFinite(h1) && Math.abs(h1) < 1.0);

  const fp = w.floatPose(0, 0, 0.4, 4.0, 1.8, 2.0);
  assert.ok(Number.isFinite(fp.y) && Number.isFinite(fp.rx) && Number.isFinite(fp.rz));

  w.foam = [{ a: [0, 0], b: [2, 0], r: 0.9 }];
  w.wakes = [{ c: [0, 0], dir: [1, 0], L: 5, B: 2, vel: 2.5 }];
  w.drift = (t) => [t * 1.5, 0];
  w.update(2.0, { position: { x: 10, y: 3, z: 12 } }, { mood: 'night', sunDir: [0.2, 0.5, 0.8], sunColor: '#88aaff' });
  assert.equal(w.mat.uniforms.uNE.value, 1);
  assert.equal(w.mat.uniforms.uNK.value, 1);
  assert.equal(w.mat.uniforms.uDer.value.x, 3.0);
  w.dispose();
});

test('Tier 2B: cloth.js cloth3D wind/backlight and RopeBatch single-draw-call merged aS geometry', () => {
  const ctx = makeMockCtx();
  Cloth.sailCanvas({ color: '#efe2c4', tears: 2, overlay: (g, W, H) => g.fillRect(0, 0, W * 0.2, H * 0.2) })(ctx, 256, 256);
  assert.ok(ctx.ops > 40);

  const sail = Cloth.cloth3D({ corners: [[0, 0], [3, 0], [2.8, 3.6], [0, 3.4]], edgeRope: 0.025, cutout: true });
  assert.equal(sail.children.length, 1, 'edgeRope should attach perimeter bolt-rope child');
  // Camera at +Z, sun at -Z => backlight translucency turns ON
  sail.update(1.5, [0, 0, -1], '#ffb860', { position: new THREE.Vector3(0, 1.5, 5) }, 0.6);
  // Camera at +Z, sun at +Z => front-lit, backlight glow stays 0
  sail.update(1.5, [0, 0, 1], '#ffb860', { position: new THREE.Vector3(0, 1.5, 5) }, 0.6);

  const pts = Cloth.catenary([0, 2, 0], [4, 2, 0], 0.5, 16);
  assert.equal(pts.length, 17);
  assert.ok(Math.abs(pts[8].y - 1.5) < 1e-5, `expected catenary midpoint sag to y=1.5, got ${pts[8].y}`);

  const rb = new Cloth.RopeBatch();
  rb.rope([0, 2, 0], [3, 2, 0], { sag: 0.25, r: 0.015 });
  rb.coil([1, 0, 1], 0.35, 4, 0.016);
  rb.ratlines([0, 0, 0], [0, 2.0, 0], [0.8, 0, 0], [0.8, 2.0, 0], 0.5, 0.01);
  const mat = Cloth.ropeMat('#c9a46a', { sway: 0.02 });
  const mesh = rb.build(mat);
  assert.ok(mesh.isMesh);
  assert.equal(mesh.userData.sinTinta, true);
  assert.ok(mesh.geometry.attributes.position.count > 200);
  assert.ok(mesh.geometry.attributes.aS, 'merged RopeBatch geometry must preserve aS attribute via mergeGeos');
  assert.equal(Cloth.ROPE_TIME.value, 0);
});

test('Tier 2C: build.js Batch.scope/put/box/cyl and all maquette prop builders construct cleanly', () => {
  const matA = new THREE.MeshStandardMaterial({ color: '#aa6633' });
  const matB = new THREE.MeshStandardMaterial({ color: '#336699' });
  const b = new Build.Batch();
  b.scope([10, 0, 0], [0, 0, 0], 1, () => {
    b.box(1, 1, 1, matA, 0, 0.5, 0, 0.02);
    b.cyl(0.2, 1, matB, 0, 1.5, 0);
    b.sphere(0.25, matB, 0, 2.2, 0);
  });
  const grp = b.buildGroup();
  assert.equal(grp.children.length, 2, 'Batch should merge into 1 mesh per material');
  const box = new THREE.Box3().setFromObject(grp);
  assert.ok(box.min.x >= 9.4 && box.max.x <= 10.6, `Batch.scope translation should place geometry around x=10, got [${box.min.x}, ${box.max.x}]`);

  assert.ok(Build.archGeo(0.5, 0.8, 0, Math.PI, 0.2).attributes.position.count > 20);
  assert.ok(Build.profileGeo([[-0.1, 0], [0.1, 0], [0, 0.2]], 0.05).attributes.position.count > 10);

  const fence = Build.picketFence3D([[0, 0], [4, 0], [4, 3]]);
  assert.ok(fence.children.some((c) => c.isInstancedMesh && c.count > 20));
  assert.ok(Build.archWindow3D({ lit: true }).children.length >= 2);
  assert.ok(Build.workbench3D().children.length >= 4);
  assert.ok(Build.oilDrum3D('#3f6f8a').children.length >= 1);
  assert.ok(Build.pallet3D().children.length >= 1);
  assert.ok(Build.crateStack3D().children.length >= 2);
  assert.ok(Build.tireStack3D({ count: 3 }).children.length >= 1);
  const lamp = Build.streetLamp3D({ height: 4.8 });
  assert.ok(lamp.children.length >= 2 && Array.isArray(lamp.userData.bulbPos));
  assert.ok(Build.wheel3D({ dual: true }).children.length >= 2);

  const truck = Build.classicTruck3D({ color: '#6f7d3c', openBed: false, number: '407' });
  assert.equal(truck.wheels.length, 4);
  truck.setWheelSpin(1.25);
  assert.ok(Math.abs(truck.wheels[0].rotation.z + 1.25) < 1e-6);
  const truckOpen = Build.classicTruck3D({ openBed: true, separateWheels: false });
  assert.equal(truckOpen.wheels.length, 0);
});

test('Tier 3: workflow templates exist and setup scripts wire NOTES.md', () => {
  for (const name of ['DIRECTION.md', 'NOTES.md', 'GATE.md', 'ONE_SHEET.md']) {
    const p = path.join(rootDir, 'kit', 'templates', name);
    assert.ok(fs.existsSync(p) && fs.readFileSync(p, 'utf8').length > 200, `missing template ${name}`);
  }
  const ps1 = fs.readFileSync(path.join(rootDir, 'kit', 'tools', 'setup.ps1'), 'utf8');
  const sh = fs.readFileSync(path.join(rootDir, 'kit', 'tools', 'setup.sh'), 'utf8');
  assert.ok(ps1.includes('NOTES.md'), 'setup.ps1 must copy NOTES.md template');
  assert.ok(sh.includes('NOTES.md'), 'setup.sh must copy NOTES.md template');
});
