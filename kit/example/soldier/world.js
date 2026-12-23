// Roman bridge world for "The Soldier Who Never Left" (Mode A Visual Original reference).
// Consumed by core.js via createWorld(ctx).
export function createWorld(ctx) {
  const { THREE, scene, camera, P, B, Shade, NOINK, add, tbox, twoTone } = ctx;
  const DECK = 6, HALF = 26, BW = 2.3;
  const rx = (a) => (a * Math.PI) / 180;
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const lam = (opts) => twoTone(new THREE.MeshLambertMaterial(opts));
  const texM = (t, rx_ = 1, ry_ = 1, color = '#ffffff') => lam({ map: P.tex(t, rx_, ry_), color });

  const plankTex = P.rep(P.planksHD(), 1, 6);
  plankTex.rotation = Math.PI / 2;
  const stoneTex = P.stoneHD('stoneHD');
  const M = {
    plank: lam({ map: plankTex }),
    beam: texM(P.beamHD(), 1, 2),
    beamDark: texM(P.beamHD(), 1, 2, '#6a5b4e'),
    rot: texM(P.rottenWoodHD(4), 1, 1),
    rotB: texM(P.rottenWoodHD(14), 1, 1),
    stone: lam({ map: stoneTex }),
    stoneMoss: lam({ map: P.mossy(stoneTex, 5, 1.2) }),
    grass: texM(P.grassHD(), 40, 40),
    dirt: texM(P.dirtHD(7), 6, 30),
    plaster: texM(P.plasterHD(8, 40), 1, 1),
    plaster2: texM(P.plasterHD(18, 28), 1, 1),
    roof: texM(P.roofHD('#9e4229'), 2, 2),
    marble: texM(P.marbleHD(10), 1, 1),
    marbleTop: lam({ color: '#ece2cf' }),
    trunk: lam({ color: '#6a4a32' }),
    cypress: lam({ color: '#3f6b36' }),
    pine: lam({ color: '#5c8a3c' }),
    bush: lam({ color: '#6c9a42' }),
    hill: lam({ color: '#7aa64c' }),
    hillFar: lam({ color: '#86ad60' }),
    mount: lam({ color: '#8fa7b8' }),
    snow: lam({ color: '#f4f6fa' }),
    iron: twoTone(new THREE.MeshPhongMaterial({ color: '#5c5a57', specular: '#8a8a8a', shininess: 40 }), 0.2),
    bronze: twoTone(new THREE.MeshPhongMaterial({ color: '#b08a4a', specular: '#e0c67a', shininess: 45 }), 0.25),
    wood: lam({ color: '#7a5434' }),
    door: lam({ color: '#5a3a24' }),
    window: lam({ color: '#3d4566' }),
    red: lam({ color: '#b8282b' }),
  };
  M.banner = twoTone(new THREE.MeshLambertMaterial({ map: P.tex(P.banner()), alphaTest: 0.5, side: THREE.DoubleSide }));

  const helmetIn = P.tex(P.helmetInside());
  helmetIn.wrapS = helmetIn.wrapT = THREE.ClampToEdgeWrapping;
  // Unlit interior so the carved message stays crisp and readable regardless of side-sun angle.
  M.helmIn = new THREE.MeshBasicMaterial({ map: helmetIn, side: THREE.BackSide });
  M.helmOut = twoTone(new THREE.MeshPhongMaterial({ color: '#8f8a7e', specular: '#b5b0a6', shininess: 35 }), 0.2);

  const world = new THREE.Group();
  scene.add(world);

  // River (smooth water shader, untoned colours updated per mood)
  const waterU = {
    t: { value: 0 },
    deep: { value: Shade.untone('#167fb2') },
    shal: { value: Shade.untone('#22a7b6') },
    glint: { value: Shade.untone('#ffffff') },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...waterU },
    fog: true,
    vertexShader: `#include <fog_pars_vertex>
      varying vec3 vW;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      uniform float t; uniform vec3 deep, shal, glint; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz * vec2(0.35, 0.12) + vec2(0.0, -t * 0.25);
        float n = noise(p) * 0.6 + noise(p * 2.3 + 7.0) * 0.4;
        float edge = smoothstep(10.0, 17.0, abs(vW.x));
        vec3 c = mix(deep, shal, 0.35 + 0.4 * n + 0.4 * edge);
        float streak = smoothstep(0.72, 0.78, noise(vW.xz * vec2(0.8, 0.09) + vec2(0.0, -t * 0.6))) * (1.0 - edge * 0.5);
        c = mix(c, glint, streak * 0.75);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 2300), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = false;
  water.layers.set(NOINK);
  scene.add(water);

  // River banks
  const bankGeo = (s) => {
    const shape = new THREE.Shape();
    shape.moveTo(14.5 * s, -1.2);
    shape.lineTo(20.5 * s, DECK - 0.02);
    shape.lineTo(1150 * s, DECK - 0.02);
    shape.lineTo(1150 * s, -1.2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2300, bevelEnabled: false });
    g.translate(0, 0, -1150);
    return g;
  };
  const bankMat = lam({ map: P.rep(P.grassHD(), 0.25, 0.25) });
  for (const s of [-1, 1]) add(bankGeo(s), [M.dirt, bankMat], 0, 0, 0, world, { cast: false });

  // Roads
  const road = add(new THREE.PlaneGeometry(40, 4.2), M.dirt, -46, DECK + 0.01, 0, world, { cast: false });
  road.rotation.x = -Math.PI / 2;
  const road2 = add(new THREE.PlaneGeometry(40, 4.2), M.dirt, 46, DECK + 0.01, 0, world, { cast: false });
  road2.rotation.x = -Math.PI / 2;

  // Stone abutments & timber bridge deck
  for (const s of [-1, 1]) add(tbox(7, DECK + 1.5, 6.4, 2.4), M.stone, s * 21.2, (DECK - 1.5) / 2 - 0.25, 0, world);
  add(tbox(HALF * 2 - 2, 0.28, BW * 2, 1), M.plank, 0, DECK - 0.14, 0, world);

  // Stringers, cap beams & rotting piles
  for (const z of [-1.6, 0, 1.6]) add(tbox(HALF * 2 - 4, 0.45, 0.35, 2), M.beam, 0, DECK - 0.5, z, world);
  const PILES_X = [-12, -6, 0, 6, 12], piles = [];
  for (const x of PILES_X) {
    add(tbox(0.5, 0.45, BW * 2 + 0.6, 2), M.beam, x, DECK - 0.95, 0, world);
    for (const z of [-1.8, 0, 1.8]) {
      const g = new THREE.CylinderGeometry(0.3, 0.34, DECK + 1.2, 12, 1);
      piles.push(add(g, z === 0 ? M.rotB : M.rot, x, (DECK - 1.2) / 2 - 0.6, z, world));
    }
    for (const s of [-1, 1]) {
      const b = add(tbox(0.18, 6.0, 0.22, 2), M.beamDark, x + 0.32, 2.8, 0, world);
      b.rotation.x = s * Math.atan2(3.6, 5.6);
    }
  }

  // Longitudinal diagonal braces (brace[2] snaps in shot 8)
  const braces = [];
  for (let i = 0; i < PILES_X.length - 1; i++) for (const z of [-1.8, 1.8]) {
    const x0 = PILES_X[i], x1 = PILES_X[i + 1], L = Math.hypot(6, 3.4);
    const b = add(tbox(L, 0.22, 0.18, 2), M.beamDark, (x0 + x1) / 2, 3.2, z + Math.sign(z) * 0.36, world);
    b.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(3.4, 6);
    braces.push(b);
  }

  // Bracket fungus & hanging moss on piles
  const fung = lam({ color: '#e9dcb8' }), mossM = lam({ color: '#557a2e' });
  {
    const r = P.rng(31);
    for (const pm of piles) for (let k = 0; k < 4; k++) {
      const y = 1 + r() * 3.5, a = r() * 6.28;
      const f = add(new THREE.SphereGeometry(0.22 + r() * 0.12, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), fung, pm.position.x + Math.cos(a) * 0.3, y, pm.position.z + Math.sin(a) * 0.3, world);
      f.scale.set(1, 0.35, 1); f.rotation.y = a;
      if (k < 2) {
        const mo = add(new THREE.ConeGeometry(0.12, 0.6 + r() * 0.5, 5), mossM, pm.position.x + Math.cos(a + 2) * 0.32, DECK - 1.4 - r() * 0.4, pm.position.z + Math.sin(a + 2) * 0.32, world);
        mo.rotation.x = Math.PI;
      }
    }
  }

  // Railings
  for (let x = -HALF + 2; x <= HALF - 2; x += 2.5) for (const z of [-BW + 0.12, BW - 0.12]) add(tbox(0.16, 1.15, 0.16, 1), M.beam, x, DECK + 0.57, z, world);
  for (const z of [-BW + 0.12, BW - 0.12]) {
    add(tbox(HALF * 2 - 4, 0.16, 0.2, 2), M.beam, 0, DECK + 1.12, z, world);
    add(tbox(HALF * 2 - 4, 0.1, 0.12, 2), M.beam, 0, DECK + 0.6, z, world);
  }

  // Stone gate at near end (x = -20.2)
  const gate = new THREE.Group();
  world.add(gate);
  const gateStone = [];
  for (const z of [-2.95, 2.95]) {
    gateStone.push(add(tbox(1.1, 5.2, 1.1, 1.6), M.stone, -20.2, DECK + 2.6, z, gate));
    gateStone.push(add(tbox(1.4, 0.4, 1.4, 1.6), M.stone, -20.2, DECK + 5.3, z, gate));
  }
  gateStone.push(add(tbox(1.2, 0.9, 7.2, 1.6), M.stone, -20.2, DECK + 5.9, 0, gate));
  const eagle = add(new THREE.ConeGeometry(0.35, 0.9, 4), M.bronze, -20.2, DECK + 6.8, 0, gate);

  // SPQR banner pole & waving cloth
  const bannerG = new THREE.Group();
  bannerG.position.set(-22.6, DECK, -3.3);
  world.add(bannerG);
  add(new THREE.CylinderGeometry(0.07, 0.07, 6.2, 8), M.wood, 0, 3.1, 0, bannerG);
  add(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8), M.wood, 0, 5.9, 0, bannerG).rotation.x = Math.PI / 2;
  const bannerCloth = add(new THREE.PlaneGeometry(1.4, 2.8, 8, 8), M.banner, 0.06, 4.4, 0, bannerG);
  bannerCloth.rotation.y = Math.PI / 2;
  bannerCloth.userData.cloth = bannerCloth.geometry.attributes.position.array.slice();

  // Guard hut
  const hut = new THREE.Group();
  hut.position.set(-25.5, DECK, -6.2);
  world.add(hut);
  add(tbox(4, 3.2, 3.4, 2), M.stone, 0, 1.6, 0, hut);
  const hr = add(new THREE.ConeGeometry(3.2, 1.6, 4), M.roof, 0, 4.0, 0, hut);
  hr.rotation.y = Math.PI / 4; hr.scale.set(1, 1, 0.85);
  add(box(1, 1.9, 0.1), M.door, 0.6, 0.95, 1.72, hut);

  // Classical temple on the far hill
  const TEMPLE = new THREE.Vector3(62, 0, -16);
  const hill = add(new THREE.SphereGeometry(30, 32, 16), M.hill, TEMPLE.x + 4, -10, TEMPLE.z - 4, world, { cast: false });
  hill.scale.set(1, 0.85, 0.8);
  const temple = new THREE.Group();
  temple.position.set(TEMPLE.x, 15.2, TEMPLE.z);
  temple.rotation.y = rx(-80);
  world.add(temple);
  add(tbox(14, 1.6, 22, 2), M.marbleTop, 0, 0.8, 0, temple);
  for (let i = 0; i < 4; i++) add(tbox(14, 0.3, 1.4, 2), M.marbleTop, 0, 0.15 + i * 0.3, 12.0 - i * 0.35, temple);
  const cella = add(tbox(9, 7, 13, 2), M.plaster, 0, 5.1, -3.5, temple);
  const columns = [];
  const colGeo = new THREE.CylinderGeometry(0.55, 0.62, 7, 14);
  colGeo.translate(0, 3.5, 0);
  const colPos = [];
  for (let i = 0; i < 6; i++) colPos.push([-5.6 + i * 2.24, 9.5]);
  for (let i = 0; i < 5; i++) { colPos.push([-5.6, 7 - i * 3.6]); colPos.push([5.6, 7 - i * 3.6]); }
  for (const [x, z] of colPos) {
    const c = add(colGeo, M.marble, x, 1.6, z, temple);
    c.userData.base = c.position.clone();
    columns.push(c);
  }
  const entab = add(tbox(13, 1.1, 21, 2), M.marbleTop, 0, 9.15, -0.5, temple);
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-6.8, 0); pedShape.lineTo(6.8, 0); pedShape.lineTo(0, 2.6); pedShape.closePath();
  const roofG = new THREE.Group();
  roofG.position.set(0, 9.7, -0.5);
  temple.add(roofG);
  add(new THREE.ExtrudeGeometry(pedShape, { depth: 21.6, bevelEnabled: false }), M.marbleTop, 0, 0, -10.8, roofG);
  for (const s of [-1, 1]) {
    const rf = add(tbox(7.4, 0.35, 22.2, 2), M.roof, s * 3.35, 1.3, 0, roofG);
    rf.rotation.z = -s * Math.atan2(2.6, 6.8);
  }
  entab.userData.base = entab.position.clone();
  roofG.userData.base = roofG.position.clone();

  // Village houses
  const house = (x, z, w, d, h, rot, mat = M.plaster) => {
    const g = new THREE.Group();
    g.position.set(x, DECK, z); g.rotation.y = rot; world.add(g);
    add(tbox(w, h, d, 2), mat, 0, h / 2, 0, g);
    const rf = add(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.5, 1.8, 4), M.roof, 0, h + 0.9, 0, g);
    rf.rotation.y = Math.PI / 4;
    rf.scale.set((w / Math.hypot(w, d)) * 1.414, 1, (d / Math.hypot(w, d)) * 1.414);
    add(box(0.9, 1.8, 0.1), M.door, 0, 0.9, d / 2 + 0.03, g, { cast: false });
    for (const s of [-1, 1]) add(box(0.6, 0.7, 0.1), M.window, s * w * 0.3, h * 0.62, d / 2 + 0.03, g, { cast: false });
    return g;
  };
  const rh = P.rng(12);
  [[-34, -12], [-41, 9], [-48, -14], [-56, 6], [-63, -20], [-70, 0], [-52, 24], [-75, 18]].forEach(([x, z], i) =>
    house(x, z, 4 + rh() * 3, 4 + rh() * 2.5, 3.2 + rh() * 2.4, rh() * 0.6 - 0.3 + (z > 0 ? Math.PI : 0), i % 2 ? M.plaster : M.plaster2));
  [[34, 14], [42, 24], [36, -30], [48, 32], [30, 30]].forEach(([x, z], i) =>
    house(x, z, 4 + rh() * 3, 4 + rh() * 2, 3 + rh() * 2, rh() * 3, i % 2 ? M.plaster2 : M.plaster));

  // Trees, hills & mountains
  const cypress = (x, z, h = 7, y = DECK) => {
    const g = new THREE.Group(); g.position.set(x, y, z); world.add(g);
    add(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), M.trunk, 0, 0.5, 0, g);
    const c = add(new THREE.SphereGeometry(1, 10, 10), M.cypress, 0, 0.9 + h / 2, 0, g);
    c.scale.set(0.95, h / 2, 0.95);
    return g;
  };
  const pine = (x, z, h = 6, y = DECK) => {
    const g = new THREE.Group(); g.position.set(x, y, z); world.add(g);
    const t = add(new THREE.CylinderGeometry(0.2, 0.3, h, 6), M.trunk, 0, h / 2, 0, g);
    t.rotation.z = 0.08;
    const c = add(new THREE.SphereGeometry(1, 12, 8), M.pine, 0.3, h + 0.3, 0, g);
    c.scale.set(3.2, 1.1, 3.2);
    return g;
  };
  const rt = P.rng(44);
  for (let i = 0; i < 34; i++) { const x = -(24 + rt() * 70), z = (rt() - 0.5) * 120; if (Math.abs(z) < 5 && x > -60) continue; (i % 3 ? cypress : pine)(x, z, 5 + rt() * 4); }
  for (let i = 0; i < 30; i++) { const x = 24 + rt() * 70, z = (rt() - 0.5) * 140; if (Math.abs(z) < 5 && x < 60) continue; if (Math.hypot(x - TEMPLE.x, z - TEMPLE.z) < 22) continue; (i % 3 ? cypress : pine)(x, z, 5 + rt() * 4); }
  for (let i = 0; i < 8; i++) { const a = rt() * 6.28; cypress(TEMPLE.x + Math.cos(a) * 16, TEMPLE.z + Math.sin(a) * 14, 6 + rt() * 3, 13); }
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1; if (s < 0) { rt(); rt(); rt(); continue; } add(new THREE.SphereGeometry(0.9 + rt() * 0.8, 10, 8), M.bush, s * (21.5 + rt() * 12), DECK + 0.3, (rt() - 0.5) * 60, world).scale.y = 0.7; }
  for (let i = 0; i < 16; i++) { const a = rt() * Math.PI * 2, d = 160 + rt() * 160; const h = add(new THREE.SphereGeometry(40 + rt() * 40, 20, 10), i % 2 ? M.hill : M.hillFar, Math.cos(a) * d, -12, Math.sin(a) * d, world, { cast: false }); h.scale.y = 0.5 + rt() * 0.3; }
  for (let i = 0; i < 14; i++) {
    const a = rt() * Math.PI * 2, d = 520 + rt() * 200, hh = 120 + rt() * 120, r_ = 110 + rt() * 70;
    const g = new THREE.Group(); g.position.set(Math.cos(a) * d, -5, Math.sin(a) * d); world.add(g);
    add(new THREE.ConeGeometry(r_, hh, 7), M.mount, 0, hh / 2, 0, g, { cast: false });
    add(new THREE.ConeGeometry(r_ * 0.3, hh * 0.3, 7), M.snow, 0, hh * 0.86, 0, g, { cast: false });
  }

  // Painted HD clouds (day / golden / night palettes, NOINK)
  const cloudMaps = {
    day: [0, 1, 2, 3].map((k) => P.cloudHD(k, P.CLOUD_DAY)),
    golden: [0, 1, 2, 3].map((k) => P.cloudHD(k, P.CLOUD_GOLD)),
    night: [0, 1, 2, 3].map((k) => P.cloudHD(k, P.CLOUD_NIGHT)),
  };
  const clouds = [];
  {
    const r = P.rng(90);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, fog: false, depthWrite: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), mat);
      const a = r() * Math.PI * 2, d = 620 + r() * 240;
      m.position.set(Math.cos(a) * d, 120 + r() * 150, Math.sin(a) * d);
      m.scale.setScalar(180 + r() * 120);
      m.layers.set(NOINK);
      m.userData.depthSkip = true;
      m.renderOrder = -1;
      scene.add(m);
      clouds.push(m);
    }
  }

  // 3D Helmet prop (shot 6: carved message inside)
  const helmet = new THREE.Group();
  scene.add(helmet);
  helmet.visible = false;
  {
    const inGeo = new THREE.SphereGeometry(0.98, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    const uv = inGeo.attributes.uv, pos = inGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - pos.getX(i) / 2.1, 0.5 - pos.getZ(i) / 2.1);
    add(inGeo, M.helmIn, 0, 0, 0, helmet, { cast: false, receive: false });
    add(new THREE.SphereGeometry(1.0, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.helmOut, 0, 0, 0, helmet);
    const band = add(new THREE.TorusGeometry(1.0, 0.07, 8, 48), M.bronze, 0, 0.02, 0, helmet);
    band.rotation.x = Math.PI / 2;
    const crest = add(new THREE.CylinderGeometry(1.3, 1.3, 0.22, 32, 1, false, 0, Math.PI), lam({ color: '#8d4b3f' }), 0, 0.95, 0, helmet);
    crest.rotation.z = Math.PI / 2; crest.rotation.y = Math.PI / 2; crest.scale.set(1, 1, 0.6);
  }

  return {
    update(f, S, _L, shot, K) {
      // Water palette synced to mood
      Shade.untone(K.water.mid, waterU.deep.value);
      Shade.untone(K.water.near, waterU.shal.value);
      Shade.untone(K.water.glint, waterU.glint.value);
      waterU.t.value = f / 30;

      // Clouds palette & billboard facing
      const cset = cloudMaps[shot.light] || cloudMaps.day;
      clouds.forEach((c, i) => {
        c.material.map = cset[i % 4];
        c.quaternion.copy(camera.quaternion);
      });

      // Temple collapse
      const k = S.collapse || 0;
      columns.forEach((c, i) => {
        const ord = (i * 7) % columns.length, t = Math.min(1, Math.max(0, k * 1.6 - (ord / columns.length) * 0.6));
        const e = t * t; c.rotation.set(0, 0, 0); c.position.copy(c.userData.base);
        if (t > 0) {
          const dir = (i % 3) - 1 || 1;
          c.rotation.z = dir * e * 1.45;
          c.rotation.x = ((i % 2) * 2 - 1) * e * 0.35;
          c.position.y -= e * 0.4;
        }
      });
      const kr = Math.min(1, Math.max(0, k * 1.4 - 0.15)), er = kr * kr;
      entab.position.copy(entab.userData.base); entab.position.y -= er * 7.6; entab.rotation.set(er * 0.1, 0, er * 0.22);
      roofG.position.copy(roofG.userData.base); roofG.position.y -= er * 8.2; roofG.rotation.set(-er * 0.12, 0, -er * 0.38);
      cella.scale.y = 1 - er * 0.45; cella.position.y = 5.1 - er * 1.6;

      // Banner cloth waves & fall
      bannerG.visible = S.banner !== 'gone';
      bannerG.rotation.x = S.banner === 'fall' ? -Math.min(1.45, Math.pow(Math.max(0, S.bannerFall), 2) * 1.45) : 0;
      const pa = bannerCloth.geometry.attributes.position, base = bannerCloth.userData.cloth;
      for (let i = 0; i < pa.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1];
        pa.setZ(i, Math.sin(f * 0.18 + x * 3.2 + y * 1.3) * 0.08 * (x + 0.7));
      }
      pa.needsUpdate = true;

      // Aging: moss on gate, eagle gone
      for (const m of gateStone) m.material = S.old ? M.stoneMoss : M.stone;
      eagle.visible = !S.old;

      // Falling rotting brace in shot 8
      const br = braces[2];
      br.userData.p0 = br.userData.p0 || br.position.clone();
      br.userData.r0 = br.userData.r0 ?? br.rotation.z;
      br.position.copy(br.userData.p0); br.rotation.set(0, 0, br.userData.r0);
      if (S.braceFall > 0) {
        const t = S.braceFall;
        br.position.y -= 0.5 * 9.8 * t * t * 0.55;
        br.position.x += t * 0.6;
        br.rotation.z = br.userData.r0 + t * 1.3;
        br.rotation.x = t * 0.5;
        br.visible = br.position.y > -0.4;
      } else {
        br.visible = true;
      }

      // 3D carved helmet prop
      const h = S.helmet;
      helmet.visible = !!h;
      if (h) {
        helmet.position.set(h.x, h.y, h.z);
        helmet.rotation.set(h.rx || 0, h.ry || 0, h.rz || 0);
        helmet.scale.setScalar(h.s || 0.17);
      }
    },
  };
}
