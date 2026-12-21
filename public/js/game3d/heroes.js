// Sáu anh hùng hoạt hình 3D dựng bằng mô hình thủ tục, có khung xương và hoạt ảnh độc lập
import * as THREE from 'three';
import { toon, mesh, G, glowTexture, runeCircleTexture, ease } from './toon.js';

export const HERO_TYPES = ['warrior', 'mage', 'archer', 'guardian', 'healer', 'dragon'];
const PAL = {
  warrior: { skin: 0xffd2b0, main: 0xd8394c, second: 0x3b3366, hair: 0x7a3f1c, metal: 0xcfd8e6, accent: 0xffc845 },
  mage: { skin: 0xffe2c8, main: 0x6c48e6, second: 0x3a2492, hair: 0xe8e4ff, metal: 0xffd36b, accent: 0x7ff3ff },
  archer: { skin: 0xf6c9a2, main: 0x2ea35a, second: 0x7a4c25, hair: 0xf3c34c, metal: 0xc9a46a, accent: 0xb9ff8a },
  guardian: { skin: 0xe9b892, main: 0x3a7ad8, second: 0x26407a, hair: 0x40281a, metal: 0xdfe6f2, accent: 0xffe27a },
  healer: { skin: 0xffe0cc, main: 0xfff3f8, second: 0xf06aa9, hair: 0xff9fd2, metal: 0xffe28a, accent: 0x8dffb8 },
  dragon: { skin: 0xf2c29b, main: 0xf29a17, second: 0xb3261e, hair: 0x2a1a14, metal: 0xffd36b, accent: 0xff6a2a },
};

function face(head, pal, r) {
  const eyeMat = toon(0x1d1030, { rim: 0 }); const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = mesh(G.sphere(1, 16, 12), eyeMat, { cast: false }); e.scale.set(0.085, 0.12, 0.05); e.position.set(s * 0.19 * r / 0.52, 0.0, r * 0.9);
    const hl = new THREE.Mesh(G.sphere(1, 8, 6), white); hl.scale.set(0.35, 0.3, 0.3); hl.position.set(0.35, 0.35, 0.7); e.add(hl);
    head.add(e); eyes.push(e);
    const brow = mesh(G.capsule(0.02, 0.1, 4), toon(pal.hair), { cast: false }); brow.rotation.z = Math.PI / 2 + s * 0.15; brow.position.set(s * 0.2 * r / 0.52, 0.17, r * 0.92); head.add(brow);
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), new THREE.MeshBasicMaterial({ color: 0xff7fa0, transparent: true, opacity: 0.45 }));
    blush.position.set(s * 0.3 * r / 0.52, -0.11, r * 0.86); blush.rotation.y = s * 0.45; head.add(blush);
  }
  const mouth = mesh(G.torus(0.07, 0.018, 6, 16, Math.PI), toon(0x7a2030, { rim: 0 }), { cast: false });
  mouth.rotation.z = Math.PI; mouth.position.set(0, -0.15, r * 0.95); head.add(mouth);
  return { eyes, mouth };
}

function limb(r, len, mat) { const m = mesh(G.capsule(r, len, 8), mat); m.position.y = -len / 2 - r * 0.3; return m; }

export class Hero {
  constructor(type, { outline: useOutline = true } = {}) {
    this.type = type; const pal = this.pal = PAL[type] || PAL.warrior;
    this.root = new THREE.Group(); this.root.userData.hero = this;
    this.body = new THREE.Group(); this.root.add(this.body);
    const O = useOutline ? 0.035 : 0;
    const skin = toon(pal.skin), main = toon(pal.main), second = toon(pal.second), hair = toon(pal.hair), metal = toon(pal.metal, { rim: 0.6 });
    this.mats = { main, metal };
    // chân
    this.legL = new THREE.Group(); this.legR = new THREE.Group();
    [this.legL, this.legR].forEach((leg, i) => {
      leg.position.set(i ? 0.15 : -0.15, 0.55, 0); this.body.add(leg);
      leg.add(limb(0.12, 0.28, second));
      const boot = mesh(G.sphere(1, 16, 12), toon(type === 'healer' ? 0xf8d4e6 : 0x5a3720), { out: O }); boot.scale.set(0.15, 0.12, 0.2); boot.position.set(0, -0.48, 0.04); leg.add(boot);
      const wing = mesh(new THREE.ConeGeometry(0.08, 0.22, 3), toon(0xffffff, { emissive: 0xbfefff, ei: 0.4 }), { cast: false });
      wing.rotation.set(0, 0, (i ? -1 : 1) * 1.2); wing.position.set(i ? 0.15 : -0.15, -0.42, -0.05); wing.visible = false; leg.add(wing); (this.bootWings ||= []).push(wing);
    });
    // thân
    this.torso = new THREE.Group(); this.torso.position.y = 0.5; this.body.add(this.torso);
    const robe = type === 'mage' || type === 'healer';
    const torsoGeo = robe ? G.lathe([[0.0, -0.05], [0.46, -0.05], [0.42, 0.2], [0.34, 0.45], [0.33, 0.62], [0.2, 0.7], [0, 0.72]])
      : G.lathe([[0.0, 0.0], [0.33, 0.02], [0.37, 0.2], [0.36, 0.45], [0.33, 0.62], [0.2, 0.7], [0, 0.72]]);
    if (robe) this.torso.position.y = 0.45;
    this.torsoMesh = mesh(torsoGeo, main, { out: O }); this.torso.add(this.torsoMesh);
    const belt = mesh(G.torus(robe ? 0.36 : 0.355, 0.045, 8, 24), toon(type === 'healer' ? pal.second : 0x4a2a14)); belt.rotation.x = Math.PI / 2; belt.position.y = robe ? 0.32 : 0.12; this.torso.add(belt);
    const buckle = mesh(G.box(0.12, 0.1, 0.05), metal, { cast: false }); buckle.position.set(0, belt.position.y, 0.37); this.torso.add(buckle);
    // giáp nâng cấp
    this.armorParts = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    this.armorParts.forEach(g => { this.torso.add(g); g.visible = false; });
    const chest = mesh(G.sphere(1, 20, 12, ), toon(pal.metal, { rim: 0.7 })); chest.scale.set(0.3, 0.24, 0.16); chest.position.set(0, 0.42, 0.22); this.armorParts[0].add(chest);
    for (const s of [-1, 1]) { const pad = mesh(G.sphere(0.17, 16, 10, ), metal, { out: O }); pad.scale.set(1.1, 0.75, 1); pad.position.set(s * 0.38, 0.6, 0); this.armorParts[1].add(pad); }
    const gem = mesh(G.ico(0.07, 0), toon(pal.accent, { emissive: pal.accent, ei: 1.2 }), { cast: false }); gem.position.set(0, 0.45, 0.39); this.armorParts[2].add(gem);
    const collar = mesh(G.torus(0.24, 0.05, 8, 24), toon(0xffd36b, { emissive: 0x7a4b00, ei: 0.4 })); collar.rotation.x = Math.PI / 2; collar.position.y = 0.66; this.armorParts[2].add(collar);
    // áo choàng
    if (['warrior', 'guardian', 'dragon', 'mage'].includes(type)) {
      const capeGeo = new THREE.PlaneGeometry(0.7, 0.95, 4, 6); capeGeo.translate(0, -0.47, 0);
      const pos = capeGeo.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setZ(i, -Math.abs(x) * 0.35 + 0.0); } capeGeo.computeVertexNormals();
      this.cape = mesh(capeGeo, toon(type === 'mage' ? pal.second : type === 'dragon' ? pal.second : type === 'guardian' ? 0xf2f2ff : 0x2e2a66, { side: THREE.DoubleSide }));
      this.cape.position.set(0, 0.66, -0.3); this.cape.rotation.x = 0.12; this.torso.add(this.cape);
    }
    // tay
    this.armL = new THREE.Group(); this.armR = new THREE.Group();
    [this.armL, this.armR].forEach((arm, i) => {
      const s = i ? 1 : -1; arm.position.set(s * 0.4, 0.6, 0); this.torso.add(arm);
      arm.add(limb(0.1, 0.26, robe ? main : skin));
      const sleeve = mesh(G.sphere(0.135, 12, 10), robe ? second : main); sleeve.position.y = -0.02; arm.add(sleeve);
      const hand = new THREE.Group(); hand.position.set(0, -0.5, 0); arm.add(hand);
      const h = mesh(G.sphere(0.115, 14, 10), type === 'guardian' || type === 'dragon' ? metal : skin, { out: O }); hand.add(h);
      if (i) this.handR = hand; else this.handL = hand;
    });
    // đầu
    this.head = new THREE.Group(); this.head.position.y = 0.72 + 0.5; this.torso.add(this.head);
    const R = 0.52; this.headMesh = mesh(G.sphere(R, 28, 20), skin, { out: O }); this.headMesh.scale.set(1, 0.95, 0.95); this.head.add(this.headMesh);
    for (const s of [-1, 1]) { const ear = mesh(G.sphere(0.09, 10, 8), skin); ear.scale.set(0.6, 1, 0.8); ear.position.set(s * 0.5, -0.02, 0); this.head.add(ear); }
    this.face = face(this.head, pal, R);
    this.buildHair(hair, metal, O);
    this.buildWeapon(O);
    // vòng sẵn sàng, hào quang, khiên, sao choáng
    this.readyRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40), new THREE.MeshBasicMaterial({ color: 0x5dffb0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.readyRing.rotation.x = -Math.PI / 2; this.readyRing.position.y = 0.03; this.readyRing.visible = false; this.root.add(this.readyRing);
    this.auraCircle = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: runeCircleTexture('#ffe08a'), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.auraCircle.rotation.x = -Math.PI / 2; this.auraCircle.position.y = 0.04; this.auraCircle.visible = false; this.root.add(this.auraCircle);
    this.auraGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd36b, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.auraGlow.scale.set(3, 3.6, 1); this.auraGlow.position.y = 1.1; this.auraGlow.visible = false; this.root.add(this.auraGlow);
    this.shieldBubble = new THREE.Mesh(G.sphere(1.35, 28, 20), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new THREE.Color(0x7fd4ff) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform float t; uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(1.0-abs(dot(vN,vV)),2.2); float hex=0.15*step(0.5,fract((vN.y+t*0.2)*10.0)); gl_FragColor=vec4(c,(f*0.9+hex*f)); }',
    }));
    this.shieldBubble.position.y = 1.0; this.shieldBubble.visible = false; this.root.add(this.shieldBubble);
    this.dizzy = new THREE.Group(); this.dizzy.position.y = 2.45; this.dizzy.visible = false; this.root.add(this.dizzy);
    for (let i = 0; i < 3; i++) { const st = mesh(G.ico(0.07, 0), toon(0xffe066, { emissive: 0xffc400, ei: 0.8 }), { cast: false }); const a = i * Math.PI * 2 / 3; st.position.set(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35); this.dizzy.add(st); }
    if (type === 'dragon') this.buildPet();
    this.root.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
    this.anim = null; this.base = 'idle'; this.t = Math.random() * 10; this.blinkT = 2 + Math.random() * 3; this.speed = 1;
    this.equip = { weapon: 0, armor: 0, boots: 0 };
  }
  buildHair(hair, metal, O) {
    const h = this.head; const p = this.pal; const t = this.type;
    const cap = mesh(G.sphere(0.56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, { out: O }); cap.position.y = 0.04; cap.rotation.x = -0.25; h.add(cap);
    if (t === 'warrior') {
      for (let i = 0; i < 7; i++) { const sp = mesh(G.cone(0.13, 0.42, 8), hair); const a = -0.9 + i * 0.3; sp.position.set(Math.sin(a) * 0.35, 0.42, Math.cos(a) * 0.1 - 0.05); sp.rotation.set(-0.5, 0, -a * 0.9); h.add(sp); }
      const band = mesh(G.torus(0.53, 0.05, 8, 30), toon(p.main)); band.rotation.x = Math.PI / 2 - 0.25; band.position.y = 0.18; h.add(band);
      const tail = mesh(G.box(0.08, 0.3, 0.02), toon(p.main)); tail.position.set(0.1, 0.05, -0.55); tail.rotation.z = 0.4; h.add(tail);
    } else if (t === 'mage') {
      const brim = mesh(G.cyl(0.85, 0.85, 0.05, 32), toon(p.second), { out: O }); brim.position.y = 0.32; brim.rotation.x = -0.15; h.add(brim);
      const hat = new THREE.Group(); hat.position.y = 0.34; hat.rotation.x = -0.15; h.add(hat);
      let y = 0, r = 0.5; for (let i = 0; i < 4; i++) { const seg = mesh(G.cyl(r * 0.72, r, 0.32, 20), toon(p.second)); seg.position.set(-i * i * 0.03, y + 0.16, 0); seg.rotation.z = i * 0.12; hat.add(seg); y += 0.28; r *= 0.72; }
      const tip = mesh(G.cone(r, 0.3, 16), toon(p.second)); tip.position.set(-0.32, y + 0.1, 0); tip.rotation.z = 0.9; hat.add(tip);
      const band = mesh(G.torus(0.48, 0.05, 6, 30), toon(0xffd36b, { emissive: 0x6a4800, ei: 0.4 })); band.rotation.x = Math.PI / 2; band.position.y = 0.06; hat.add(band);
      const star = mesh(G.ico(0.09, 0), toon(p.accent, { emissive: p.accent, ei: 1 })); star.position.set(0, 0.3, 0.38); hat.add(star);
      for (const s of [-1, 1]) { const lock = mesh(G.capsule(0.1, 0.3, 6), hair); lock.position.set(s * 0.45, -0.25, -0.05); h.add(lock); }
    } else if (t === 'archer') {
      const hood = mesh(G.sphere(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), toon(p.main), { out: O }); hood.position.set(0, 0.0, -0.05); hood.rotation.x = -0.45; h.add(hood);
      const point = mesh(G.cone(0.2, 0.55, 12), toon(p.main)); point.position.set(0, 0.2, -0.6); point.rotation.x = -2.0; h.add(point);
      const fringe = mesh(G.sphere(0.3, 12, 8), toon(p.hair)); fringe.scale.set(1.4, 0.5, 0.6); fringe.position.set(0.05, 0.3, 0.32); h.add(fringe);
    } else if (t === 'guardian') {
      const helm = mesh(G.sphere(0.6, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), metal, { out: O }); helm.position.y = 0.02; h.add(helm);
      const rim = mesh(G.torus(0.58, 0.05, 8, 32), toon(0xffd36b)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.05; h.add(rim);
      const nose = mesh(G.box(0.07, 0.3, 0.06), metal); nose.position.set(0, 0.05, 0.57); h.add(nose);
      const plume = new THREE.Group(); plume.position.set(0, 0.55, 0); h.add(plume);
      for (let i = 0; i < 6; i++) { const f = mesh(G.sphere(0.12, 10, 8), toon(0xff4757)); f.position.set(0, Math.sin(i / 5 * Math.PI) * 0.12, 0.25 - i * 0.12); f.scale.set(0.7, 1, 1); plume.add(f); }
    } else if (t === 'healer') {
      for (const s of [-1, 1]) { const lock = mesh(G.capsule(0.15, 0.6, 8), toon(p.hair)); lock.position.set(s * 0.46, -0.4, -0.12); lock.rotation.z = s * 0.15; h.add(lock); }
      const back = mesh(G.sphere(0.5, 16, 12), toon(p.hair)); back.scale.set(1.05, 1.2, 0.7); back.position.set(0, -0.2, -0.3); h.add(back);
      const crown = new THREE.Group(); crown.position.y = 0.33; crown.rotation.x = -0.2; h.add(crown);
      const cols = [0xffffff, 0xffd1e8, 0xfff08a, 0xbdf5c8];
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const fl = mesh(G.sphere(0.075, 10, 8), toon(cols[i % 4], { emissive: cols[i % 4], ei: 0.15 })); fl.position.set(Math.cos(a) * 0.47, 0, Math.sin(a) * 0.47); fl.scale.set(1, 0.6, 1); crown.add(fl); const c = mesh(G.sphere(0.03, 6, 6), toon(0xffc83d)); c.position.copy(fl.position).multiplyScalar(1.02); c.position.y = 0.04; crown.add(c); }
      this.halo = mesh(G.torus(0.34, 0.03, 6, 32), new THREE.MeshBasicMaterial({ color: 0xfff2a0 }), { cast: false }); this.halo.rotation.x = Math.PI / 2; this.halo.position.y = 0.78; h.add(this.halo);
    } else if (t === 'dragon') {
      const helm = mesh(G.sphere(0.6, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(p.second), { out: O }); helm.position.y = 0.03; h.add(helm);
      for (const s of [-1, 1]) {
        const horn = new THREE.Group(); horn.position.set(s * 0.42, 0.35, -0.05); h.add(horn);
        let r = 0.1; for (let i = 0; i < 4; i++) { const seg = mesh(G.cyl(r * 0.8, r, 0.16, 10), toon(0xfff1c7)); seg.position.set(s * i * 0.06, i * 0.13, -i * i * 0.03); seg.rotation.z = -s * (0.3 + i * 0.15); horn.add(seg); r *= 0.78; }
      }
      const crest = mesh(G.cone(0.08, 0.35, 4), toon(p.metal)); crest.position.set(0, 0.6, 0); h.add(crest);
    }
  }
  buildWeapon(O) {
    const p = this.pal; const t = this.type; const w = new THREE.Group(); this.weapon = w; this.handR.add(w);
    this.glowPoint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: p.accent, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.0 }));
    const bladeMat = this.mats.blade = toon(0xe9f1ff, { rim: 0.8, unique: true });
    if (t === 'warrior') {
      const blade = mesh(G.box(0.12, 1.1, 0.04), bladeMat, { out: O }); blade.position.y = 0.72; w.add(blade);
      const tip = mesh(G.cone(0.085, 0.2, 4), bladeMat); tip.position.y = 1.37; tip.rotation.y = Math.PI / 4; w.add(tip);
      const guard = mesh(G.box(0.45, 0.08, 0.1), toon(0xffc845)); guard.position.y = 0.16; w.add(guard);
      const grip = mesh(G.cyl(0.04, 0.04, 0.25), toon(0x5a3018)); grip.position.y = 0.0; w.add(grip);
      this.glowPoint.position.y = 1.2; this.glowPoint.scale.setScalar(1.4);
      // khiên nhỏ tay trái
      const sh = mesh(G.cyl(0.32, 0.32, 0.06, 24), toon(p.main), { out: O }); sh.rotation.x = Math.PI / 2; sh.position.set(-0.08, 0, 0.12); this.handL.add(sh);
      const boss = mesh(G.sphere(0.09, 10, 8), toon(0xffc845)); boss.position.set(-0.08, 0, 0.17); this.handL.add(boss);
      w.rotation.x = Math.PI / 2 * 0.9;
    } else if (t === 'mage') {
      const staff = mesh(G.cyl(0.035, 0.045, 1.6, 8), toon(0x6b3d1f)); staff.position.y = 0.3; w.add(staff);
      const claw = mesh(G.torus(0.13, 0.03, 6, 16), toon(0xffd36b)); claw.position.y = 1.15; w.add(claw);
      this.orb = mesh(G.sphere(0.14, 20, 14), toon(p.accent, { emissive: p.accent, ei: 1.3, unique: true }), { cast: false }); this.orb.position.y = 1.18; w.add(this.orb);
      this.glowPoint.position.y = 1.18; this.glowPoint.scale.setScalar(1.2); this.glowPoint.material.opacity = 0.7;
    } else if (t === 'archer') {
      const bow = new THREE.Group(); this.handL.add(bow); this.bow = bow;
      const arc = mesh(G.torus(0.62, 0.035, 6, 24, Math.PI * 0.9), toon(0x8a5a2b), { out: O }); arc.rotation.z = Math.PI / 2 + Math.PI * 0.05; bow.add(arc);
      const string = new THREE.Mesh(G.cyl(0.006, 0.006, 1.2, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); string.position.x = -0.1; this.string = string; bow.add(string);
      bow.rotation.set(0, Math.PI / 2, 0); bow.position.set(0, 0, 0.05);
      const quiver = mesh(G.cyl(0.13, 0.11, 0.6, 12), toon(0x7a4c25)); quiver.position.set(0.15, 0.45, -0.38); quiver.rotation.z = -0.5; this.torso.add(quiver);
      for (let i = 0; i < 3; i++) { const f = mesh(G.cone(0.05, 0.12, 4), toon(0xff5d5d)); f.position.set(0.3 + i * 0.05, 0.78 + i * 0.02, -0.38); f.rotation.z = -0.5; this.torso.add(f); }
      this.glowPoint.position.set(0, 0, 0); this.handL.add(this.glowPoint); this.glowPoint.scale.setScalar(1.3);
      return;
    } else if (t === 'guardian') {
      const mace = mesh(G.cyl(0.04, 0.04, 0.6), toon(0x6b3d1f)); mace.position.y = 0.2; w.add(mace);
      const head = mesh(G.ico(0.16, 1), toon(p.metal, { rim: 0.7 }), { out: O }); head.position.y = 0.55; w.add(head);
      w.rotation.x = 1.2;
      const sh = new THREE.Group(); this.handL.add(sh); this.bigShield = sh;
      const shape = new THREE.Shape(); shape.moveTo(-0.38, 0.45); shape.lineTo(0.38, 0.45); shape.lineTo(0.38, -0.1); shape.quadraticCurveTo(0.38, -0.5, 0, -0.65); shape.quadraticCurveTo(-0.38, -0.5, -0.38, -0.1); shape.closePath();
      const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
      const s1 = mesh(sg, toon(p.main), { out: O }); sh.add(s1);
      const emb = mesh(G.ico(0.13, 0), toon(0xffd36b, { emissive: 0x8a6400, ei: 0.5 })); emb.position.set(0, 0, 0.14); emb.scale.z = 0.4; sh.add(emb);
      sh.position.set(-0.1, 0.05, 0.25); sh.rotation.y = 0.2;
      this.glowPoint.position.y = 0.55; this.glowPoint.scale.setScalar(1.1);
    } else if (t === 'healer') {
      const staff = mesh(G.cyl(0.03, 0.04, 1.5, 8), toon(0xfff3d6)); staff.position.y = 0.3; w.add(staff);
      for (const s of [-1, 1]) { const leaf = mesh(G.sphere(0.12, 10, 8), toon(0x6fdc8c)); leaf.scale.set(1, 0.3, 0.5); leaf.position.set(s * 0.12, 1.0, 0); leaf.rotation.z = s * 0.6; w.add(leaf); }
      this.orb = mesh(G.ico(0.12, 1), toon(p.accent, { emissive: p.accent, ei: 1.2, unique: true }), { cast: false }); this.orb.position.y = 1.15; w.add(this.orb);
      this.glowPoint.position.y = 1.15; this.glowPoint.scale.setScalar(1.2); this.glowPoint.material.opacity = 0.6;
    } else if (t === 'dragon') {
      const shaft = mesh(G.cyl(0.04, 0.05, 1.8, 8), toon(0x7a2a14)); shaft.position.y = 0.45; w.add(shaft);
      const tip = mesh(G.cone(0.11, 0.45, 6), bladeMat, { out: O }); tip.position.y = 1.55; w.add(tip);
      const ring = mesh(G.torus(0.08, 0.025, 6, 12), toon(0xffd36b)); ring.rotation.x = Math.PI / 2; ring.position.y = 1.32; w.add(ring);
      const flag = mesh(new THREE.PlaneGeometry(0.3, 0.2), toon(p.second, { side: THREE.DoubleSide })); flag.position.set(0.16, 1.2, 0); w.add(flag);
      w.rotation.x = 0.5;
      this.glowPoint.position.y = 1.55; this.glowPoint.scale.setScalar(1.3);
    }
    w.add(this.glowPoint);
  }
  buildPet() {
    const pet = new THREE.Group(); this.pet = pet; this.root.add(pet); pet.position.set(-0.85, 2.0, -0.2);
    const c = toon(0xff8a2a), belly = toon(0xffe0a0);
    const b = mesh(G.sphere(0.22, 16, 12), c, { out: 0.02 }); pet.add(b);
    const bl = mesh(G.sphere(0.17, 12, 10), belly); bl.position.set(0, -0.04, 0.09); pet.add(bl);
    const hd = mesh(G.sphere(0.18, 16, 12), c, { out: 0.02 }); hd.position.set(0, 0.22, 0.12); pet.add(hd);
    const sn = mesh(G.sphere(0.1, 12, 8), c); sn.scale.set(1, 0.8, 1.2); sn.position.set(0, 0.18, 0.28); pet.add(sn);
    for (const s of [-1, 1]) {
      const e = mesh(G.sphere(0.04, 8, 6), toon(0x1d1030)); e.position.set(s * 0.08, 0.27, 0.26); pet.add(e);
      const hn = mesh(G.cone(0.035, 0.12, 6), toon(0xfff1c7)); hn.position.set(s * 0.08, 0.38, 0.08); hn.rotation.x = -0.4; pet.add(hn);
      const wing = new THREE.Group(); wing.position.set(s * 0.15, 0.1, -0.05); pet.add(wing);
      const wm = mesh(new THREE.CircleGeometry(0.28, 3), toon(0xffb35c, { side: THREE.DoubleSide })); wm.position.x = s * 0.2; wm.rotation.y = s * 0.2; wing.add(wm);
      (this.petWings ||= []).push(wing);
    }
    const tail = mesh(G.cone(0.08, 0.35, 8), c); tail.position.set(0, -0.1, -0.25); tail.rotation.x = -2; pet.add(tail);
  }
  setEquip(eq = {}) {
    this.equip = { ...this.equip, ...eq };
    const wl = this.equip.weapon || 0;
    const blade = this.mats.blade;
    if (blade) { blade.color.set(wl >= 3 ? 0xffe27a : wl >= 2 ? 0xbfe9ff : 0xe9f1ff); blade.emissive = new THREE.Color(wl >= 3 ? 0x8a5a00 : wl >= 2 ? 0x1a6aa8 : wl >= 1 ? 0x203050 : 0); }
    this.glowPoint.material.opacity = Math.max(this.type === 'mage' || this.type === 'healer' ? 0.6 : 0, wl >= 1 ? 0.35 + wl * 0.2 : 0);
    this.glowPoint.material.color.set(wl >= 3 ? 0xffd36b : this.pal.accent);
    const al = this.equip.armor || 0; this.armorParts.forEach((g, i) => { g.visible = al > i; });
    if (al >= 3) this.torsoMesh.material = toon(new THREE.Color(this.pal.main).lerp(new THREE.Color(0xffd36b), 0.35).getHex(), { rim: 0.55 });
    else this.torsoMesh.material = this.mats.main;
    this.bootWings.forEach(w => { w.visible = (this.equip.boots || 0) > 0; });
    this.speed = 1 + (this.equip.boots ? 0.35 : 0);
  }
  setAura(lv) { this.auraLv = lv; this.auraCircle.visible = lv > 0; this.auraGlow.visible = lv > 0; this.auraGlow.material.color.set(lv >= 2 ? 0xff9cf0 : 0xffd36b); }
  setReady(v) { this.readyRing.visible = !!v; }
  setShield(v) { this.shieldBubble.visible = !!v; }
  setExhausted(v) { this.exhausted = !!v; this.dizzy.visible = !!v; }
  // phát hoạt ảnh: idle, run, jump, attack, skill, levelup, celebrate, hurt, cheer, wave
  play(name, dur) {
    const D = { attack: 0.8, skill: 1.3, jump: 0.7, levelup: 1.6, celebrate: 2.4, hurt: 0.5, cheer: 1.4, wave: 1.4, cast: 1.0 };
    if (name === 'run' || name === 'idle') { this.base = name; return 0; }
    this.anim = { name, t: 0, dur: dur || D[name] || 1 };
    return this.anim.dur;
  }
  // thời điểm ra đòn trong hoạt ảnh tấn công (giây)
  get strikeTime() { return { warrior: 0.38, mage: 0.45, archer: 0.5, guardian: 0.35, healer: 0.45, dragon: 0.4 }[this.type]; }
  weaponTip(target) { (this.type === 'archer' ? this.handL : this.weapon).getWorldPosition(target); if (this.type !== 'archer') target.y += 0.4; return target; }
  update(dt) {
    this.t += dt; const t = this.t;
    const B = this.body, aL = this.armL, aR = this.armR, lL = this.legL, lR = this.legR;
    // tư thế cơ bản
    let bodyY = 0, lean = 0, legSwing = 0, armSwing = 0, armOutL = 0.15, armOutR = -0.15, armFwdL = 0, armFwdR = 0, headTilt = 0, jumpY = 0, spin = 0, squash = 1;
    if (this.base === 'run') {
      const f = t * 11 * this.speed; legSwing = Math.sin(f) * 0.9; armSwing = -Math.sin(f) * 0.8; bodyY = Math.abs(Math.sin(f)) * 0.08; lean = 0.18;
    } else {
      bodyY = Math.sin(t * 2.2) * 0.02; armOutL = 0.12 + Math.sin(t * 2.2) * 0.04; armOutR = -armOutL; headTilt = Math.sin(t * 0.9) * 0.06;
    }
    if (this.exhausted && !this.anim) { lean = 0.25; headTilt = 0.25; armOutL = 0.05; armOutR = -0.05; }
    let mouthOpen = 0;
    const a = this.anim;
    if (a) {
      a.t += dt; const k = Math.min(1, a.t / a.dur);
      switch (a.name) {
        case 'attack': case 'cast': {
          const wind = k < 0.4 ? ease.out(k / 0.4) : 1 - ease.out((k - 0.4) / 0.6);
          const strike = k < 0.4 ? 0 : k < 0.6 ? ease.out((k - 0.4) / 0.2) : 1 - (k - 0.6) / 0.4;
          if (this.type === 'warrior') { armFwdR = -2.6 * wind + 2.2 * strike * (k > 0.4 ? 1 : 0); lean = -0.2 * wind + 0.35 * strike; spin = 0.4 * strike; }
          else if (this.type === 'archer') { armFwdL = -1.5 * Math.min(1, k * 3) * (k < 0.85 ? 1 : (1 - k) / 0.15); armFwdR = -1.4 * Math.min(1, k * 3) * (k < 0.85 ? 1 : 0); armOutR = -0.4 * wind; spin = -0.5 * Math.min(1, k * 3) * (k < 0.85 ? 1 : 0); if (this.string) this.string.position.x = -0.1 - 0.25 * wind; }
          else if (this.type === 'guardian') { armFwdL = -1.4 * strike; armFwdR = -1.6 * wind + 1.4 * strike; lean = 0.3 * strike; }
          else if (this.type === 'dragon') { armFwdR = -1.0 * wind - 0.6 * strike; lean = 0.4 * strike - 0.2 * wind; B.position.z = 0.5 * strike; }
          else { armFwdR = -2.4 * Math.sin(k * Math.PI); armFwdL = -1.2 * Math.sin(k * Math.PI); jumpY = 0.15 * Math.sin(k * Math.PI); }
          mouthOpen = strike; break;
        }
        case 'skill': {
          spin = ease.inOut(Math.min(1, k * 1.4)) * Math.PI * 2; jumpY = Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.9;
          armOutL = 1.2 + Math.sin(k * Math.PI) * 1.4; armOutR = -armOutL; mouthOpen = 1; break;
        }
        case 'jump': jumpY = Math.sin(k * Math.PI) * 1.0; squash = k < 0.1 ? 1 - k * 2 : k > 0.9 ? 1 - (1 - k) * 2 : 1.05; armOutL = 1.0 * Math.sin(k * Math.PI); armOutR = -armOutL; break;
        case 'levelup': jumpY = Math.sin(Math.min(1, k * 1.5) * Math.PI) * 1.3; spin = ease.out(Math.min(1, k * 1.5)) * Math.PI * 2; armOutL = 2.6; armOutR = -2.6; mouthOpen = 1; break;
        case 'celebrate': case 'cheer': {
          const hop = Math.abs(Math.sin(k * Math.PI * (a.name === 'celebrate' ? 4 : 2)));
          jumpY = hop * 0.55; armOutL = 2.5 + Math.sin(t * 14) * 0.25; armOutR = -2.5 - Math.sin(t * 14 + 1) * 0.25; mouthOpen = 1; headTilt = Math.sin(t * 7) * 0.15; break;
        }
        case 'wave': armOutR = -2.7 + Math.sin(t * 12) * 0.4; mouthOpen = 0.6; headTilt = 0.1; break;
        case 'hurt': lean = -0.5 * Math.sin(k * Math.PI); B.position.z = -0.4 * Math.sin(k * Math.PI); squash = 1 - 0.1 * Math.sin(k * Math.PI); break;
      }
      if (k >= 1) { this.anim = null; B.position.z = 0; if (this.string) this.string.position.x = -0.1; }
    }
    B.position.y = bodyY + jumpY; B.rotation.x = lean; B.rotation.y = spin; B.scale.set(2 - squash, squash, 2 - squash);
    lL.rotation.x = legSwing; lR.rotation.x = -legSwing;
    aL.rotation.x = armSwing + armFwdL; aR.rotation.x = -armSwing + armFwdR; aL.rotation.z = -armOutL; aR.rotation.z = -armOutR;
    this.head.rotation.z = headTilt;
    this.face.mouth.scale.set(1 + mouthOpen * 0.3, 1 + mouthOpen * 1.4, 1);
    // chớp mắt
    this.blinkT -= dt; const blink = this.blinkT < 0.12 && this.blinkT > 0; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 4;
    this.face.eyes.forEach(e => { e.scale.y = blink || this.exhausted ? 0.02 : 0.12; });
    if (this.cape) this.cape.rotation.x = 0.15 + (this.base === 'run' ? 0.5 : 0) + Math.sin(t * 3) * 0.05;
    if (this.orb) this.orb.rotation.y += dt * 2;
    if (this.halo) this.halo.position.y = 0.78 + Math.sin(t * 2) * 0.03;
    if (this.pet) { this.pet.position.y = 2.0 + Math.sin(t * 3) * 0.15; this.petWings.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * Math.sin(t * 16) * 0.7; }); }
    if (this.readyRing.visible) { this.readyRing.material.opacity = 0.55 + Math.sin(t * 5) * 0.3; }
    if (this.auraCircle.visible) { this.auraCircle.rotation.z += dt * 0.8; this.auraGlow.material.opacity = 0.35 + Math.sin(t * 3) * 0.1; }
    if (this.shieldBubble.visible) this.shieldBubble.material.uniforms.t.value = t;
    if (this.dizzy.visible) this.dizzy.rotation.y += dt * 4;
    if (this.glowPoint.material.opacity > 0) this.glowPoint.scale.setScalar((this.equip.weapon >= 2 ? 1.6 : 1.2) * (1 + Math.sin(t * 6) * 0.12));
  }
}
