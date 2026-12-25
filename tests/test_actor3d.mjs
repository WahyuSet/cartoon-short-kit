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
const { Actor3D, Actor3DPool, ARM_POSES, HAIR_STYLES, isHairStyle, blendArm, buildHat3D, buildBeard3D, buildProp3D, solveLegIK, solveArmIK } = await import('../kit/engine/actor3d.js');
const { M, walkCycle } = await import('../kit/engine/motion.js');
const { NOINK } = await import('../kit/engine/ink.js');

const countMeshes = (obj) => {
  let n = 0;
  obj.traverse((o) => { if (o.isMesh) n++; });
  return n;
};

test('Actor3D builds valid 3D mesh hierarchy (noodle default + tube option + Mode B always-on outline)', () => {
  const actor = new Actor3D({
    jacket: '#2c7050', vest: '#204f38', shirt: '#ffffff', tie: '#d44c2a',
    hat: 'bowler', hatCol: '#2e2420', hatBand: '#e6b13e', beard: '#554433', cape: '#992222',
  }, { renderMode: 'D' });

  assert.equal(actor.limbStyle, 'noodle');
  assert.ok(countMeshes(actor.root) >= 12, 'expected head, torso, noodle limbs, feet, hat, beard, cape meshes');
  // Mode D defaults to RicksClips Solidify outline shells on NOINK (matching Mode B, zero double-stroking with world InkPass)
  assert.equal(actor.headMesh.layers.isEnabled(NOINK), true);
  assert.equal(actor.torsoMesh.layers.isEnabled(NOINK), true);
  assert.ok(actor.headMesh.children.length >= 1, 'Mode D head must have BackSide outline shell');
  assert.ok(actor.torsoMesh.children.length >= 1, 'Mode D torso must have BackSide outline shell');
  assert.equal(actor.armL.tubeMesh.layers.isEnabled(NOINK), true);
  assert.equal(actor.legL.tubeMesh.layers.isEnabled(NOINK), true);
  assert.equal(actor.headMesh.castShadow, true);
  assert.equal(actor.armL.tubeMesh.castShadow, true);

  // Opt-out outline: 'inkpass' keeps Mode D head & torso on Layer 0 for world InkPass
  const inkPassD = new Actor3D({ jacket: '#2c7050', hat: 'bowler', outline: 'inkpass' }, { renderMode: 'D' });
  assert.equal(inkPassD.headMesh.layers.isEnabled(0), true);
  assert.equal(inkPassD.headMesh.children.length, 0);
  inkPassD.dispose();

  // Verify realistic standing height (~1.5 - 2.2 m)
  const box = new THREE.Box3().setFromObject(actor.root);
  const size = new THREE.Vector3();
  box.getSize(size);
  assert.ok(size.y > 1.5 && size.y < 2.2, `unexpected 3D actor height: ${size.y}`);
  actor.dispose();

  // Mode B automatically attaches uniform BackSide outline shells + soft-globe emissiveMap lift
  const modeB = new Actor3D({ jacket: '#218a77', vCollar: '#c8342a', ribHem: '#c9942a', hat: 'beanie', hatCol: '#dca028', hair: '#2b1c17', bangs: 'wavy' }, { renderMode: 'B' });
  assert.ok(modeB.headMesh.children.length >= 1, 'Mode B head must have BackSide outline shell');
  assert.ok(modeB.torsoMesh.children.length >= 1, 'Mode B torso must have BackSide outline shell');
  assert.ok(modeB.hatGroup && countMeshes(modeB.hatGroup) >= 4, 'beanie dome+cuff + outline shells');
  assert.ok(modeB.headMesh.material.emissiveIntensity > 0.2 && modeB.headMesh.material.emissiveMap === modeB.headTex, 'Mode B head uses soft-globe emissiveMap lift');
  modeB.dispose();

  // Classic sleeved tube limbStyle remains supported
  const tube = new Actor3D({ jacket: '#335588', hat: 'fedora', limbStyle: 'tube' }, { renderMode: 'A' });
  assert.equal(tube.armL.tubeMesh, null);
  assert.ok(countMeshes(tube.root) >= 16);
  tube.dispose();
});

test('all 23 ArmPose presets, blendArm(), and custom 3D arm arrays apply cleanly with finite rotations', () => {
  const actor = new Actor3D({ jacket: '#335588', hat: 'fedora' }, { renderMode: 'A' });
  const poses = Object.keys(ARM_POSES);
  assert.equal(poses.length, 23);
  for (const pose of poses) {
    actor.applyState({ x: 1, y: 0, z: -2, yaw: 0.7, armL: pose, armR: pose, wave: 1.5 });
    for (const arm of [actor.armL, actor.armR]) {
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Number.isFinite(arm.shoulder.rotation[axis]), `non-finite shoulder.${axis} for ${pose}`);
        assert.ok(Number.isFinite(arm.elbow.rotation[axis]), `non-finite elbow.${axis} for ${pose}`);
      }
    }
    if (pose === 'none') assert.equal(actor.armL.shoulder.visible, false);
    else assert.equal(actor.armL.shoulder.visible, true);
  }
  const mid = blendArm('hang', 'up', 0.5);
  assert.ok(mid[0] > ARM_POSES.hang.sp && mid[0] < ARM_POSES.up.sp);
  const over = blendArm('hang', 'up', 0.6, M.back);
  assert.ok(over[0] > ARM_POSES.up.sp, 'M.back easing should overshoot target arm pitch');

  actor.applyState({ armL: [1.1, 0.4, -0.2, 0.9, -0.5], armR: mid });
  assert.ok(Math.abs(actor.armL.shoulder.rotation.x + 1.1) < 1e-6);
  assert.ok(Math.abs(actor.armL.elbow.rotation.z - 0.5) < 1e-6);
  actor.dispose();
});

test('all 3D hats, 11 hair styles (flush painted + 3D accents), and 12 built-in 3D props construct cleanly', () => {
  const hats = ['fedora', 'bowler', 'flatcap', 'cap', 'tophat', 'shako', 'shako_tall', 'beret', 'bonnet', 'helmet', 'crown'];
  const flushOnlyHair = new Set(['hair', 'hair_bowl', 'hair_sidepart']);
  assert.equal(HAIR_STYLES.length, 11);
  for (const hStyle of HAIR_STYLES) assert.equal(isHairStyle(hStyle), true);
  assert.equal(isHairStyle('fedora'), false);
  for (const hat of hats) {
    const h = buildHat3D({ hat, hatCol: '#443322', cap: '#cc3333', hair: '#332211' }, 'D', 0.3);
    assert.ok(h && countMeshes(h) >= 1, `hat '${hat}' produced no meshes`);
  }
  for (const hStyle of HAIR_STYLES) {
    const h = buildHat3D({ hat: hStyle, hair: '#4d3826' }, 'D', 0.3);
    if (flushOnlyHair.has(hStyle)) assert.equal(h, null, `flush hair '${hStyle}' should paint directly on headTex with no protruding helmet`);
    else assert.ok(h && countMeshes(h) >= 1, `3D accent hair '${hStyle}' produced no meshes`);
  }
  // hair_balding_white defaults to crisp silver-white when outfit.hair is omitted
  const whiteBald = buildHat3D({ hat: 'hair_balding_white' }, 'A', 0.3);
  let whiteMesh = null;
  whiteBald.traverse((o) => { if (o.isMesh && !whiteMesh) whiteMesh = o; });
  assert.ok(whiteMesh && whiteMesh.material.color.getHexString() === 'e6e8ec', 'hair_balding_white should default to #e6e8ec');
  // Mode B outline shells attach cleanly to multi-part hair models, and hatPop does not detach hair from scalp
  const mulletB = new Actor3D({ jacket: '#3b4a66', hat: 'hair_mullet', hair: '#4a2e1d' }, { renderMode: 'B' });
  assert.ok(countMeshes(mulletB.hatGroup) >= 10, 'Mode B mullet should include hair meshes + BackSide outline shells');
  const mulletBaseY = mulletB.hatGroup.position.y;
  mulletB.applyState({ hatPop: 0.16, hatTilt: 0.2 });
  assert.equal(mulletB.hatGroup.position.y, mulletBaseY, 'hatPop must not detach hair from head');
  mulletB.dispose();

  // Combining any 3D hat + hairStyle builds separate hairGroup glued to scalp while hatPop lifts only the hat
  const combo = new Actor3D(
    { jacket: '#e87830', hat: 'cap', hatCol: '#df3c34', hairStyle: 'hair_ponytail', hair: '#3d2416' },
    { renderMode: 'D' },
  );
  assert.ok(combo.hatGroup && countMeshes(combo.hatGroup) >= 3, 'combo should keep full 3D cap');
  assert.ok(combo.hairGroup && countMeshes(combo.hairGroup) >= 5, 'combo should build separate 3D ponytail hairGroup');
  assert.equal(combo.hairGroup.children[0].layers.isEnabled(NOINK), true, 'Mode D hairGroup must sit on NOINK');
  const comboHatY = combo.hatGroup.position.y;
  const comboHairY = combo.hairGroup.position.y;
  combo.applyState({ hatPop: 0.14, hatTilt: 0.12 });
  assert.ok(Math.abs(combo.hatGroup.position.y - (comboHatY + 0.14)) < 1e-6, 'hatPop must lift the cap');
  assert.equal(combo.hairGroup.position.y, comboHairY, 'hatPop must NOT detach hairGroup from scalp');
  combo.dispose();

  // Under-hat curly hair suppresses upper-crown puffs so curls never poke through the hat top
  const fullCurly = buildHat3D({ hat: 'hair_curly', hair: '#2e1d14' }, 'D', 0.3);
  const underCurly = buildHat3D({ hat: 'hair_curly', hair: '#2e1d14', _underHat: true }, 'D', 0.3);
  assert.ok(countMeshes(underCurly) < countMeshes(fullCurly), '_underHat curly hair should omit crown-poking puffs');

  const props = ['shovel', 'pickaxe', 'broken_pickaxe', 'coin', 'goldnugget', 'moneybag', 'moneybag_gbp', 'lantern', 'sword', 'rifle', 'hammer', 'cup', 'book'];
  for (const prop of props) {
    const p = buildProp3D(prop, 'D');
    assert.ok(p && countMeshes(p) >= 1, `prop '${prop}' produced no meshes`);
  }
});

test('active stances, squash/stretch, hatPop, shrug, jumpY, and extended faceKey work cleanly', () => {
  const actor = new Actor3D({ jacket: '#d9382e', hat: 'crown' }, { renderMode: 'A' });
  const baseHatY = actor.hatGroup.position.y;
  const baseShY = actor.armL.shoulder.position.y;

  actor.applyState({
    y: 0, jumpY: 0.15, bob: 0.04,
    stance: 'lungeR',
    squash: 0.2, headSquash: -0.15,
    hatPop: 0.12, hatTilt: 0.18,
    shrugL: 0.05, shrugR: 0.08,
    expr: 'panic', look: 0.5, lookY: -0.4, pupilScale: 0.7, mouthOpen: 0.8, browL: -3, browR: [2, -2], sweat: 3,
  });
  assert.ok(Math.abs(actor.root.position.y - 0.15) < 1e-6);
  assert.ok(actor.legR.hip.rotation.x < -0.5 && actor.legR.knee.rotation.x > 0.6, 'lungeR should bend front right leg');
  assert.ok(actor.bodyPivot.scale.y < 1 && actor.bodyPivot.scale.x > 1, 'positive squash flattens Y and widens X/Z');
  assert.ok(actor.headPivot.scale.y > 1 && actor.headPivot.scale.x < 1, 'negative headSquash stretches Y');
  assert.ok(Math.abs(actor.hatGroup.position.y - (baseHatY + 0.12)) < 1e-6);
  assert.ok(Math.abs(actor.hatGroup.rotation.z - 0.18) < 1e-6);
  assert.ok(Math.abs(actor.armL.shoulder.position.y - (baseShY + 0.05)) < 1e-6);
  assert.ok(Math.abs(actor.armR.shoulder.position.y - (baseShY + 0.08)) < 1e-6);

  const key1 = actor.faceKey;
  actor.applyState({ expr: 'panic', look: 0.5, lookY: 0.4, mouthOpen: 0.2, browL: 2, sweat: 1 });
  assert.notEqual(actor.faceKey, key1, 'changing lookY/mouthOpen/brow/sweat must invalidate faceKey');

  for (const stance of ['normal', 'wide', 'lungeL', 'lungeR', 'cower', 'jump']) {
    actor.applyState({ stance });
    assert.ok(Number.isFinite(actor.legL.hip.rotation.x) && Number.isFinite(actor.bodyPivot.position.y));
  }
  actor.dispose();
});

test('Actor3DPool reuses rig instances by id and animates walk & sit states', () => {
  const scene = new THREE.Scene();
  const pool = new Actor3DPool(scene, { renderMode: 'D' });
  const outfit = { jacket: '#577894', hat: 'flatcap', build: 'adult' };

  pool.beginFrame();
  const r1 = pool.update({ id: 'miner', x: 0, y: 0, z: 0, outfit, mode: 'march', walkPhase: 0.25, propR: 'pickaxe' });
  assert.ok(r1.legL.hip.rotation.x < -0.1, 'walking phase 0.25 should swing left leg forward');
  assert.ok(r1.armR.propObj !== null, 'propR pickaxe should be attached to right handSocket');

  pool.beginFrame();
  const r2 = pool.update({ id: 'miner', x: 2, y: 0, z: -1, outfit, mode: 'sit', propR: 'shovel' });
  assert.equal(r1, r2, 'pool must reuse existing Actor3D instance for same id & outfit');
  assert.ok(r2.legL.hip.rotation.x < -1.4 && r2.legL.knee.rotation.x > 1.3, 'sit mode should bend hips and knees');
  assert.equal(pool.actors.size, 1);

  pool.dispose();
  assert.equal(pool.actors.size, 0);
});

test('Actor3D 2-bone leg IK lands feet accurately with zero foot-skating during stance', () => {
  const actor = new Actor3D({ jacket: '#2e5d9e', hat: 'flatcap' }, { renderMode: 'A', lightStyle: 'ricks' });
  assert.equal(actor.defaultFaceStyle, 'classic');
  assert.ok(actor.headMesh.children.length >= 1, 'lightStyle=ricks should attach weighted plum outline shell');

  // Verify RicksClips 3.5 HH adult proportions (legs ~1.4 HH)
  const hh = 2 * actor.build.headR * actor.build.headSy;
  const legRatio = actor.build.legLen / hh;
  assert.ok(legRatio >= 1.35 && legRatio <= 1.50, `expected leg/HH ~1.41, got ${legRatio.toFixed(2)}`);

  // Explicit footL / footR IK accuracy (< 2 mm error for reachable targets)
  const targetL = [-0.14, 0.14, 0.22];
  const targetR = [0.12, 0.06, -0.18];
  actor.applyState({ footL: targetL, footR: targetR });
  actor.root.updateMatrixWorld(true);
  const posL = new THREE.Vector3();
  const posR = new THREE.Vector3();
  actor.legL.foot.getWorldPosition(posL);
  actor.legR.foot.getWorldPosition(posR);
  assert.ok(posL.distanceTo(new THREE.Vector3(...targetL)) < 0.002, `footL IK error too high: ${posL.toArray()}`);
  assert.ok(posR.distanceTo(new THREE.Vector3(...targetR)) < 0.002, `footR IK error too high: ${posR.toArray()}`);

  // Zero foot-skating across stance frames (left stance occurs while phase in 0.25..0.75)
  const stepLen = 0.56;
  const speed = 1.4;
  const stanceWorldZs = [];
  const stanceWorldYs = [];
  for (let f = 8; f <= 16; f++) {
    const w = walkCycle(f, 0, speed, stepLen, 30);
    // Ensure we sample purely inside left leg stance (uL = phase - 0.25 in 0..0.5)
    const uL = ((w.phase - 0.25) % 1 + 1) % 1;
    if (uL > 0.05 && uL < 0.45) {
      actor.applyState({ x: 0, y: 0, z: w.dist, mode: 'march', walkPhase: w.phase, stepLen: w.stepLen });
      actor.root.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      actor.legL.foot.getWorldPosition(wp);
      stanceWorldZs.push(wp.z);
      stanceWorldYs.push(wp.y);
    }
  }
  assert.ok(stanceWorldZs.length >= 4, 'expected multiple frames inside left stance');
  const zSpread = Math.max(...stanceWorldZs) - Math.min(...stanceWorldZs);
  const yMax = Math.max(...stanceWorldYs);
  assert.ok(zSpread < 0.003, `expected zero foot-skating (zSpread < 3mm), got ${(zSpread * 1000).toFixed(2)}mm`);
  assert.ok(Math.abs(yMax - actor._footSoleY) < 0.003, `planted foot lifted off ground: y=${yMax}`);

  // Direct solveLegIK sanity
  const sol = solveLegIK(new THREE.Vector3(-0.1, 0.74, 0), [-0.1, 0.02, 0.25], 0.37, 0.35);
  assert.ok(sol.hipRx < 0 && sol.kneeRx > 0 && Number.isFinite(sol.hipRz));
  actor.dispose();
});

test('Actor3D 2-bone arm IK locks hand socket to local and world targets cleanly', () => {
  const actor = new Actor3D({ jacket: '#c84b3e', hat: 'bowler' }, { renderMode: 'A', lightStyle: 'ricks' });
  const localTgt = [0.22, 0.38, 0.34];
  actor.applyState({ x: 1.5, y: 0, z: -2.0, yaw: 0.4, armTargetR: localTgt });
  actor.root.updateMatrixWorld(true);
  const handLocal = new THREE.Vector3();
  actor.armR.socket.getWorldPosition(handLocal);
  actor.bodyPivot.worldToLocal(handLocal);
  assert.ok(handLocal.distanceTo(new THREE.Vector3(...localTgt)) < 0.002, `local arm IK error: ${handLocal.toArray()}`);

  const worldTgt = [1.85, 1.15, -1.72];
  actor.applyState({ x: 1.5, y: 0, z: -2.0, yaw: 0.4, armTargetR: { world: worldTgt } });
  actor.root.updateMatrixWorld(true);
  const handWorld = new THREE.Vector3();
  actor.armR.socket.getWorldPosition(handWorld);
  assert.ok(handWorld.distanceTo(new THREE.Vector3(...worldTgt)) < 0.002, `world arm IK error: ${handWorld.toArray()}`);

  const ik = solveArmIK(new THREE.Vector3(0.2, 0.48, 0), [0.25, 0.35, 0.32], 0.27, 0.25, 1);
  assert.ok(ik.qShoulder.isQuaternion && ik.qElbow.isQuaternion);

  // outline='shell' moves head & torso to NOINK for pure Blender Solidify outlines
  const shellActor = new Actor3D({ jacket: '#2e5d9e', outline: 'shell' }, { renderMode: 'A', lightStyle: 'ricks' });
  assert.equal(shellActor.headMesh.layers.isEnabled(NOINK), true);
  assert.equal(shellActor.torsoMesh.layers.isEnabled(NOINK), true);
  shellActor.dispose();
  actor.dispose();
});

test('upgraded custom details: linear torso UVs, object-space chin contour, 14 hats, 3 beard styles, 15 outlined props & soot', () => {
  // 1. Original proportions preserved & torso linear height UVs strictly monotonic [0..1]
  const actor = new Actor3D({
    jacket: '#3ec4a8', pantsCap: '#453838', bandana: '#cf3832', suspenders: '#4e372e', pocket: true,
    hat: 'conductor', cape: '#c8342e', dress: '#5a8fc2', beard: '#8c552b', beardStyle: 'royal',
  }, { renderMode: 'D', lightStyle: 'ricks' });
  assert.equal(actor.build.headR, 0.265);
  assert.equal(actor.build.torsoR, 0.205);
  assert.equal(actor.build.legLen, 0.72);

  const tPos = actor.torsoMesh.geometry.attributes.position;
  const tUv = actor.torsoMesh.geometry.attributes.uv;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let i = 0; i < tPos.count; i++) {
    const expectedV = (tPos.getY(i) - minY) / (maxY - minY);
    assert.ok(Math.abs(tUv.getY(i) - expectedV) < 1e-4, `torso UV v mismatch at vertex ${i}`);
  }

  // 2. Object-space chin contour + env-aware soft cel cache key + uniform shells on cape/skirt/beard/props
  const headKey = actor.headMesh.material.customProgramCacheKey();
  assert.ok(headKey.includes('chin2_obj_') && headKey.includes('flatCel2_env_'), `unexpected head material key: ${headKey}`);
  // Mode B non-ricks standard material chains customProgramCacheKey with bound `this` (no TypeError!)
  const modeBStd = new Actor3D({ jacket: '#556677' }, { renderMode: 'B', lightStyle: 'bright' });
  const stdKey = modeBStd.headMesh.material.customProgramCacheKey();
  assert.ok(typeof stdKey === 'string' && stdKey.includes('chin2_obj_'), `Mode B standard head key broken: ${stdKey}`);
  modeBStd.dispose();
  assert.ok(actor.cape && actor.cape.children.length >= 1 && actor.cape.layers.isEnabled(NOINK), 'cape must have outline shell on NOINK');
  assert.ok(actor.skirt && actor.skirt.children.length >= 1 && actor.skirt.layers.isEnabled(NOINK), 'skirt must have outline shell on NOINK');
  assert.ok(actor.beardGroup && countMeshes(actor.beardGroup) >= 2, 'sculpted beard must include mesh + outline shell');

  // 3. Auto-outlined built-in props including new shield & cane
  actor.applyState({ propL: 'shield', propR: 'cane', soot: 0.7 });
  assert.ok(actor.armL.propObj && countMeshes(actor.armL.propObj) >= 2, 'shield should attach mesh + outline shell');
  assert.ok(actor.armR.propObj && countMeshes(actor.armR.propObj) >= 4, 'cane should attach shaft+knob + outline shells');
  const kSoot = actor.faceKey;
  actor.applyState({ propL: 'shield', propR: 'cane', soot: 0.0 });
  assert.notEqual(actor.faceKey, kSoot, 'changing soot must invalidate faceKey');
  actor.dispose();

  // 4. All 14 hats (including conductor, knight_helm, helmetStyle='roman', seamless 5-point crown) + 3 beard styles + 15 props
  for (const hat of ['beanie', 'conductor', 'fedora', 'bowler', 'flatcap', 'cap', 'tophat', 'shako', 'shako_tall', 'beret', 'bonnet', 'helmet', 'knight_helm', 'crown']) {
    const h = buildHat3D({ hat, hatCol: '#445566', hatBand: '#eab834' }, 'D', 0.265, true);
    assert.ok(h && countMeshes(h) >= 1, `hat '${hat}' produced no meshes`);
  }
  const romanHelm = buildHat3D({ hat: 'helmet', helmetStyle: 'roman' }, 'D', 0.265, true);
  assert.ok(romanHelm && countMeshes(romanHelm) >= 3);
  for (const beardStyle of ['royal', 'short', 'long']) {
    const bd = buildBeard3D({ beard: '#8c552b', beardStyle }, 'D', 0.265, true);
    assert.ok(bd && countMeshes(bd) >= 1, `beardStyle '${beardStyle}' produced no meshes`);
  }
  for (const prop of ['shovel', 'pickaxe', 'broken_pickaxe', 'coin', 'goldnugget', 'moneybag', 'moneybag_gbp', 'lantern', 'sword', 'shield', 'cane', 'rifle', 'hammer', 'cup', 'book']) {
    const p = buildProp3D(prop, 'D', true);
    assert.ok(p && countMeshes(p) >= 1, `prop '${prop}' produced no meshes`);
  }

  // 5. All new & upgraded costume combos construct cleanly (waistcoat, armor, royalRobe, apron, toga)
  for (const outfit of [
    { build: 'stout', jacket: '#dba724', waistcoat: true, watchChain: true, pantsCap: true, hat: 'bowler' },
    { armor: '#a3b1bf', armorCross: '#cc332e', hat: 'knight_helm', cape: '#c8342e' },
    { royalRobe: '#8c2246', robeTrim: '#eab834', tunic: '#f2e8da', hat: 'crown', beard: '#8c552b' },
    { jacket: '#6e523a', apron: '#d9ccb2', hat: 'beret', soot: 0.5 },
    { jacket: '#f4efe2', toga: '#cfa03a', hat: 'hair_curly' },
  ]) {
    const a = new Actor3D(outfit, { renderMode: 'D', lightStyle: 'ricks' });
    assert.equal(a.torsoTex.image.width, 1024);
    assert.equal(a.torsoTex.image.height, 1024);
    a.dispose();
  }
});
