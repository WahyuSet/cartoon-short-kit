import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deg, clamp, lerp, lerp3, ramp, dist3, q, M, spline,
  gaussianBell, sampleBell, zoomAccent, camFromKeys, lerpCam, camTrack, lerpDof,
  handheldDrift, lookToward, flyCam, checkCameraCurves,
  idle, blinkAt, walk, walkCycle,
  idle3D, idleRicks, reactPop, lungeAnim, laughAnim, talkAnim, lookDart, beatSwitch,
} from '../kit/engine/motion.js';

test('scalar, degree, distance, and ramp guards', () => {
  assert.ok(Math.abs(deg(180) - Math.PI) < 1e-12);
  assert.equal(clamp(-2, 0, 1), 0);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.deepEqual(lerp3([0, 2, 4], [10, 12, 14], 0.5), [5, 7, 9]);
  assert.equal(ramp(5, 5, 5), 1);
  assert.equal(ramp(4, 5, 5), 0);
  assert.equal(dist3([0, 0, 0], [3, 4, 0]), 5);
  assert.equal(q(1.236, 2), 1.24);
});

test('cartoon easing curves have expected overshoot, wind-up, and endpoints', () => {
  assert.equal(M.smooth(0), 0);
  assert.equal(M.smooth(1), 1);
  assert.equal(M.easeOut(0), 0);
  assert.equal(M.easeOut(1), 1);
  assert.ok(M.back(0.6) > 1.0, 'back() should overshoot > 1');
  assert.ok(Math.abs(M.back(1) - 1) < 1e-9);
  assert.ok(M.anticip(0.12) < 0, 'anticip() should wind up < 0');
  assert.ok(Math.abs(M.anticip(1) - 1) < 1e-9);
  assert.equal(M.spring(0), 0);
  assert.ok(Math.abs(M.spring(3) - 1) < 1e-5);
});

test('spline handles 0, 1, 2, and 3+ points with exact endpoints', () => {
  assert.deepEqual(spline([], 0.5), [0, 0, 0]);
  assert.deepEqual(spline([[1, 2, 3]], 0.7), [1, 2, 3]);
  assert.deepEqual(spline([[0, 0, 0], [10, 0, 0]], 0.5), [5, 0, 0]);
  const pts = [[0, 0, 0], [5, 4, 0], [10, 0, 0]];
  assert.deepEqual(spline(pts, 0), [0, 0, 0]);
  assert.deepEqual(spline(pts, 1), [10, 0, 0]);
  const mid = spline(pts, 0.5);
  assert.ok(mid[1] > 3.5, 'curved spline midpoint should peak near via-point');
});

test('camFromKeys supports curved path, degree roll, monotonic creep, and kicks', () => {
  const keys = [
    { f: 0, pos: [0, 2, 5], look: [0, 1.5, 0], fov: 40, roll: 0 },
    { f: 30, pos: [4, 3, 5], look: [0, 1.5, 0], fov: 40, roll: -4, path: [[2, 5, 6]] },
  ];
  const c0 = camFromKeys(keys, 0);
  const c15 = camFromKeys(keys, 15);
  const c30 = camFromKeys(keys, 30);
  assert.equal(c0.roll, 0);
  assert.equal(c30.roll, -4);
  assert.ok(c15.pos[1] > 3.5, 'curved via-point should lift camera Y');
  assert.ok(c30.fov < c0.fov, 'creep should monotonically narrow fov');

  const kicked = camFromKeys(keys, 10, { kicks: [{ f: 10, a: 0.05, dur: 5 }] });
  const base = camFromKeys(keys, 10);
  assert.notEqual(kicked.roll, base.roll);
  const afterKick = camFromKeys(keys, 15, { kicks: [{ f: 10, a: 0.05, dur: 5 }] });
  assert.equal(afterKick.roll, camFromKeys(keys, 15).roll);
});

test('lerpDof, idle, blinkAt, and walk', () => {
  const d = lerpDof({ focus: 4, cInf: 12 }, { focus: 10, cinf: 0 }, 0.5);
  assert.equal(d.focus, 7);
  assert.equal(d.cInf, 6);
  assert.equal(d.cinf, 6);

  const id1 = idle(10, 3);
  assert.equal(typeof id1.bob, 'number');
  assert.equal(typeof id1.tilt, 'number');
  assert.equal(typeof id1.headTilt, 'number');

  const blinks = Array.from({ length: 120 }, (_, f) => blinkAt(f, 5));
  assert.ok(blinks.includes(1) && blinks.includes(0));

  const w = walk(60, 30, 1.6, 0.8);
  assert.ok(Math.abs(w.dist - 1.6) < 1e-9);
  assert.ok(w.phase >= 0 && w.phase < 1);
});

test('expressive acting helpers: idle3D, reactPop, lungeAnim, laughAnim, talkAnim, lookDart, beatSwitch', () => {
  const i3 = idle3D(12, 2);
  assert.ok(Math.abs(i3.bob) <= 0.02 && typeof i3.shrug === 'number');

  // reactPop: anticipation dip at f0+1, jump + hatPop in mid-air, settles back to 0
  const rPre = reactPop(9, 10);
  assert.equal(rPre.jumpY, 0);
  const rAnt = reactPop(11, 10);
  assert.ok(rAnt.squash > 0 && rAnt.bob < 0, 'anticipation should dip and squash');
  const rPeak = reactPop(17, 10);
  assert.ok(rPeak.jumpY > 0.05 && rPeak.hatPop > 0.05, 'mid-pop should lift body and hat');
  const rEnd = reactPop(50, 10);
  assert.equal(rEnd.jumpY, 0);
  assert.equal(rEnd.hatPop, 0);

  // lungeAnim: windup pulls back, strike hits forward, recovers to 0
  const lWind = lungeAnim(14, 10, { windup: 8, strike: 4, hold: 10, recover: 8, dir: 1 });
  assert.ok(lWind.active && !lWind.hit && lWind.shiftX < 0);
  const lHit = lungeAnim(22, 10, { windup: 8, strike: 4, hold: 10, recover: 8, dir: 1 });
  assert.ok(lHit.active && lHit.hit && lHit.shiftX > 0.2);
  const lDone = lungeAnim(45, 10, { windup: 8, strike: 4, hold: 10, recover: 8, dir: 1 });
  assert.equal(lDone.active, false);

  // laughAnim & talkAnim (with word timestamps)
  const la = laughAnim(15, 1);
  assert.ok(la.mouthOpen >= 0.3 && la.mouthOpen <= 1);
  const words = [{ start: 1.0, end: 1.5, word: 'halo' }];
  assert.equal(talkAnim(10, true, 1, words, 30).speaking, false);
  const talking = talkAnim(36, true, 1, words, 30);
  assert.equal(talking.speaking, true);
  assert.ok(talking.mouthOpen > 0.1);

  // lookDart: eyes reach target faster than lagging headYaw
  const dEarly = lookDart(29, [[0, 0], [1, 0.5]], { hold: 28, snap: 4, headLag: 3 });
  assert.ok(dEarly.look > 0.2 && Math.abs(dEarly.headYaw) < 0.01, 'eyes should lead headYaw');
  const dLater = lookDart(40, [[0, 0], [1, 0.5]], { hold: 28, snap: 4, headLag: 3 });
  assert.ok(dLater.headYaw > 0.2, 'headYaw should follow eye dart');

  // beatSwitch: picks active beat and computes eased transition
  const beats = [
    { f: 0, expr: 'excited', armR: 'raise' },
    { f: 20, expr: 'panic', armR: 'cower' },
  ];
  const b0 = beatSwitch(5, beats);
  assert.equal(b0.cur.expr, 'excited');
  assert.equal(b0.t, 1);
  const b1 = beatSwitch(24, beats, { trans: 8, ease: 'back' });
  assert.equal(b1.prev.expr, 'excited');
  assert.equal(b1.cur.expr, 'panic');
  assert.ok(b1.t > 0 && b1.rawT === 0.5);
});

test('cinematic camera speed-ramp easings, lookPath, fovKick, bank, camTrack, and lerpCam', () => {
  for (const fn of [M.expoInOut, M.whip, M.dive]) {
    assert.equal(fn(0), 0);
    assert.equal(fn(1), 1);
  }
  assert.ok(M.whip(0.5) === 0.5 && M.whip(0.25) < 0.1 && M.whip(0.75) > 0.9, 'whip should accelerate sharply at midpoint');
  assert.ok(M.dive(0.3) > 0.8, 'dive should rush in fast and brake softly');

  const keys = [
    { f: 0,  pos: [0, 8, 12], look: [0, 2, -10], fov: 40, roll: 0 },
    { f: 20, pos: [4, 2, 4],  look: [3, 1.5, 0], fov: 40, roll: 0, ease: 'whip', lookPath: [[1, 5, -5]], fovKick: 10, bank: 6 },
  ];
  const k0 = camFromKeys(keys, 0, { creep: 0 });
  const km = camFromKeys(keys, 10, { creep: 0 });
  const k1 = camFromKeys(keys, 20, { creep: 0 });
  assert.equal(k0.fov, 40);
  assert.equal(k1.fov, 40);
  assert.ok(km.fov > 48, 'fovKick should widen FOV at midpoint');
  assert.ok(km.roll > 5, 'bank should tilt roll at midpoint and return to 0');
  assert.equal(k1.roll, 0);
  assert.ok(km.look[1] > 3.5, 'lookPath spline should lift look Y at midpoint');

  const tr = camTrack([2, 0, -3], [1, 2, 4], { lookOffset: [0, 1.4, 0], fov: 38, roll: -2 });
  assert.deepEqual(tr.pos, [3, 2, 1]);
  assert.deepEqual(tr.look, [2, 1.4, -3]);
  const bl = lerpCam(k0, tr, 0.5);
  assert.equal(bl.fov, 39);
  assert.equal(bl.roll, -1);

  const wc = walkCycle(30, 0, 1.12, 0.56, 30);
  assert.ok(Math.abs(wc.dist - 1.12) < 1e-6);
  assert.ok(Math.abs(wc.phase) < 1e-6 || Math.abs(wc.phase - 1) < 1e-6);
  assert.equal(wc.stepLen, 0.56);
  const ir = idleRicks(15, 2);
  assert.ok(Math.abs(ir.bob) <= 0.004 && Math.abs(ir.bodyTilt) <= 0.01);
});

test('gaussianBell, sampleBell, zoomAccent, camFromKeys accents, and lerpCam lensK preservation', () => {
  const bell = gaussianBell(60, 0.25, 0.22, 0.10);
  assert.equal(bell.length, 61);
  assert.equal(bell[0], 0);
  assert.ok(Math.abs(bell[60] - 1) < 1e-9);
  for (let i = 1; i < bell.length; i++) assert.ok(bell[i] > bell[i - 1], 'bell must be strictly monotonic');
  // Peak speed occurs near center=0.25 (frame ~15) rather than 0.5
  const spd15 = bell[16] - bell[15];
  const spd45 = bell[46] - bell[45];
  assert.ok(spd15 > spd45 * 2, `expected speed peak near f15 (${spd15}) >> f45 (${spd45})`);
  // Edge velocity stays non-zero when floor > 0
  assert.ok((bell[1] - bell[0]) > 0.001);
  assert.equal(sampleBell(bell, 0), 0);
  assert.equal(sampleBell(bell, 60), 1);
  assert.ok(Math.abs(sampleBell(bell, 10.5) - 0.5 * (bell[10] + bell[11])) < 1e-12);
  assert.equal(gaussianBell(0).length, 2);

  // 1-frame zoomAccent narrows FOV strictly at hitF and returns on adjacent frames
  assert.ok(Math.abs(zoomAccent(50, 20, 20, 2.2) - 50 / 1.022) < 1e-9);
  assert.equal(zoomAccent(50, 19, 20, 2.2), 50);
  assert.equal(zoomAccent(50, 21, 20, 2.2), 50);

  const keys = [
    { f: 0, pos: [0, 2, 6], look: [0, 1.5, 0], fov: 50 },
    { f: 40, pos: [0, 2, 4], look: [0, 1.5, 0], fov: 46 },
  ];
  const cPre = camFromKeys(keys, 19, { creep: 0, accents: [{ f: 20, pct: 2.2 }] });
  const cHit = camFromKeys(keys, 20, { creep: 0, accents: [{ f: 20, pct: 2.2 }] });
  const cPost = camFromKeys(keys, 21, { creep: 0, accents: [{ f: 20, pct: 2.2 }] });
  const cBase = camFromKeys(keys, 20, { creep: 0 });
  assert.ok(Math.abs(cHit.fov - cBase.fov / 1.022) < 1e-9);
  assert.ok(cPre.fov > cHit.fov + 0.8 && cPost.fov > cHit.fov + 0.8);

  // lerpCam preserves lensK when present and omits it when absent
  const noLens = lerpCam({ pos: [0, 0, 0], look: [0, 0, -1], fov: 40 }, { pos: [2, 0, 0], look: [0, 0, -1], fov: 50 }, 0.5);
  assert.equal('lensK' in noLens, false);
  const withLens = lerpCam({ pos: [0, 0, 0], look: [0, 0, -1], fov: 40, lensK: 0.1 }, { pos: [2, 0, 0], look: [0, 0, -1], fov: 50, lensK: 0.3 }, 0.5);
  assert.ok(Math.abs(withLens.lensK - 0.2) < 1e-9);
});

test('handheldDrift loop taper, lookToward fixed ray, and flyCam geometric distance progression', () => {
  const base = { pos: [1, 2, 3], look: [0, 1, 0], fov: 48, roll: 0 };
  const d0 = handheldDrift(base, 0, { amp: 0.02, loopTotal: 120, taperFrames: 24 });
  const dMid = handheldDrift(base, 60, { amp: 0.02, loopTotal: 120, taperFrames: 24 });
  const dEnd = handheldDrift(base, 120, { amp: 0.02, loopTotal: 120, taperFrames: 24 });
  assert.deepEqual(d0.pos, base.pos, 'looping handheldDrift must taper to exact 0 at frame 0');
  assert.deepEqual(dEnd.pos, base.pos, 'looping handheldDrift must taper to exact 0 at loopTotal');
  assert.ok(dist3(dMid.pos, base.pos) > 0.002 && dist3(dMid.pos, base.pos) < 0.05);

  const lt = lookToward([2, 1, 5], [102, 1, 5], 9);
  assert.ok(Math.abs(dist3([2, 1, 5], lt) - 9) < 1e-9);
  assert.ok(Math.abs(lt[0] - 11) < 1e-9);

  // flyCam shrinks distance geometrically: ratio d(t+dt)/d(t) stays constant from 100 m -> 4 m
  const target = [0, 0, 0];
  const fA = flyCam(0, 0, 40, [0, 0, 100], [0, 0, 4], target, target, { fovA: 30, fovB: 60 });
  const fM = flyCam(20, 0, 40, [0, 0, 100], [0, 0, 4], target, target, { fovA: 30, fovB: 60 });
  const fB = flyCam(40, 0, 40, [0, 0, 100], [0, 0, 4], target, target, { fovA: 30, fovB: 60 });
  assert.ok(Math.abs(fA.pos[2] - 100) < 1e-6);
  assert.ok(Math.abs(fM.pos[2] - 20) < 1e-5, `geometric midpoint between 100 and 4 must be sqrt(400)=20, got ${fM.pos[2]}`);
  assert.ok(Math.abs(fB.pos[2] - 4) < 1e-6);
  assert.equal(fM.fov, 45);
});

test('checkCameraCurves validates single-bell moves, 1-frame accents, shakes (pos + kicks), dead cams, double bells, and allowWhip', () => {
  const bell = gaussianBell(60, 0.5, 0.22, 0.08);
  const cleanCam = (f) => lerpCam(
    { pos: [3, 2, 7], look: [0, 1.2, 0], fov: 52, roll: 0 },
    { pos: [1, 1.5, 4], look: [0, 1.2, 0], fov: 48, roll: 0 },
    sampleBell(bell, f),
  );
  const resClean = checkCameraCurves(cleanCam, [{ id: 'clean', a: 0, b: 60 }]);
  assert.equal(resClean.ok, true, `clean bell should pass: ${resClean.failures.join('; ')}`);
  assert.equal(resClean.reports[0].peaks, 1);

  // Single 1-frame zoom accent (+2.2%) passes without creating a second bell peak
  const accentCam = (f) => {
    const c = cleanCam(f);
    return { ...c, fov: zoomAccent(c.fov, f, 25, 2.2) };
  };
  const resAccent = checkCameraCurves(accentCam, [{ id: 'accent', a: 0, b: 60 }]);
  assert.equal(resAccent.ok, true, `1-frame zoom accent should pass: ${resAccent.failures.join('; ')}`);
  assert.equal(resAccent.reports[0].accents, 1);
  assert.equal(resAccent.reports[0].peaks, 1);

  // Two zoom accents in the same shot must fail
  const twoAccentCam = (f) => {
    const c = cleanCam(f);
    return { ...c, fov: zoomAccent(zoomAccent(c.fov, f, 15, 2.2), f, 45, 2.2) };
  };
  assert.equal(checkCameraCurves(twoAccentCam, [{ id: 'twoAcc', a: 0, b: 60 }]).ok, false);

  // Dead frozen camera fails
  const deadCam = () => ({ pos: [0, 1.5, 5], look: [0, 1.2, 0], fov: 50, roll: 0 });
  const resDead = checkCameraCurves(deadCam, [{ id: 'dead', a: 0, b: 30 }]);
  assert.equal(resDead.ok, false);
  assert.ok(resDead.reports[0].longestDead > 13);

  // 3D position shake fails
  const posShakeCam = (f) => ({ pos: [f % 2 ? 0.2 : -0.2, 1.5, 5 - f * 0.01], look: [0, 1.2, 0], fov: 50, roll: 0 });
  assert.equal(checkCameraCurves(posShakeCam, [{ id: 'posShake', a: 0, b: 20 }]).ok, false);

  // Legacy camFromKeys kicks (look + roll flip-shake) must also be caught as shake
  const kickKeys = [
    { f: 0, pos: [0, 1.6, 5], look: [0, 1.3, 0], fov: 46 },
    { f: 30, pos: [0, 1.6, 4.2], look: [0, 1.3, 0], fov: 44 },
  ];
  const kickCam = (f) => camFromKeys(kickKeys, f, { kicks: [{ f: 12, a: 0.06, dur: 7 }] });
  const resKick = checkCameraCurves(kickCam, [{ id: 'kick', a: 0, b: 30 }]);
  assert.equal(resKick.ok, false);
  assert.ok(resKick.reports[0].shakes > 0, 'kicks look/roll shake must be flagged');

  // Stop-go double bell fails with peaks > 1
  const bHalf = gaussianBell(24, 0.5, 0.2, 0.05);
  const doubleBellCam = (f) => {
    const u = f / 60;
    const mv = u < 0.4
      ? sampleBell(bHalf, f) * 0.5
      : u < 0.6
        ? 0.5 + (u - 0.4) * 0.05
        : 0.51 + sampleBell(bHalf, f - 36) * 0.49;
    return { pos: lerp3([4, 2, 8], [1, 1.5, 4], mv), look: [0, 1.2, 0], fov: 52, roll: 0 };
  };
  const resDouble = checkCameraCurves(doubleBellCam, [{ id: 'double', a: 0, b: 60 }]);
  assert.equal(resDouble.ok, false);
  assert.ok(resDouble.reports[0].peaks >= 2);

  // Deliberate whip-pan shot passes when tagged allowWhip: true
  const whipShot = (f) => camFromKeys([
    { f: 0, pos: [0, 1.5, 5], look: [-6, 1.5, 0], fov: 44 },
    { f: 14, pos: [0, 1.5, 5], look: [6, 1.5, 0], fov: 44, ease: 'whip', fovKick: 10 },
  ], f, { creep: 0 });
  assert.equal(checkCameraCurves(whipShot, [{ id: 'whip', a: 0, b: 14 }]).ok, false);
  assert.equal(checkCameraCurves(whipShot, [{ id: 'whip', a: 0, b: 14, allowWhip: true }]).ok, true);
});
