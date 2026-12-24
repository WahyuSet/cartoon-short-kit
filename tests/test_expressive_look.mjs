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
const Lights = await import('../kit/engine/lights.js');
const Shade = await import('../kit/engine/shade.js');
const Post = await import('../kit/engine/post.js');

const makeMockCtx = () => {
  let ops = 0;
  const noop = () => { ops++; };
  const grad = { addColorStop: noop };
  return {
    get ops() { return ops; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'round', lineJoin: 'round',
    globalAlpha: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic',
    save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, bezierCurveTo: noop, quadraticCurveTo: noop,
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, strokeText: noop, translate: noop, scale: noop, rotate: noop, setTransform: noop,
    createLinearGradient: () => grad, createRadialGradient: () => grad,
  };
};

test('toon.ts strips cleanly in Node 22+, exports 31 FACE presets and draws all expressive options + impact FX', async () => {
  const tsSrc = fs.readFileSync(path.join(rootDir, 'kit', 'vendor', 'toon.ts'), 'utf8');
  const jsSrc = stripTypeScriptTypes(tsSrc, { mode: 'transform' });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(jsSrc, 'utf8').toString('base64')}`);

  const exprs = Object.keys(mod.FACE);
  assert.equal(exprs.length, 31, `expected 31 FACE presets, got ${exprs.length}`);
  for (const name of ['smug', 'suspicious', 'panic', 'awkward', 'furious', 'determined', 'cringe', 'excited', 'sad', 'scheming']) {
    assert.ok(mod.FACE[name], `missing expressive preset: ${name}`);
  }

  const ctx = makeMockCtx();
  const pen = new mod.Pen(ctx);
  for (const expr of exprs) {
    mod.drawFace(pen, 512, 272, 355, {
      expr, faceStyle: 'expressive', look: 0.6, lookY: -0.3, pupilScale: 0.85,
      mouthOpen: 0.5, browL: -3, browR: [2, -2], sweat: 2, blush: 0.4,
    });
    mod.drawFace(pen, 512, 272, 355, { expr, faceStyle: 'classic', blink: 0.5 });
  }
  mod.fxImpactRing(pen, 0.35);
  mod.fxSparks(pen, 0.35);
  const hairStyles = ['hair', 'hair_bowl', 'hair_bun', 'hair_long', 'hair_ponytail', 'hair_spiky', 'hair_curly', 'hair_sidepart', 'hair_balding', 'hair_balding_white', 'hair_mullet'];
  for (const hat of hairStyles) {
    const o = { jacket: '#3f6fb5', pants: '#3b3f52', boots: '#241726', hat, ...(hat === 'hair_balding_white' ? {} : { hair: '#4a3222' }) };
    mod.bodyFront(pen, o, { expr: 'happy' });
    mod.bodySide(pen, o, { expr: 'neutral', mode: 'stand' });
  }
  assert.ok(ctx.ops > 500, 'expected substantial Canvas2D drawing operations');
});

test('lights.js bright defaults vs classic fallback preserve balanced cartoon contrast and night rim shutoff', () => {
  assert.ok(Lights.LIGHTS.day.shade[0] >= 0.40 && Lights.LIGHTS.day.shade[0] <= 0.56, 'bright day shade should stay crisp (0.40..0.56), neither muddy nor washed out');
  assert.ok(Lights.LIGHTS.day.lit[0] <= 1.15, 'bright day lit should avoid clipping bright albedos into HDR bloom');
  assert.ok(Lights.LIGHTS.day.aoStrength <= 0.35, 'bright day SSAO should stay clean <= 0.35');
  assert.ok(Lights.LIGHTS.day.az >= 120, 'bright day sun should illuminate faces front-3/4');
  assert.equal(Lights.LIGHTS.night.charTint[2], 1.0, 'bright night must keep golden rim OFF');
  assert.equal(Lights.LIGHTS_CLASSIC.night.charTint[2], 1.0, 'classic night must keep golden rim OFF');

  assert.equal(Lights.getLightPreset('day', 'bright'), Lights.LIGHTS.day);
  assert.equal(Lights.getLightPreset('day', 'classic'), Lights.LIGHTS_CLASSIC.day);
  assert.equal(Lights.getLookPreset('night', 'bright'), Lights.LOOK.night);
  assert.equal(Lights.getLookPreset('night', 'classic'), Lights.LOOK_CLASSIC.night);
});

test('shade.js twoTone supports shadeFloor cache key and post.js bright grade softens vignette', () => {
  const mA = Shade.twoTone(new THREE.MeshLambertMaterial(), 1.25, 0);
  const mB = Shade.twoTone(new THREE.MeshLambertMaterial(), 1.25, 0.78);
  assert.notEqual(mA.customProgramCacheKey(), mB.customProgramCacheKey());
  assert.ok(Post.GRADES_BRIGHT.day.vig[0] < Post.GRADES.day.vig[0], 'bright day vignette should be lighter than classic');
});

test('lights.js lerpLight/lerpLook and post.js lerpGradePreset smoothly interpolate within-shot moods and satMul', () => {
  const mid = Lights.lerpLight('day', 'golden', 0.5, 'bright');
  assert.equal(mid.el, (Lights.LIGHTS.day.el + Lights.LIGHTS.golden.el) / 2);
  assert.equal(mid.az, (Lights.LIGHTS.day.az + Lights.LIGHTS.golden.az) / 2);
  assert.deepEqual(mid.gradeMix, { from: 'day', to: 'golden', t: 0.5 });
  assert.ok(mid.look && mid.look.sky.c.length === 5, 'lerpLight preset names should include interpolated look');
  assert.notEqual(mid.sunDisc, '#000000', 'midpoint sunDisc should blend smoothly above black');

  // Shortest-arc azimuth wraparound (350 -> 10 deg passes through 0/360)
  const wrapped = Lights.lerpLight({ ...Lights.LIGHTS.day, az: 350, satMul: 0.1 }, { ...Lights.LIGHTS.golden, az: 10 }, 0.5);
  assert.ok(Math.abs(((wrapped.az % 360) + 360) % 360) < 1e-6, `expected az wrap near 0, got ${wrapped.az}`);
  assert.ok(Math.abs(wrapped.satMul - 0.55) < 1e-6, `expected satMul 0.55, got ${wrapped.satMul}`);

  // Mode B fog: false transitioning into colored fog does not throw
  const fogMix = Lights.lerpLight({ ...Lights.LIGHTS.night, fog: false }, Lights.LIGHTS.golden, 0.75);
  assert.equal(fogMix.fog, Lights.LIGHTS.golden.fog);

  // Grade preset interpolation
  const gMid = Post.lerpGradePreset('day', 'golden', 0.5, 'bright');
  assert.equal(gMid.ky.length, 7);
  assert.ok(Math.abs(gMid.vig[0] - (Post.GRADES_BRIGHT.day.vig[0] + Post.GRADES_BRIGHT.golden.vig[0]) / 2) < 1e-6);

  // Core + post shader contain satMul wiring
  const postSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'post.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(rootDir, 'kit', 'engine', 'core.js'), 'utf8');
  assert.ok(postSrc.includes('uniform float uSatMul;'), 'post.js FINAL_FRAG must declare uSatMul');
  assert.ok(coreSrc.includes('satMul: L.satMul ?? S.satMul ?? 1.0'), 'core.js must forward satMul to post.render');
});

test('lights.js & post.js ricks preset enforces zero SSAO, backlit golden sunset, and night rim shutoff', () => {
  const rd = Lights.getLightPreset('day', 'ricks');
  const rg = Lights.getLightPreset('golden', 'ricks');
  const rn = Lights.getLightPreset('night', 'ricks');
  assert.equal(rd, Lights.LIGHTS_RICKS.day);
  assert.equal(rd.aoStrength, 0);
  assert.equal(rg.aoStrength, 0);
  assert.equal(rn.aoStrength, 0);
  assert.ok(rd.az >= 50 && rd.az <= 75, 'ricks day sun should be oblique side-back (50..75 deg)');
  assert.ok(rg.az <= 15 && rg.el <= 12, 'ricks golden sun should be low backlit');
  assert.equal(rg.actorShadow, true, 'ricks golden should cast long figure shadows');
  assert.equal(rn.charTint[2], 1.0, 'ricks night must keep golden rim OFF');
  assert.equal(Lights.getLookPreset('day', 'ricks'), Lights.LOOK_RICKS.day);

  const mid = Lights.lerpLight('day', 'golden', 0.5, 'ricks');
  assert.ok(mid.look && mid.gradeMix && mid.gradeMix.from === 'day' && mid.gradeMix.to === 'golden');
  const gMid = Post.lerpGradePreset('day', 'golden', 0.5, 'ricks');
  assert.equal(gMid.ky.length, 7);
  assert.ok(Post.GRADES_RICKS.day.vig[0] <= 0.10);
});
