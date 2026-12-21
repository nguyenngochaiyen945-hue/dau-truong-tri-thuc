// Quái vật hoạt hình hài hước, Boss khổng lồ (3 hình dạng), rồng thần, rương báu, cúp vàng
import * as THREE from 'three';
import { toon, mesh, G, glowTexture, ease } from './toon.js';
import { audioSettings } from '../audio.js';

function eyes(parent, { x = 0.18, y = 0, z = 0.5, s = 0.14, angry = false, color = 0x1d1030 } = {}) {
  const list = [];
  for (const sx of [-1, 1]) {
    const w = mesh(G.sphere(s, 16, 12), toon(0xffffff, { rim: 0 }), { cast: false }); w.position.set(sx * x, y, z); parent.add(w);
    const p = mesh(G.sphere(s * 0.55, 12, 10), toon(color, { rim: 0 }), { cast: false }); p.position.set(0, 0, s * 0.6); w.add(p);
    const hl = new THREE.Mesh(G.sphere(s * 0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(s * 0.2, s * 0.2, s * 0.95); w.add(hl);
    if (angry) { const b = mesh(G.box(s * 1.6, s * 0.3, s * 0.3), toon(0x2a1238)); b.position.set(0, s * 0.95, s * 0.3); b.rotation.z = -sx * 0.45; w.add(b); }
    list.push(w);
  }
  return list;
}
function zzz() {
  const g = new THREE.Group();
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.font = 'bold 100px "Baloo 2", sans-serif'; x.fillStyle = '#e8f4ff'; x.strokeStyle = '#3a2a7a'; x.lineWidth = 10; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeText('Z', 64, 68); x.fillText('Z', 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 3; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.userData.o = i / 3; g.add(s); }
  g.visible = false; return g;
}

// ---------------- Quái vật thường ----------------
export class Monster {
  constructor(kind = 'slime', scale = 1) {
    this.kind = kind; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.t = Math.random() * 5; this.state = 'idle'; this.flash = 0; this.anim = null; this.baseScale = scale;
    const B = this.body; let e;
    if (kind === 'slime') {
      this.mat = toon(0x5fe08a, { opacity: 0.92, rim: 0.8, unique: true });
      const blob = mesh(G.lathe([[0, 0], [0.75, 0.05], [0.85, 0.35], [0.7, 0.75], [0.35, 1.0], [0.1, 1.1], [0, 1.12]], 28), this.mat, { out: 0.04 }); B.add(blob);
      const shine = new THREE.Mesh(G.sphere(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); shine.scale.set(1, 0.6, 0.5); shine.position.set(-0.35, 0.85, 0.45); B.add(shine);
      e = eyes(B, { x: 0.25, y: 0.55, z: 0.62, s: 0.16 });
      const m = mesh(G.torus(0.12, 0.03, 6, 14, Math.PI), toon(0x1d5030)); m.rotation.z = Math.PI; m.position.set(0, 0.33, 0.72); B.add(m); this.mouth = m;
    } else if (kind === 'mushroom') {
      this.mat = toon(0xe8434f, { unique: true });
      const stem = mesh(G.lathe([[0, 0], [0.38, 0], [0.42, 0.3], [0.36, 0.8], [0, 0.85]]), toon(0xfff0d8), { out: 0.03 }); B.add(stem);
      const cap = mesh(G.sphere(0.85, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), this.mat, { out: 0.04 }); cap.position.y = 0.7; cap.scale.y = 0.75; B.add(cap);
      for (let i = 0; i < 9; i++) { const a = i * 2.4; const ph = 0.3 + (i % 3) * 0.35; const sp = mesh(G.sphere(0.12, 10, 8), toon(0xffffff)); sp.position.set(Math.sin(a) * Math.sin(ph) * 0.84, 0.7 + Math.cos(ph) * 0.62, Math.cos(a) * Math.sin(ph) * 0.84); sp.scale.y = 0.5; sp.lookAt(0, 0.7, 0); B.add(sp); }
      e = eyes(B, { x: 0.15, y: 0.5, z: 0.36, s: 0.11, angry: true });
      for (const s of [-1, 1]) { const f = mesh(G.sphere(0.14, 10, 8), toon(0xd9b48a)); f.scale.set(1, 0.6, 1.3); f.position.set(s * 0.2, 0.05, 0.1); B.add(f); }
    } else if (kind === 'imp') {
      this.mat = toon(0x8fd14f, { unique: true });
      const bd = mesh(G.sphere(0.5, 20, 14), this.mat, { out: 0.03 }); bd.scale.set(1, 1.1, 0.95); bd.position.y = 0.6; B.add(bd);
      const hd = mesh(G.sphere(0.45, 20, 14), this.mat, { out: 0.03 }); hd.position.y = 1.3; B.add(hd);
      for (const s of [-1, 1]) {
        const ear = mesh(G.cone(0.14, 0.6, 8), this.mat); ear.position.set(s * 0.5, 1.4, 0); ear.rotation.z = -s * 1.2; B.add(ear);
        const leg = mesh(G.capsule(0.1, 0.2), toon(0x6aa83a)); leg.position.set(s * 0.2, 0.15, 0); B.add(leg);
        const horn = mesh(G.cone(0.06, 0.18, 6), toon(0xfff1c7)); horn.position.set(s * 0.18, 1.73, 0.05); B.add(horn);
      }
      e = eyes(B, { x: 0.16, y: 1.35, z: 0.36, s: 0.12, color: 0xb30f2a });
      const grin = mesh(G.torus(0.15, 0.03, 6, 14, Math.PI), toon(0x30101a)); grin.rotation.z = Math.PI; grin.position.set(0, 1.15, 0.4); B.add(grin);
      const club = new THREE.Group(); club.position.set(0.55, 0.7, 0.1); club.rotation.z = -0.5; B.add(club); this.club = club;
      club.add(mesh(G.cyl(0.07, 0.15, 0.8, 8), toon(0x8a5a2b), { out: 0.02 })); club.children[0].position.y = 0.3;
    } else if (kind === 'bat') {
      this.mat = toon(0x8a5cd6, { unique: true });
      const bd = mesh(G.sphere(0.45, 20, 14), this.mat, { out: 0.03 }); B.add(bd); B.position.y = 1.6;
      this.wings = [];
      for (const s of [-1, 1]) {
        const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.quadraticCurveTo(0.6, 0.5, 1.1, 0.2); shape.quadraticCurveTo(0.95, -0.05, 0.85, -0.25); shape.quadraticCurveTo(0.7, -0.05, 0.55, -0.3); shape.quadraticCurveTo(0.4, -0.05, 0.2, -0.25); shape.closePath();
        const w = new THREE.Group(); w.position.set(s * 0.35, 0.05, -0.05); B.add(w);
        const wm = mesh(new THREE.ShapeGeometry(shape), toon(0x5e3aa8, { side: THREE.DoubleSide })); wm.scale.x = s; w.add(wm); this.wings.push(w);
        const ear = mesh(G.cone(0.12, 0.3, 6), this.mat); ear.position.set(s * 0.22, 0.45, 0); B.add(ear);
        const fang = mesh(G.cone(0.03, 0.08, 4), toon(0xffffff)); fang.position.set(s * 0.07, -0.18, 0.4); fang.rotation.x = Math.PI; B.add(fang);
      }
      e = eyes(B, { x: 0.15, y: 0.08, z: 0.36, s: 0.13, color: 0xff3366 });
    } else { // golem
      this.mat = toon(0x9a8f86, { unique: true });
      const bd = mesh(G.dodeca(0.7, 0), this.mat, { out: 0.04 }); bd.position.y = 1.0; bd.scale.set(1, 1.1, 0.85); B.add(bd);
      const hd = mesh(G.dodeca(0.42, 0), this.mat, { out: 0.04 }); hd.position.y = 1.95; B.add(hd);
      const moss = mesh(G.sphere(0.4, 10, 8), toon(0x5fae4a)); moss.scale.set(1.2, 0.35, 1); moss.position.set(0.1, 2.25, 0); B.add(moss);
      for (const s of [-1, 1]) {
        const arm = mesh(G.dodeca(0.32, 0), this.mat, { out: 0.03 }); arm.position.set(s * 0.95, 0.9, 0.1); B.add(arm);
        const fist = mesh(G.dodeca(0.3, 0), this.mat); fist.position.set(s * 1.05, 0.4, 0.2); B.add(fist);
        const leg = mesh(G.dodeca(0.3, 0), this.mat); leg.position.set(s * 0.35, 0.25, 0); B.add(leg);
      }
      const rune = mesh(G.ico(0.15, 0), toon(0x6ff3ff, { emissive: 0x2fd3ff, ei: 1.5 }), { cast: false }); rune.position.set(0, 1.1, 0.6); B.add(rune);
      e = eyes(B, { x: 0.15, y: 1.98, z: 0.36, s: 0.1, color: 0x00c8ff });
    }
    this.eyes = e;
    // ếch (khi trúng phép biến hình)
    this.frog = buildFrog(0.7); this.frog.visible = false; this.root.add(this.frog);
    this.zzz = zzz(); this.zzz.position.y = kind === 'golem' ? 2.6 : 1.8; this.root.add(this.zzz);
    this.stars = new THREE.Group(); this.stars.visible = false; this.stars.position.y = kind === 'golem' ? 2.5 : kind === 'bat' ? 2.3 : 1.7; this.root.add(this.stars);
    for (let i = 0; i < 4; i++) { const s = mesh(G.ico(0.08, 0), toon(0xfff066, { emissive: 0xffc400, ei: 1 }), { cast: false }); const a = i * Math.PI / 2; s.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45); this.stars.add(s); }
    this.root.scale.setScalar(scale);
    this.emissiveTargets = []; this.root.traverse(o => { if (o.isMesh && o.material?.emissive && o.material === this.mat) this.emissiveTargets.push(o.material); });
  }
  setSleep(v) { this.sleeping = v; this.zzz.visible = v; }
  setFrog(v) { this.isFrog = v; this.frog.visible = v; this.body.visible = !v; }
  hit(strong = false) { this.flash = 1; this.anim = { name: 'hit', t: 0, dur: strong ? 0.8 : 0.45, strong }; this.stars.visible = strong; clearTimeout(this._st); this._st = setTimeout(() => { this.stars.visible = false; }, 1600); }
  dance() { this.anim = { name: 'dance', t: 0, dur: 1.6 }; }
  attack() { this.anim = { name: 'attack', t: 0, dur: 0.7 }; }
  defeat() { this.anim = { name: 'defeat', t: 0, dur: 1.0 }; this.defeated = true; }
  update(dt) {
    this.t += dt; const t = this.t; const B = this.body;
    let y = 0, sx = 1, sy = 1, rz = 0, ry = 0, z = 0;
    if (!this.sleeping) {
      if (this.kind === 'slime') { const b = Math.abs(Math.sin(t * 3)); y = b * 0.25; sy = 1 + Math.sin(t * 6) * 0.08; sx = 1 / Math.sqrt(sy); }
      else if (this.kind === 'bat') { y = Math.sin(t * 3) * 0.2; this.wings.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * Math.sin(t * 18) * 0.8; }); }
      else { y = Math.abs(Math.sin(t * 2.5)) * 0.06; rz = Math.sin(t * 2.5) * 0.06; }
    } else { sy = 1 + Math.sin(t * 1.5) * 0.04; rz = 0.15; }
    const a = this.anim;
    if (a) {
      a.t += dt; const k = Math.min(1, a.t / a.dur);
      if (a.name === 'hit') { z = -Math.sin(k * Math.PI) * (a.strong ? 0.9 : 0.4); rz += Math.sin(k * Math.PI * 4) * 0.2 * (1 - k); sy *= 1 - Math.sin(k * Math.PI) * 0.25; sx *= 1 + Math.sin(k * Math.PI) * 0.2; }
      if (a.name === 'dance') { ry = k * Math.PI * 4; y += Math.abs(Math.sin(k * Math.PI * 6)) * 0.4; }
      if (a.name === 'attack') { z = Math.sin(k * Math.PI) * 0.9; sy *= 1 + Math.sin(k * Math.PI) * 0.15; }
      if (a.name === 'defeat') { ry = k * 8; y += Math.sin(k * Math.PI) * 1.2; const s = 1 - ease.out(k); sx *= s; sy *= s; }
      if (k >= 1) { if (a.name !== 'defeat') this.anim = null; }
    }
    B.position.set(0, (this.kind === 'bat' ? 1.6 : 0) + y, z); B.scale.set(sx, sy, sx); B.rotation.set(0, ry, rz);
    this.frog.position.set(0, Math.abs(Math.sin(t * 4)) * 0.3, z); this.frog.scale.setScalar(this.defeated ? Math.max(0.001, B.scale.y) * 0.7 : 0.7);
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 4); this.mat.emissive?.setScalar(this.flash * (audioSettings.calm ? 0.2 : 0.8)); }
    if (this.zzz.visible) this.zzz.children.forEach(s => { const p = (t * 0.4 + s.userData.o) % 1; s.position.set(0.3 + p * 0.6, p * 1.2, 0); s.scale.setScalar(0.25 + p * 0.35); s.material.opacity = 1 - p; });
    if (this.stars.visible) this.stars.rotation.y += dt * 6;
  }
}

export function buildFrog(scale = 1) {
  const g = new THREE.Group(); const c = toon(0x4cc46a), belly = toon(0xd8f7b0);
  const bd = mesh(G.sphere(1, 24, 16), c, { out: 0.03 }); bd.scale.set(1, 0.75, 0.95); bd.position.y = 0.75; g.add(bd);
  const bl = mesh(G.sphere(0.8, 20, 12), belly); bl.scale.set(1, 0.7, 0.5); bl.position.set(0, 0.62, 0.5); g.add(bl);
  for (const s of [-1, 1]) {
    const ey = mesh(G.sphere(0.32, 16, 12), c, { out: 0.03 }); ey.position.set(s * 0.45, 1.35, 0.35); g.add(ey);
    const w = mesh(G.sphere(0.22, 14, 10), toon(0xffffff)); w.position.set(s * 0.45, 1.4, 0.55); g.add(w);
    const p = mesh(G.sphere(0.12, 10, 8), toon(0x111111)); p.position.set(s * 0.45, 1.42, 0.73); g.add(p);
    const leg = mesh(G.sphere(0.35, 12, 8), c); leg.scale.set(1, 0.4, 1.3); leg.position.set(s * 0.75, 0.15, 0.2); g.add(leg);
  }
  const m = mesh(G.torus(0.45, 0.04, 6, 20, Math.PI), toon(0x1d5030)); m.rotation.z = Math.PI; m.position.set(0, 0.9, 0.86); g.add(m);
  const crown = new THREE.Group(); crown.position.y = 1.55; g.add(crown);
  const band = mesh(G.cyl(0.32, 0.32, 0.18, 16, ), toon(0xffd36b, { emissive: 0x7a5000, ei: 0.4 })); crown.add(band);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const sp = mesh(G.cone(0.07, 0.2, 6), toon(0xffd36b)); sp.position.set(Math.cos(a) * 0.3, 0.17, Math.sin(a) * 0.3); crown.add(sp); }
  g.scale.setScalar(scale); return g;
}

// ---------------- Boss: Chúa Tể Grumbor ----------------
export class Boss {
  constructor() {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.t = 0; this.anim = null; this.flash = 0; this.form = 1;
    const skin = this.skin = toon(0x8b5cf6, { unique: true, rim: 0.5 });
    const belly = this.bellyMat = toon(0xc7b2ff, { unique: true });
    const dark = toon(0x3b2470);
    const B = this.body;
    // thân to tròn
    const torso = mesh(G.sphere(2.2, 32, 24), skin, { out: 0.08 }); torso.scale.set(1, 1.05, 0.9); torso.position.y = 3.1; B.add(torso);
    const bl = mesh(G.sphere(1.7, 28, 20), belly); bl.scale.set(1, 1.05, 0.6); bl.position.set(0, 2.8, 1.05); B.add(bl);
    // chân
    for (const s of [-1, 1]) {
      const leg = mesh(G.capsule(0.65, 0.6, 12), skin, { out: 0.06 }); leg.position.set(s * 1.1, 0.95, 0); B.add(leg);
      const foot = mesh(G.sphere(0.8, 16, 12), dark); foot.scale.set(1, 0.5, 1.3); foot.position.set(s * 1.15, 0.3, 0.3); B.add(foot);
      for (let k = -1; k <= 1; k++) { const claw = mesh(G.cone(0.13, 0.3, 6), toon(0xfff1c7)); claw.rotation.x = Math.PI / 2; claw.position.set(s * 1.15 + k * 0.3, 0.25, 1.3); B.add(claw); }
    }
    // tay
    this.arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(s * 2.05, 4.0, 0.2); B.add(arm); this.arms.push(arm);
      const up = mesh(G.capsule(0.55, 1.2, 12), skin, { out: 0.06 }); up.position.y = -0.9; arm.add(up);
      const fist = mesh(G.sphere(0.9, 20, 14), skin, { out: 0.06 }); fist.position.y = -2.1; arm.add(fist);
      const band = mesh(G.torus(0.6, 0.15, 8, 24), toon(0xffd36b, { emissive: 0x5a3a00, ei: 0.4 })); band.rotation.x = Math.PI / 2; band.position.y = -1.45; arm.add(band);
      for (let k = 0; k < 3; k++) { const sp = mesh(G.cone(0.12, 0.35, 6), toon(0xfff1c7)); sp.position.set(0, -1.45, 0); const a = k * 2.1; sp.position.x += Math.cos(a) * 0.72; sp.position.z += Math.sin(a) * 0.72; sp.rotation.z = -Math.cos(a) * 1.4; sp.rotation.x = Math.sin(a) * 1.4; arm.add(sp); }
      arm.rotation.z = s * 0.35;
    }
    // đầu
    const head = this.head = new THREE.Group(); head.position.y = 5.6; B.add(head);
    const hm = mesh(G.sphere(1.45, 32, 24), skin, { out: 0.07 }); hm.scale.set(1.1, 0.95, 1); head.add(hm);
    const jaw = this.jaw = new THREE.Group(); jaw.position.set(0, -0.45, 0.2); head.add(jaw);
    const jm = mesh(G.sphere(1.2, 28, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), skin); jm.scale.set(1.15, 0.7, 1.05); jaw.add(jm);
    const mouthIn = mesh(G.sphere(1.0, 20, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), toon(0x5a1030)); mouthIn.scale.set(1.0, 0.4, 0.9); mouthIn.position.set(0, 0.05, 0.12); jaw.add(mouthIn);
    for (const s of [-1, 1]) { const tusk = mesh(G.cone(0.2, 0.7, 10), toon(0xfff6dd), { out: 0.03 }); tusk.position.set(s * 0.75, 0.25, 0.95); tusk.rotation.set(-0.2, 0, s * 0.2); jaw.add(tusk); }
    for (let k = -2; k <= 2; k++) { const tooth = mesh(G.cone(0.1, 0.25, 6), toon(0xffffff)); tooth.position.set(k * 0.27, 0.42, 1.05 - Math.abs(k) * 0.08); tooth.rotation.x = Math.PI; head.add(tooth); }
    this.eyeMats = [];
    for (const s of [-1, 1]) {
      const sock = mesh(G.sphere(0.42, 16, 12), dark); sock.scale.set(1.1, 0.8, 0.5); sock.position.set(s * 0.55, 0.35, 1.2); head.add(sock);
      const em = toon(0xfff066, { emissive: 0xffc400, ei: 1.5, unique: true }); this.eyeMats.push(em);
      const eye = mesh(G.sphere(0.3, 16, 12), em, { cast: false }); eye.scale.set(1.1, 0.7, 0.5); eye.position.set(s * 0.55, 0.35, 1.35); head.add(eye); (this.eyeMeshes ||= []).push(eye);
      const pup = mesh(G.sphere(0.1, 10, 8), toon(0x1a0010)); pup.position.set(0, 0, 0.25); eye.add(pup);
      const brow = mesh(G.box(0.75, 0.2, 0.25), dark); brow.position.set(s * 0.55, 0.82, 1.2); brow.rotation.z = -s * 0.35; head.add(brow);
      const ear = mesh(G.cone(0.35, 0.9, 10), skin); ear.position.set(s * 1.55, 0.2, 0); ear.rotation.z = -s * 1.4; head.add(ear);
      const horn = new THREE.Group(); horn.position.set(s * 0.95, 1.05, -0.1); head.add(horn); (this.horns ||= []).push(horn);
      let r = 0.35; for (let i = 0; i < 5; i++) { const seg = mesh(G.cyl(r * 0.78, r, 0.45, 12), toon(0xf6e7c8), { out: 0.02 }); seg.position.set(s * i * 0.22, i * 0.36, -i * 0.05); seg.rotation.z = -s * (0.45 + i * 0.12); horn.add(seg); r *= 0.78; }
    }
    const nose = mesh(G.sphere(0.32, 14, 10), toon(0x7a46e0)); nose.scale.set(1.2, 0.8, 0.9); nose.position.set(0, -0.05, 1.45); head.add(nose);
    // vương miện
    const crown = this.crown = new THREE.Group(); crown.position.set(0, 1.25, 0); crown.rotation.z = 0.15; head.add(crown);
    crown.add(mesh(G.cyl(0.75, 0.85, 0.45, 20, ), toon(0xffd36b, { emissive: 0x6a4500, ei: 0.4 }), { out: 0.03 }));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = mesh(G.cone(0.16, 0.5, 6), toon(0xffd36b)); sp.position.set(Math.cos(a) * 0.72, 0.45, Math.sin(a) * 0.72); crown.add(sp); const gem = mesh(G.ico(0.1, 0), toon([0xff3b5c, 0x3bd4ff, 0x6dff8a][i % 3], { emissive: [0xff3b5c, 0x3bd4ff, 0x6dff8a][i % 3], ei: 0.6 })); gem.position.set(Math.cos(a) * 0.8, 0.05, Math.sin(a) * 0.8); crown.add(gem); }
    // áo choàng
    const capeGeo = new THREE.CylinderGeometry(2.0, 3.0, 4.5, 24, 4, true, Math.PI * 0.6, Math.PI * 0.8);
    this.cape = mesh(capeGeo, toon(0x7a1430, { side: THREE.DoubleSide, unique: true })); this.cape.position.set(0, 2.9, -0.4); this.cape.rotation.y = Math.PI; B.add(this.cape);
    // hào quang lửa dạng 2
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff4020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.aura.scale.set(12, 14, 1); this.aura.position.y = 3.5; this.root.add(this.aura);
    this.frogModel = buildFrog(2.8); this.frogModel.visible = false; this.root.add(this.frogModel);
    this.zzz = zzz(); this.zzz.position.set(1.2, 7.2, 0); this.zzz.scale.setScalar(2.5); this.root.add(this.zzz);
    this.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }
  setForm(f) {
    this.form = f;
    if (f === 2) { this.skin.color.set(0xd2364b); this.bellyMat.color.set(0xffa07a); this.eyeMats.forEach(m => { m.color.set(0xff5a2a); m.emissive.set(0xff2a00); }); this.aura.material.opacity = 0.55; this.cape.material.color.set(0x2a0a12); }
    else { this.skin.color.set(0x8b5cf6); this.bellyMat.color.set(0xc7b2ff); this.eyeMats.forEach(m => { m.color.set(0xfff066); m.emissive.set(0xffc400); }); this.aura.material.opacity = 0; }
  }
  setSleep(v) { this.sleeping = v; this.zzz.visible = v; this.eyeMeshes.forEach(e => { e.scale.y = v ? 0.08 : 0.7; }); }
  setFrog(v) { this.isFrog = v; this.frogModel.visible = v; this.body.visible = !v; this.aura.visible = !v; }
  hit(strong) { this.flash = 1; this.anim = { name: 'hit', t: 0, dur: strong ? 0.9 : 0.5, strong }; }
  roar() { this.anim = { name: 'roar', t: 0, dur: 1.8 }; }
  slam() { this.anim = { name: 'slam', t: 0, dur: 1.3 }; return 0.75; }
  transform() { this.anim = { name: 'transform', t: 0, dur: 2.6 }; setTimeout(() => this.setForm(2), 1300); }
  defeat() { this.anim = { name: 'defeat', t: 0, dur: 3.2 }; this.defeated = true; }
  reset() { this.defeated = false; this.anim = null; this.body.scale.setScalar(1); this.setFrog(false); this.setSleep(false); this.setForm(1); }
  update(dt) {
    this.t += dt; const t = this.t; const B = this.body; const a = this.anim;
    let y = Math.sin(t * 1.6) * 0.08, sy = 1 + Math.sin(t * 1.6) * 0.02, rz = Math.sin(t * 0.8) * 0.03, ry = 0, jaw = 0.1 + Math.sin(t * 2) * 0.05, armL = 0.35, armR = -0.35, armX = 0, s = 1, z = 0;
    if (this.sleeping) { jaw = 0.02; rz = 0.12; sy = 1 + Math.sin(t * 1.2) * 0.04; }
    if (a) {
      a.t += dt; const k = Math.min(1, a.t / a.dur);
      if (a.name === 'hit') { z = -Math.sin(k * Math.PI) * (a.strong ? 1.2 : 0.5); rz += Math.sin(k * Math.PI * 5) * 0.12 * (1 - k); jaw = 0.5 * Math.sin(k * Math.PI); sy *= 1 - 0.08 * Math.sin(k * Math.PI); }
      if (a.name === 'roar') { jaw = 0.9 * Math.sin(Math.min(1, k * 1.3) * Math.PI); armL = 0.35 + 1.2 * Math.sin(k * Math.PI); armR = -armL; s = 1 + 0.08 * Math.sin(k * Math.PI); y += Math.sin(t * 40) * 0.05 * Math.sin(k * Math.PI); }
      if (a.name === 'slam') { const up = k < 0.55 ? ease.out(k / 0.55) : 1 - ease.out(Math.min(1, (k - 0.55) / 0.15)); armX = -2.6 * up; armL = 0.2; armR = -0.2; jaw = 0.6 * up; }
      if (a.name === 'transform') { ry = ease.inOut(k) * Math.PI * 4; y += Math.sin(k * Math.PI) * 2; s = 1 + Math.sin(k * Math.PI) * 0.25 + (k > 0.5 ? 0.12 : 0); jaw = 0.8; }
      if (a.name === 'defeat') { ry = k * 10; y += Math.sin(Math.min(1, k * 1.2) * Math.PI) * 3; s = Math.max(0.001, 1 - ease.out(Math.max(0, (k - 0.3) / 0.7))); jaw = 0.9; }
      if (k >= 1 && a.name !== 'defeat') { this.anim = null; }
    }
    const base = this.form === 2 ? 1.12 : 1;
    B.position.set(0, y, z); B.rotation.set(0, ry, rz); B.scale.set(s * base, s * sy * base, s * base);
    this.frogModel.position.y = Math.abs(Math.sin(t * 3)) * 0.8; this.frogModel.scale.setScalar(2.8 * (this.defeated ? s : 1));
    this.jaw.rotation.x = jaw; this.arms[0].rotation.z = -armL; this.arms[1].rotation.z = -armR; this.arms.forEach(ar => { ar.rotation.x = armX; });
    this.cape.rotation.x = Math.sin(t * 1.3) * 0.05;
    if (this.flash > 0) { this.flash = Math.max(0, this.flash - dt * 3.5); this.skin.emissive.setScalar(this.flash * (audioSettings.calm ? 0.2 : 0.7)); }
    if (this.form === 2) this.aura.material.opacity = 0.45 + Math.sin(t * 6) * 0.12;
    if (this.zzz.visible) this.zzz.children.forEach(sp => { const p = (t * 0.35 + sp.userData.o) % 1; sp.position.set(p * 0.8, p * 1.4, 0); sp.scale.setScalar(0.3 + p * 0.4); sp.material.opacity = 1 - p; });
  }
}

// ---------------- Rồng thần (sự kiện & triệu hồi) ----------------
export class Dragon {
  constructor(color = 0xff8a2a) {
    this.root = new THREE.Group(); this.t = 0;
    const c = toon(color), belly = toon(0xffe2a8), wingM = toon(0xffb35c, { side: THREE.DoubleSide });
    const segs = []; let prev = this.root;
    const body = mesh(G.sphere(1, 24, 16), c, { out: 0.04 }); body.scale.set(0.9, 0.8, 1.4); this.root.add(body);
    const bl = mesh(G.sphere(0.85, 20, 12), belly); bl.scale.set(0.8, 0.6, 1.2); bl.position.set(0, -0.2, 0.1); this.root.add(bl);
    const neck = mesh(G.capsule(0.35, 0.8, 10), c); neck.position.set(0, 0.7, 1.3); neck.rotation.x = 0.8; this.root.add(neck);
    const head = this.head = new THREE.Group(); head.position.set(0, 1.25, 1.95); this.root.add(head);
    head.add(mesh(G.sphere(0.55, 20, 14), c, { out: 0.03 }));
    const snout = mesh(G.sphere(0.4, 16, 12), c); snout.scale.set(0.9, 0.7, 1.3); snout.position.set(0, -0.1, 0.55); head.add(snout);
    for (const s of [-1, 1]) {
      const e = mesh(G.sphere(0.13, 10, 8), toon(0xffffff)); e.position.set(s * 0.25, 0.15, 0.4); head.add(e);
      const p = mesh(G.sphere(0.07, 8, 6), toon(0x1a1a1a)); p.position.set(s * 0.27, 0.16, 0.51); head.add(p);
      const horn = mesh(G.cone(0.1, 0.5, 8), toon(0xfff1c7)); horn.position.set(s * 0.25, 0.5, -0.15); horn.rotation.x = -0.7; head.add(horn);
      const wing = new THREE.Group(); wing.position.set(s * 0.7, 0.4, 0); this.root.add(wing); (this.wings ||= []).push(wing);
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(2.6, 0.9); sh.lineTo(2.3, -0.2); sh.lineTo(1.7, 0.1); sh.lineTo(1.4, -0.6); sh.lineTo(0.9, -0.1); sh.lineTo(0.4, -0.7); sh.closePath();
      const wm = mesh(new THREE.ShapeGeometry(sh), wingM); wm.scale.x = s; wm.rotation.x = Math.PI / 2; wing.add(wm);
    }
    let tz = -1.2; let r = 0.45; this.tail = [];
    for (let i = 0; i < 6; i++) { const t = mesh(G.sphere(r, 12, 10), c); t.position.set(0, 0, tz); this.root.add(t); this.tail.push(t); tz -= r * 1.3; r *= 0.8; }
    const tip = mesh(G.cone(0.2, 0.5, 4), toon(0xffd36b)); tip.rotation.x = -Math.PI / 2; tip.position.set(0, 0, tz); this.root.add(tip); this.tail.push(tip);
  }
  mouth(target) { this.head.localToWorld(target.set(0, -0.1, 1.1)); return target; }
  update(dt) { this.t += dt; const t = this.t; this.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * Math.sin(t * 7) * 0.6; }); this.tail.forEach((s, i) => { s.position.x = Math.sin(t * 4 - i * 0.6) * 0.15 * i; }); }
}

// ---------------- Rương báu & cúp vàng & hộp quà ----------------
export class Chest {
  constructor(legendary = false) {
    this.root = new THREE.Group(); this.t = 0; this.openK = 0; this.opening = false;
    const wood = toon(legendary ? 0x7a2fd0 : 0x9a5a2a), gold = toon(0xffd36b, { emissive: 0x6a4500, ei: legendary ? 0.6 : 0.2 });
    const base = mesh(G.box(1.6, 0.9, 1.0), wood, { out: 0.03 }); base.position.y = 0.45; this.root.add(base);
    for (const x of [-0.7, 0.7]) { const band = mesh(G.box(0.14, 0.95, 1.05), gold); band.position.set(x, 0.45, 0); this.root.add(band); }
    this.lid = new THREE.Group(); this.lid.position.set(0, 0.9, -0.5); this.root.add(this.lid);
    const lidM = mesh(G.cyl(0.5, 0.5, 1.6, 20, 1, false, 0, Math.PI), wood, { out: 0.03 }); lidM.rotation.z = Math.PI / 2; lidM.position.z = 0.5; this.lid.add(lidM);
    const lock = mesh(G.box(0.3, 0.35, 0.1), gold); lock.position.set(0, 0.75, 0.52); this.root.add(lock);
    this.light = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: legendary ? 0xffb0ff : 0xffe08a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.light.scale.set(4, 5, 1); this.light.position.y = 1.6; this.root.add(this.light);
  }
  open() { this.opening = true; }
  update(dt) { this.t += dt; if (this.opening) this.openK = Math.min(1, this.openK + dt * 1.5); this.lid.rotation.x = -ease.back(this.openK) * 1.9; this.light.material.opacity = this.openK * (0.8 + Math.sin(this.t * 8) * 0.2); if (!this.opening) this.root.rotation.z = Math.sin(this.t * 14) * 0.05 * (Math.sin(this.t * 2) > 0.5 ? 1 : 0); }
}
export function buildTrophy() {
  const g = new THREE.Group(); const gold = toon(0xffd36b, { emissive: 0x7a4b00, ei: 0.45, rim: 0.9 });
  const cup = mesh(G.lathe([[0, 0], [0.7, 0], [0.75, 0.15], [0.25, 0.3], [0.18, 0.9], [0.35, 1.1], [0.95, 1.6], [1.05, 2.5], [0.95, 2.55]], 32), gold, { out: 0.03 }); g.add(cup);
  for (const s of [-1, 1]) { const h = mesh(G.torus(0.42, 0.08, 8, 20, Math.PI), gold); h.position.set(s * 1.0, 2.0, 0); h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(h); }
  const star = mesh(G.ico(0.32, 0), toon(0xff5d7a, { emissive: 0xff2a50, ei: 0.8 })); star.position.set(0, 1.85, 0.85); g.add(star);
  const base = mesh(G.box(1.6, 0.4, 1.6), toon(0x5a2a10)); base.position.y = -0.2; g.add(base);
  return g;
}
export function buildGiftBox() {
  const g = new THREE.Group(); const box = mesh(G.box(1, 1, 1), toon(0x3bc4ff), { out: 0.03 }); box.position.y = 0.5; g.add(box);
  const rib = toon(0xff4f8b); [[0.2, 1.02, 1.02], [1.02, 1.02, 0.2]].forEach(s => { const r = mesh(G.box(...s), rib); r.position.y = 0.5; g.add(r); });
  for (const s of [-1, 1]) { const bow = mesh(G.torus(0.2, 0.07, 6, 14), rib); bow.position.set(s * 0.2, 1.1, 0); bow.rotation.y = Math.PI / 2; bow.rotation.x = s * 0.5; g.add(bow); }
  return g;
}
