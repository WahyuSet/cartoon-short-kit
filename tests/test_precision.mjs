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
const {
  addAnchor, anchorWorld, placeOn, followHand,
  checkClearance, resolveClearance,
} = await import('../kit/engine/build.js');
const {
  Actor3D, Actor3DPool, getActorMetrics, solveArmIK,
} = await import('../kit/engine/actor3d.js');

test('addAnchor and anchorWorld track rotated/translated parent hierarchies accurately', () => {
  const root = new THREE.Group();
  root.position.set(2, 1, -3);
  root.rotation.y = Math.PI / 2; // local +Z maps to world +X
  const prop = new THREE.Group();
  prop.position.set(0, 0.5, 0);
  root.add(prop);

  const grip = addAnchor(prop, 'gripL', [0, 0.1, 1.0]);
  const wByObj = anchorWorld(grip);
  const wByName = anchorWorld(prop, 'gripL');
  const wByLocal = anchorWorld(prop, [0, 0.1, 1.0]);

  for (const w of [wByObj, wByName, wByLocal]) {
    assert.ok(Math.abs(w[0] - 3.0) < 1e-5, `expected x=3, got ${w[0]}`);
    assert.ok(Math.abs(w[1] - 1.6) < 1e-5, `expected y=1.6, got ${w[1]}`);
    assert.ok(Math.abs(w[2] - (-3.0)) < 1e-5, `expected z=-3, got ${w[2]}`);
  }
});

test('placeOn grounds meshes flush onto surfaces even inside offset zone groups', () => {
  const zone = new THREE.Group();
  zone.position.set(-24, 0.2, 5);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(2, 0.88, 1));
  counter.position.set(0, 0.44, 0); // top at local 0.88 -> world 1.08
  zone.add(counter);

  const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8));
  loaf.scale.set(1.2, 0.7, 0.9); // vertical half-height = 0.084
  zone.add(loaf);

  const surfY = placeOn(loaf, counter, 0.3, -0.1);
  assert.ok(Math.abs(surfY - 1.08) < 1e-5);
  assert.ok(Math.abs(loaf.position.x - 0.3) < 1e-5);
  assert.ok(Math.abs(loaf.position.z - (-0.1)) < 1e-5);

  loaf.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(loaf);
  assert.ok(Math.abs(box.min.y - 1.08) < 1e-4, `loaf bottom should sit flush at 1.08, got ${box.min.y}`);
});

test('checkClearance and resolveClearance separate actors from boxes/cylinders and ignore overhead props', () => {
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 1.0));
  counter.name = 'counter';
  counter.position.set(0, 0.45, 0); // x in [-1,1], z in [-0.5,0.5], y in [0,0.9]

  const chandelier = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.4, 1.0));
  chandelier.name = 'chandelier';
  chandelier.position.set(0, 2.8, 0); // overhead, outside [0, 1.85]

  const bucket = { name: 'bucket', x: 1.5, z: 0.9, r: 0.22, minY: 0, maxY: 0.45 };
  const obs = [counter, chandelier, bucket];

  // Actor overlapping counter front edge at (0, 0.65) with radius 0.26 + pad 0.03 = 0.29 (needs z >= 0.79)
  const hits = checkClearance(0, 0.65, 0.26, obs);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, 'counter');

  const res = resolveClearance(0, 0.65, 0.26, obs);
  assert.equal(res.moved, true);
  assert.ok(res.z >= 0.789, `expected z pushed >= 0.79, got ${res.z}`);
  assert.equal(checkClearance(res.x, res.z, 0.26, obs).length, 0);

  // Actor overlapping cylinder bucket resolves cleanly
  const resB = resolveClearance(1.6, 0.9, 0.26, obs);
  assert.equal(resB.moved, true);
  assert.equal(checkClearance(resB.x, resB.z, 0.26, obs).length, 0);
});

test('getActorMetrics matches Actor3D rig geometry exactly and scales cleanly', () => {
  for (const build of ['adult', 'stout', 'kid']) {
    const outfit = { build, jacket: '#335588' };
    const rig = new Actor3D(outfit, { renderMode: 'B' });
    const m = getActorMetrics(outfit, 1);
    assert.ok(Math.abs(rig.hipY - m.hipY) < 1e-6);
    assert.ok(Math.abs(rig.hipY + rig.headPivot.position.y - m.neckY) < 1e-6);
    assert.ok(Math.abs(rig.hipY + rig.armR.shoulder.position.y - m.shoulderY) < 1e-6);
    const m2 = getActorMetrics(outfit, 1.2);
    assert.ok(Math.abs(m2.neckY - m.neckY * 1.2) < 1e-6);
    assert.ok(Math.abs(m2.reach - m.reach * 1.2) < 1e-6);
    rig.dispose();
  }
});

test('torso-avoiding arm IK keeps hand pinned, bows outside torso mesh, and reports reach overflow', () => {
  const m = getActorMetrics({ build: 'stout' }, 1);
  const shPos = new THREE.Vector3(-m.shoulderX, m.shoulderY - m.hipY, 0);
  // Cross-body in-reach target (~0.47m < 0.52m reach) in front of the opposite side of chest
  const target = [0.12, m.torsoCenterY - m.hipY, 0.28];
  const ikRaw = solveArmIK(shPos, target, m.armUpper, m.armFore, -1, null, null);
  const ik = solveArmIK(shPos, target, m.armUpper, m.armFore, -1, null, m._localTorso);
  assert.ok(ik.handPos.distanceTo(new THREE.Vector3(...target)) < 0.01, 'hand must still hit exact target');
  assert.equal(ik.reachExceeded, 0);

  // Verify torso-avoiding IK moves elbow strictly outside the actual torso capsule surface & improves clearance
  const qRaw = Math.hypot(ikRaw.elbowPos.x / m.torsoRx, ikRaw.elbowPos.z / m.torsoRz);
  const qClear = Math.hypot(ik.elbowPos.x / m.torsoRx, ik.elbowPos.z / m.torsoRz);
  assert.ok(qClear > qRaw + 0.15, `expected clear IK (${qClear}) to beat raw IK (${qRaw})`);
  assert.ok(qClear >= 0.99, `elbow must clear actual torso capsule surface: q=${qClear}`);

  // Out-of-reach target reports positive reachExceeded via Actor3DPool.auditReach()
  const scene = new THREE.Scene();
  const pool = new Actor3DPool(scene, { renderMode: 'B', lightStyle: 'ricks' });
  pool.update({
    id: 'baker', outfit: { build: 'stout', jacket: '#884422' },
    x: 0, y: 0, z: 0,
    armTargetR: { world: [2.0, 1.2, 0.5] },
    propR: 'hammer', propOffsetR: [0.02, -0.05, 0.03], propRotR: [0.2, 0, 0], propScaleR: 1.1,
  });
  const reachIssues = pool.auditReach();
  assert.equal(reachIssues.length, 1);
  assert.equal(reachIssues[0].id, 'baker');
  assert.equal(reachIssues[0].side, 'R');
  assert.ok(reachIssues[0].excess > 1.0);

  // Post-pose handWorld + followHand lock a world prop cleanly onto the hand socket
  const handPos = pool.handWorld('baker', 'R');
  assert.ok(Array.isArray(handPos) && handPos.length === 3 && handPos.every(Number.isFinite));
  const worldProp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  const zone = new THREE.Group();
  zone.position.set(1, 0, -1);
  zone.add(worldProp);
  followHand(worldProp, handPos, { offset: [0, 0.05, 0] });
  const wp = anchorWorld(worldProp);
  assert.ok(Math.abs(wp[0] - handPos[0]) < 1e-5);
  assert.ok(Math.abs(wp[1] - (handPos[1] + 0.05)) < 1e-5);
  assert.ok(Math.abs(wp[2] - handPos[2]) < 1e-5);

  pool.dispose();
});

test('Actor3D getHeadWorld / getFeetWorld detect grounded vs sunken feet and core.js/render.mjs wire camera & framing audits', () => {
  const rig = new Actor3D({ build: 'adult', jacket: '#336699' }, { renderMode: 'A' });
  const m = getActorMetrics({ build: 'adult', jacket: '#336699' }, 1);

  // Standing flush at y=0
  rig.applyState({ x: 1, y: 0, z: -2 });
  const head0 = rig.getHeadWorld();
  assert.ok(Math.abs(head0[0] - 1) < 1e-3 && Math.abs(head0[1] - m.headCenterY) < 0.05 && Math.abs(head0[2] - (-2)) < 0.06);
  const feet0 = rig.getFeetWorld();
  const minSole0 = Math.min(feet0.L[1], feet0.R[1]) - feet0.soleOffset;
  assert.ok(minSole0 >= feet0.groundY - 0.01, `normal stand should not sink: minSole=${minSole0}`);

  // Standing on raised deck y=6 + built-in stances stay above groundY
  for (const st of [
    { y: 6, stance: 'normal' },
    { y: 6, stance: 'wide' },
    { y: 6, stance: 'lungeR' },
    { y: 6, stance: 'cower' },
    { y: 6, mode: 'sit' },
    { y: 6, mode: 'march', walkPhase: 0.35, stepLen: 0.56 },
  ]) {
    rig.applyState(st);
    const ft = rig.getFeetWorld();
    const sole = Math.min(ft.L[1], ft.R[1]) - ft.soleOffset;
    assert.ok(sole >= ft.groundY - 0.035, `state ${JSON.stringify(st)} falsely sunk: sole=${sole} vs ground=${ft.groundY}`);
  }

  // Explicit sunken foot IK target (with crouch bodyDrop) AND accidental y < 0 placement are both detected
  rig.applyState({ y: 0, ground: 0, bodyDrop: -0.15, footL: [-0.15, -0.10, 0] });
  const ftSink = rig.getFeetWorld();
  const soleSink = Math.min(ftSink.L[1], ftSink.R[1]) - ftSink.soleOffset;
  assert.ok(soleSink < ftSink.groundY - 0.035, `sunken IK foot should drop below ground: sole=${soleSink}`);

  rig.applyState({ y: -0.10 });
  const ftUnder = rig.getFeetWorld();
  const soleUnder = Math.min(ftUnder.L[1], ftUnder.R[1]) - ftUnder.soleOffset;
  assert.ok(soleUnder < ftUnder.groundY - 0.035, `actor placed at y < 0 without ground override should flag sink: sole=${soleUnder}`);

  // Projection into 9:16 camera catches subtitle-zone drop and side-edge clip
  const cam = new THREE.PerspectiveCamera(50, 1080 / 1920, 0.1, 100);
  cam.position.set(0, 1.5, 5);
  cam.lookAt(0, 1.4, 0);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();

  rig.applyState({ x: 0, y: 0, z: 0 });
  const ndcOk = new THREE.Vector3(...rig.getHeadWorld()).project(cam);
  assert.ok(Math.abs(ndcOk.x) <= 0.84 && ndcOk.y > -0.48 && ndcOk.y < 0.88);

  rig.applyState({ x: 1.5, y: 0, z: 0 });
  const ndcEdge = new THREE.Vector3(...rig.getHeadWorld()).project(cam);
  assert.ok(Math.abs(ndcEdge.x) > 0.84, `expected head near/past right edge: ndc.x=${ndcEdge.x}`);
  rig.dispose();

  // Verify core.js & render.mjs wire window.auditCameras, framing, footSinks, and AUDIT_STRICT
  const coreSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'core.js'), 'utf8');
  const renderSrc = fs.readFileSync(path.join(rootDir, 'kit', 'tools', 'render.mjs'), 'utf8');
  for (const needle of ['window.auditCameras', 'Motion.checkCameraCurves', 'rig.getHeadWorld()', 'rig.getFeetWorld()', 'framing, footSinks']) {
    assert.ok(coreSrc.includes(needle), `core.js missing: ${needle}`);
  }
  for (const needle of ['window.auditCameras', 'CAM AUDIT OK', 'CAM AUDIT WARN', 'footSink', 'AUDIT_STRICT']) {
    assert.ok(renderSrc.includes(needle), `render.mjs missing: ${needle}`);
  }
});
