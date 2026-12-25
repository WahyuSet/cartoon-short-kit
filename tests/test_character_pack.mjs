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
const { Actor3D, HAIR_STYLES, buildHat3D, buildProp3D, getActorMetrics } = await import('../kit/engine/actor3d.js');
const { NOINK } = await import('../kit/engine/ink.js');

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
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop, setLineDash: noop,
    fillText: noop, strokeText: noop, translate: noop, scale: noop, rotate: noop, setTransform: noop,
    createLinearGradient: () => grad, createRadialGradient: () => grad,
  };
};

const loadToon = async () => {
  const tsSrc = fs.readFileSync(path.join(rootDir, 'kit', 'vendor', 'toon.ts'), 'utf8');
  const jsSrc = stripTypeScriptTypes(tsSrc, { mode: 'transform' });
  return import(`data:text/javascript;base64,${Buffer.from(jsSrc, 'utf8').toString('base64')}`);
};

const withMockDocument = (fn) => {
  const prevDoc = globalThis.document;
  let totalOps = 0;
  globalThis.document = {
    createElement: (tag) => {
      assert.equal(tag, 'canvas');
      const ctx = makeMockCtx();
      return { width: 0, height: 0, getContext: () => ({ ...ctx, get ops() { return ctx.ops; }, __ctx: ctx }) };
    },
  };
  // Track ops cleanly by returning the actual mockCtx directly
  const ctxList = [];
  globalThis.document = {
    createElement: () => {
      const ctx = makeMockCtx();
      ctxList.push(ctx);
      return { width: 0, height: 0, getContext: () => ctx };
    },
  };
  try {
    const res = fn();
    totalOps = ctxList.reduce((acc, c) => acc + c.ops, 0);
    return { res, totalOps };
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
};

const countMeshes = (obj) => {
  let n = 0;
  obj.traverse((o) => { if (o.isMesh) n++; });
  return n;
};

test('Phase 1 (toon.ts): preserves 31 FACE presets and renders all new eyes, scars, goldTooth, bubblegum, cigarette, walrus & FACE_COMBOS', async () => {
  const T = await loadToon();
  assert.equal(Object.keys(T.FACE).length, 31, 'FACE preset count invariant must stay 31');
  assert.ok(T.FACE_COMBOS, 'FACE_COMBOS should be exported');
  for (const name of ['terrorBlank', 'glareRed', 'puppyBeg', 'smugGoldTooth', 'focusedTongue', 'bubblegumBored', 'officerDuck']) {
    assert.ok(T.FACE_COMBOS[name], `missing FACE_COMBOS.${name}`);
  }

  const ctx = makeMockCtx();
  const pen = new T.Pen(ctx);

  // 3 new eye modes + painterly lente brush strokes + eyeGlow
  for (const eyeOverride of ['blank', 'crimsonRing', 'cuteBig']) {
    T.drawFace(pen, 512, 268, 326, { expr: 'neutral', eyeOverride, eyeGlow: 0.8, eyeGlowSide: -1, look: 0.4, lookY: -0.2, brushStroke: true });
  }
  T.drawFace(pen, 512, 268, 326, { expr: 'grin', faceStyle: 'painterly', blink: 0.5 });

  // All 3 scars (including open eyeSlash + glow), hideEye, stubble, goatee, foreheadStrands
  for (const scar of ['cheekScar', 'eyeSlash', 'stitchBridge', { type: 'eyeSlash', side: 1, open: 0.9, glow: 0.8 }]) {
    T.drawFace(pen, 512, 268, 326, {
      expr: 'stern', scar, hideEye: -1, stubble: 0.7, goatee: '#3a2418', foreheadStrands: '#2d201c',
    });
  }
  T.drawFace(pen, 512, 268, 326, { expr: 'neutral', stubble: '#4a3222' });

  // Gold tooth across all toothed mouths & visemes A/E + bubblegum + mouthTilt/offset + cigarette/ember/noseSmoke
  for (const expr of ['grin', 'bigGrin', 'grit', 'teeth', 'laugh', 'shout']) {
    T.drawFace(pen, 512, 268, 326, { expr, goldTooth: { side: 1, sparkle: 0.9 }, mouthTilt: 0.12, mouthOffsetX: 1.5, mouthOffsetY: 3.0 });
  }
  for (const viseme of ['A', 'E']) {
    T.drawFace(pen, 512, 268, 326, { expr: 'neutral', viseme, goldTooth: true });
  }
  T.drawFace(pen, 512, 268, 326, {
    expr: 'neutral', bubblegum: { r: 0.85, color: '#f48fb1' },
    glasses: { color: '#3a2c24', style: 'round', chain: '#e8c45a', offsetY: 4.5 },
    cigar: { style: 'cigarette', lit: true, ember: 0.9, noseSmoke: 0.8, phase: 1.2 },
  });
  T.drawFace(pen, 512, 268, 326, {
    expr: 'stern', moustache: '#f2ece0', moustacheStyle: 'walrus', mouthOffsetY: 5.5,
  });
  T.drawFace(pen, 512, 268, 326, {
    expr: 'smug', moustache: '#4a2e1e', moustacheStyle: 'handlebar',
  });
  for (const combo of Object.values(T.FACE_COMBOS)) {
    T.drawFace(pen, 512, 268, 326, combo);
  }
  assert.ok(ctx.ops > 400, `expected substantial Canvas2D ops, got ${ctx.ops}`);
});

test('Phase 2 (actor3d.js): preserves 11 HAIR_STYLES, builds 6 new 3D hats + head accessories with NOINK outline shells & faceKey sync', async () => {
  const T = await loadToon();
  assert.equal(HAIR_STYLES.length, 11, 'HAIR_STYLES length invariant must stay 11');

  const newHats = [
    { hat: 'tricorne', hatCol: '#24202b', hatBand: '#f2b92e' },
    { hat: 'straw', hatCol: '#e8c468', hatBand: '#c83a32' },
    { hat: 'headscarf', hatCol: '#e13525', hatBand: '#fbede6' },
    { hat: 'visor', hatCol: '#2d936c', hatBand: '#f4f1ea', ticket: true },
    { hat: 'turban', hatCol: '#f2ead8', hatBand: '#f2b92e' },
    { hat: 'curlers', curlerColors: ['#f06c9b', '#6ec6e6', '#f5cb5c'] },
  ];

  const { totalOps } = withMockDocument(() => {
    for (const cfg of newHats) {
      const h = buildHat3D(cfg, 'D', 0.265, true, true);
      assert.ok(h && countMeshes(h) >= 2, `hat '${cfg.hat}' must produce >= 2 meshes`);

      // Tricorne & straw must sit cleanly above head equator (not drop onto eyes)
      if (cfg.hat === 'tricorne' || cfg.hat === 'straw') {
        const box = new THREE.Box3().setFromObject(h);
        assert.ok(box.min.y > 0.05, `${cfg.hat} min.y (${box.min.y}) should sit cleanly above head equator`);
      }

      const actor = new Actor3D({ jacket: '#355c7d', ...cfg }, { T, renderMode: 'D', lightStyle: 'painterly' });
      assert.ok(actor.hatGroup && countMeshes(actor.hatGroup) >= 4, `${cfg.hat} in Mode D/painterly must attach BackSide outline shells`);
      actor.hatGroup.traverse((o) => {
        if (o.isMesh) assert.equal(o.layers.isEnabled(NOINK), true, `${cfg.hat} meshes must be on NOINK`);
      });
      actor.dispose();
    }

    // Head accessories: bangCover, baldStrands, braid, earring + hairSway animation + faceCombo/faceKey caching
    const accActor = new Actor3D({
      jacket: '#2c3e50', hair: '#2a1f1b',
      bangCover: { side: 1, color: '#2a1f1b' },
      baldStrands: 3,
      braid: { color: '#2a1f1b', ribbon: '#d94545' },
      earring: { side: -1, color: '#f2b92e' },
    }, { T, renderMode: 'D', lightStyle: 'painterly' });

    assert.ok(accActor.baldStrandsGroup && countMeshes(accActor.baldStrandsGroup) === 3);
    assert.ok(accActor.braidPivot && countMeshes(accActor.braidPivot) >= 16, 'braid + bow + outline shells');
    assert.ok(accActor.earringPivot && countMeshes(accActor.earringPivot) >= 2, 'earring hoop + outline shell');
    assert.equal(accActor.braidPivot.children[0].layers.isEnabled(NOINK), true);

    accActor.applyState({ hairSway: 0.6, faceCombo: 'glareRed' });
    assert.ok(accActor.faceKey.startsWith('furious|'), `faceCombo via applyState must not be clobbered by undefined fields, got ${accActor.faceKey}`);
    assert.ok(accActor.faceKey.includes('|crimsonRing|'), `faceCombo glareRed must retain crimsonRing eyeOverride, got ${accActor.faceKey}`);
    assert.ok(Math.abs(accActor.baldStrandsGroup.rotation.z - 0.6 * 0.35) < 1e-6);
    assert.ok(Math.abs(accActor.braidPivot.rotation.z - 0.6 * 0.42) < 1e-6);
    assert.ok(Math.abs(accActor.earringPivot.rotation.z - 0.6 * 0.25) < 1e-6);

    const k1 = accActor.faceKey;
    accActor.applyState({ expr: 'grin', goldTooth: { side: 1, sparkle: 0.8 }, scar: 'cheekScar' });
    const k2 = accActor.faceKey;
    assert.notEqual(k1, k2, 'faceKey must invalidate on new character-pack face options');
    accActor.applyState({ expr: 'neutral', bubblegum: 0.7, mouthTilt: 0.15, stubble: 0.6, goatee: '#3a2418' });
    assert.notEqual(accActor.faceKey, k2, 'faceKey must invalidate on bubblegum/mouthTilt/stubble/goatee');
    accActor.dispose();
  });
  assert.ok(totalOps > 300, 'expected canvas painting calls across headshot/headscarf/ticket textures');
});

test('Phase 3 (actor3d.js): builds 8 torso patterns + layers[], 4 dynamic 3D gear pieces, 7 new props & widthScale/heightScale', async () => {
  const T = await loadToon();

  const { totalOps } = withMockDocument(() => {
    // All 8 new torso patterns + declarative layers[]
    const outfits = [
      { jacket: '#233044', stripes: ['#e54826', '#f9f0e7'], openChest: '#ffe2c2', sash: '#c0353a', sashTail: true },
      { jacket: '#3b4a62', doubleButtons: '#f2b92e', bowtie: '#d93838', nameTag: 'CAPT' },
      { jacket: '#f6d8e0', floral: { flower: '#f26a8d', flower2: '#ffd166', center: '#fff' } },
      { jacket: '#ffe2c2', ribs: true },
      {
        jacket: '#34495e',
        layers: [
          { type: 'stripes', a: '#2e5c8a', b: '#f4f1ea', count: 5 },
          { type: 'open', color: '#ffe2c2', bottom: 0.15, top: 0.96 },
          { type: 'band', bottom: 0.30, top: 0.40, color: '#c0353a' },
          { type: 'panel', bottom: 0.08, top: 0.66, width: 0.12, color: '#f4efe2' },
          { type: 'buttons', count: 3, offsetX: 0.07, color: '#e8c45a' },
          { type: 'bowtie', color: '#2b2530' },
          { type: 'nameTag', text: 'BOB', side: -1 },
          { type: 'sashTail', color: '#c0353a', side: 1 },
          { type: 'ribs' },
        ],
      },
    ];
    for (const o of outfits) {
      const a = new Actor3D(o, { T, renderMode: 'D' });
      assert.ok(a.torsoTex);
      a.dispose();
    }

    // All 4 dynamic 3D body accessories + coatTail outward normal check + hookHand hides hand sphere
    const pirate = new Actor3D({
      jacket: '#252b3b', stripes: ['#c83a32', '#f8f0e4'], hat: 'tricorne',
      coatTail: { color: '#252b3b', lining: '#8c2230', length: 0.54 },
      furCollar: { color: '#efe5d0', thickness: 0.085 },
      hookHand: { side: 'L', color: '#f2b92e' },
      hipSwords: 2,
    }, { T, renderMode: 'D', lightStyle: 'painterly' });

    assert.ok(pirate.coatTailPivot && countMeshes(pirate.coatTailPivot) >= 3, 'coatTail outer + lining + outline shell');
    // Verify coatTail geometry face normals point OUTWARD (positive dot with radial XZ)
    const coatGeo = pirate.coatTailPivot.children[0].geometry;
    const cPos = coatGeo.attributes.position, cNor = coatGeo.attributes.normal;
    let outwardSum = 0;
    for (let i = 0; i < cPos.count; i++) {
      outwardSum += cPos.getX(i) * cNor.getX(i) + cPos.getZ(i) * cNor.getZ(i);
    }
    assert.ok(outwardSum > 0, `coatTail normals must point outward, got radial dot sum ${outwardSum}`);

    assert.ok(pirate.furCollarGroup && countMeshes(pirate.furCollarGroup) >= 50, '2-tier fur puffs & tufts + outline shells');
    assert.ok(pirate.furCollarGroup.children[0].scale.x > 0.5, 'furCollar meshes must use natural scale (~1.0) so outline shells stay visible');
    assert.ok(pirate.hookGroup && countMeshes(pirate.hookGroup) >= 6, 'hook cup + curve + tip + outline shells');
    assert.equal(pirate.armL.handMesh.visible, false, 'hookHand L must hide regular left hand sphere');
    assert.equal(pirate.armR.handMesh.visible, true, 'right hand sphere stays visible');
    assert.ok(pirate.hipSwordsGroup && countMeshes(pirate.hipSwordsGroup) >= 12, '2 hip swords + outline shells');

    pirate.applyState({ coatSwing: 0.5, hookSpin: 1.2 });
    assert.ok(pirate.coatTailPivot.rotation.x > 0.15);
    assert.ok(Math.abs(pirate.coatTailPivot.rotation.z - 0.11) < 1e-6);
    assert.ok(Math.abs(pirate.hookGroup.rotation.y - 1.2) < 1e-6);

    // All 7 new 3D held props (including custom headline newspaper object)
    const newProps = ['spyglass', 'pan', 'spoon', 'mug', 'wrench', 'musket', 'newspaper', { kind: 'newspaper', headline: 'STOP PRESS!' }];
    for (const pr of newProps) {
      const obj = buildProp3D(pr, 'D', true, true);
      assert.ok(obj && countMeshes(obj) >= 2, `prop '${JSON.stringify(pr)}' must build >= 2 meshes`);
      pirate.applyState({ propR: pr, armR: 'point' });
      assert.ok(pirate.armR.propObj, `prop '${JSON.stringify(pr)}' must mount on hand socket`);
    }
    pirate.dispose();

    // Silhouette variation: widthScale & heightScale keep BUILDS untouched, sync metrics, keep soles at y ≈ 0
    const baseMetrics = getActorMetrics({ build: 'adult' }, 1);
    const wideTall = { jacket: '#3f6fb5', widthScale: 1.18, heightScale: 1.12 };
    const wideMetrics = getActorMetrics(wideTall, 1);
    assert.ok(wideMetrics.torsoRx > baseMetrics.torsoRx * 1.15, 'widthScale must expand torsoRx in metrics');
    assert.ok(wideMetrics.headTopY > baseMetrics.headTopY * 1.10, 'heightScale must scale headTopY in metrics');

    const wtActor = new Actor3D(wideTall, { T, renderMode: 'D' });
    assert.equal(wtActor.build.headR, 0.265, 'BUILDS.adult must never be mutated');
    assert.equal(wtActor.build.torsoR, 0.205, 'BUILDS.adult must never be mutated');
    assert.ok(Math.abs(wtActor.root.scale.y - 1.12) < 1e-6, 'heightScale applied cleanly to root.scale');
    const box = new THREE.Box3().setFromObject(wtActor.root);
    assert.ok(Math.abs(box.min.y) < 0.03, `soles must stay anchored at y ≈ 0 with heightScale, got min.y=${box.min.y}`);
    wtActor.dispose();
  });
  assert.ok(totalOps > 500, 'expected substantial torso & newspaper canvas ops');
});
