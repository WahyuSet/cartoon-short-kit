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
