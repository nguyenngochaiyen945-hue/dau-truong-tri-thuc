// Bối cảnh: quảng trường vương quốc, làng cổ tích, rừng phép thuật, hang động, đấu trường núi lửa trước lâu đài
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, mesh, G, canvasTex, skyMaterial, glowTexture, rand } from './toon.js';

// gộp các vật thể tĩnh theo vật liệu để giảm số lần vẽ
function bake(group) {
  group.updateMatrixWorld(true);
  const buckets = new Map(); const remove = [];
  group.traverse(o => {
    if (o.userData.dyn) return;
    let p = o.parent; while (p && p !== group) { if (p.userData.dyn) return; p = p.parent; }
    if (!o.isMesh || o.isInstancedMesh || o.userData.keep) return;
    const key = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld); if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, rec: o.receiveShadow, geos: [] });
    buckets.get(key).geos.push(g); remove.push(o);
  });
  remove.forEach(o => o.parent.remove(o));
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false); if (!merged) continue;
    const m = new THREE.Mesh(merged, b.mat); m.castShadow = b.cast; m.receiveShadow = b.rec; group.add(m);
  }
}

function groundTex(kind) {
  return canvasTex(512, 512, (g, w) => {
    if (kind === 'stone') {
      g.fillStyle = '#b9a98f'; g.fillRect(0, 0, w, w);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = y % 2 ? 32 : 0; const v = 170 + Math.random() * 40; g.fillStyle = `rgb(${v},${v - 12},${v - 30})`; g.beginPath(); g.roundRect(x * 64 + o + 3, y * 64 + 3, 58, 58, 10); g.fill(); }
    } else if (kind === 'rock') {
      g.fillStyle = '#4a3f5c'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 400; i++) { const v = 50 + Math.random() * 40; g.fillStyle = `rgba(${v + 20},${v},${v + 40},.5)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, rand(4, 22), 0, 7); g.fill(); }
    } else if (kind === 'lava') {
      g.fillStyle = '#3a2420'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 300; i++) { const v = 40 + Math.random() * 40; g.fillStyle = `rgba(${v + 30},${v},${v - 10},.6)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, rand(6, 26), 0, 7); g.fill(); }
      g.strokeStyle = '#ff7a20'; g.lineWidth = 4; g.shadowColor = '#ffb020'; g.shadowBlur = 12;
      for (let i = 0; i < 9; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * w; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rand(-50, 50); y += rand(-50, 50); g.lineTo(x, y); } g.stroke(); }
    } else {
      const base = kind === 'forest' ? [46, 120, 80] : [96, 178, 74];
      g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 2500; i++) { const d = rand(-30, 30); g.fillStyle = `rgba(${base[0] + d},${base[1] + d},${base[2] + d / 2},.5)`; g.fillRect(Math.random() * w, Math.random() * w, 3, rand(4, 9)); }
      for (let i = 0; i < 40; i++) { g.fillStyle = ['#fff6a0', '#ffb3d9', '#ffffff', '#c9b3ff'][i % 4]; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, 3, 0, 7); g.fill(); }
    }
  }, { repeat: [10, 10] });
}

// ---------- đạo cụ ----------
function tree(g, x, z, s = 1, kind = 'round', leaf = 0x58c15a) {
  const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); g.add(t);
  t.add(mesh(G.cyl(0.22, 0.35, 2.0, 8), toon(0x8a5a33))); t.children[0].position.y = 1;
  if (kind === 'pine') { for (let i = 0; i < 3; i++) { const c = mesh(G.cone(1.5 - i * 0.35, 1.6, 9), toon(0x2f8f5a)); c.position.y = 2 + i * 0.9; t.add(c); } }
  else if (kind === 'magic') {
    t.children[0].scale.set(1.3, 1.4, 1.3);
    const cols = [0x7b5cff, 0x46d6c8, 0xc86bff];
    for (let i = 0; i < 4; i++) { const c = mesh(G.ico(1.2 - i * 0.12, 1), toon(cols[i % 3], { emissive: cols[i % 3], ei: 0.15 })); c.position.set(rand(-0.7, 0.7), 3 + i * 0.55, rand(-0.7, 0.7)); t.add(c); }
  } else { for (let i = 0; i < 3; i++) { const c = mesh(G.ico(1.15 - i * 0.15, 1), toon(leaf)); c.position.set(rand(-0.6, 0.6), 2.4 + i * 0.6, rand(-0.6, 0.6)); t.add(c); } }
  return t;
}
function house(g, x, z, rot = 0, s = 1, wall = 0xfff0d6, roof = 0xd9534f) {
  const h = new THREE.Group(); h.position.set(x, 0, z); h.rotation.y = rot; h.scale.setScalar(s); g.add(h);
  const w = mesh(G.box(3, 2.4, 2.6), toon(wall), { receive: true }); w.position.y = 1.2; h.add(w);
  const beamM = toon(0x7a4a2a); [[-1.45, 0], [1.45, 0]].forEach(([bx]) => { const b = mesh(G.box(0.15, 2.4, 2.65), beamM); b.position.set(bx, 1.2, 0); h.add(b); });
  const rf = mesh(new THREE.CylinderGeometry(0.01, 2.2, 1.8, 4, 1), toon(roof)); rf.rotation.y = Math.PI / 4; rf.scale.set(1.15, 1, 1); rf.position.y = 3.3; h.add(rf);
  const ch = mesh(G.box(0.45, 1, 0.45), toon(0x9a8b7a)); ch.position.set(0.8, 3.6, -0.4); h.add(ch);
  const door = mesh(G.box(0.8, 1.3, 0.1), toon(0x8a5a33)); door.position.set(0, 0.65, 1.32); h.add(door);
  const winM = toon(0xffe27a, { emissive: 0xffb020, ei: 0.6 });
  [-0.95, 0.95].forEach(wx => { const wi = mesh(G.box(0.55, 0.55, 0.08), winM, { cast: false }); wi.position.set(wx, 1.5, 1.32); h.add(wi); });
  return h;
}
function fence(g, x1, z1, x2, z2) {
  const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 1.2); const m = toon(0xb07a45);
  for (let i = 0; i <= n; i++) { const p = mesh(G.box(0.18, 0.9, 0.18), m); p.position.set(x1 + (x2 - x1) * i / n, 0.45, z1 + (z2 - z1) * i / n); g.add(p); }
  const len = Math.hypot(x2 - x1, z2 - z1); const r = mesh(G.box(len, 0.12, 0.1), m); r.position.set((x1 + x2) / 2, 0.65, (z1 + z2) / 2); r.rotation.y = -Math.atan2(z2 - z1, x2 - x1); g.add(r);
}
function rock(g, x, z, s = 1, col = 0x8f8aa0) { const r = mesh(G.dodeca(1, 0), toon(col), { receive: true }); r.position.set(x, s * 0.4, z); r.scale.set(s * rand(0.8, 1.3), s * rand(0.6, 1), s * rand(0.8, 1.2)); r.rotation.set(rand(0, 3), rand(0, 3), 0); g.add(r); return r; }
function crystal(g, x, z, s = 1, col = 0x6ff3ff) { const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c); for (let i = 0; i < 4; i++) { const m = mesh(new THREE.OctahedronGeometry(0.5, 0), toon(col, { emissive: col, ei: 0.9 }), { cast: false }); m.scale.set(0.5, 1.6 + rand(0, 1), 0.5); m.scale.multiplyScalar(s); m.position.set(rand(-0.5, 0.5) * s, 0.6 * s, rand(-0.5, 0.5) * s); m.rotation.set(rand(-0.4, 0.4), rand(0, 3), rand(-0.4, 0.4)); c.add(m); } return c; }
function tower(g, x, z, h = 8, r = 1.4, roof = 0x5b4bd6, wall = 0xe8e0f0) {
  const t = new THREE.Group(); t.position.set(x, 0, z); g.add(t);
  const w = mesh(G.cyl(r, r * 1.1, h, 16), toon(wall)); w.position.y = h / 2; t.add(w);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const b = mesh(G.box(0.4, 0.5, 0.4), toon(wall)); b.position.set(Math.cos(a) * r, h + 0.25, Math.sin(a) * r); t.add(b); }
  const c = mesh(G.cone(r * 1.3, h * 0.45, 16), toon(roof)); c.position.y = h + h * 0.225 + 0.4; t.add(c);
  const winM = toon(0xffe27a, { emissive: 0xffb020, ei: 0.8 });
  for (let i = 0; i < 3; i++) { const wi = mesh(G.box(0.35, 0.6, 0.1), winM, { cast: false }); wi.position.set(0, h * (0.35 + i * 0.2), r * 1.02); t.add(wi); }
  const flag = mesh(new THREE.PlaneGeometry(1.0, 0.6), toon(0xff4f6a, { side: THREE.DoubleSide })); flag.position.set(0.5, h + h * 0.45 + 1.0, 0); t.add(flag);
  const pole = mesh(G.cyl(0.04, 0.04, 1.4), toon(0xffd36b)); pole.position.set(0, h + h * 0.45 + 0.8, 0); t.add(pole);
  return t;
}
function castle(g, x, z, s = 1, lit = true) {
  const c = new THREE.Group(); c.position.set(x, 0, z); c.scale.setScalar(s); g.add(c);
  const wall = 0xe3dcef;
  const keep = mesh(G.box(7, 7, 4), toon(wall)); keep.position.y = 3.5; c.add(keep);
  for (let i = 0; i < 8; i++) { const b = mesh(G.box(0.6, 0.7, 0.6), toon(wall)); b.position.set(-3.2 + i * 0.92, 7.3, 2); c.add(b); }
  const gate = mesh(G.cyl(1.3, 1.3, 0.3, 20, 1, false, 0, Math.PI), toon(0x5a3620)); gate.rotation.x = Math.PI / 2; gate.rotation.z = Math.PI / 2; gate.rotation.y = Math.PI / 2; gate.position.set(0, 1.6, 2.05); c.add(gate);
  const gateB = mesh(G.box(2.6, 1.6, 0.3), toon(0x5a3620)); gateB.position.set(0, 0.8, 2.05); c.add(gateB);
  tower(c, -4.2, 0.5, 10, 1.6); tower(c, 4.2, 0.5, 10, 1.6); tower(c, 0, -1, 14, 1.8, 0x7b5cff);
  tower(c, -7, -1.5, 7, 1.2, 0x5b4bd6); tower(c, 7, -1.5, 7, 1.2, 0x5b4bd6);
  if (!lit) c.traverse(o => { if (o.material?.emissive) o.material = toon(0x404060); });
  return c;
}
function lamp(g, x, z) { const l = new THREE.Group(); l.position.set(x, 0, z); g.add(l); const p = mesh(G.cyl(0.08, 0.12, 3), toon(0x3a3550)); p.position.y = 1.5; l.add(p); const h = mesh(G.box(0.45, 0.55, 0.45), toon(0xffe9a0, { emissive: 0xffc040, ei: 1 }), { cast: false }); h.position.y = 3.1; l.add(h); const cap = mesh(G.cone(0.42, 0.35, 4), toon(0x3a3550)); cap.position.y = 3.55; cap.rotation.y = Math.PI / 4; l.add(cap); return l; }
function flowers(g, n, area, cols = [0xffffff, 0xffb3d9, 0xfff6a0, 0xc9b3ff, 0xff7a7a]) {
  const geo = G.sphere(0.12, 6, 4); const mats = cols.map(c => toon(c));
  mats.forEach((m, mi) => { const im = new THREE.InstancedMesh(geo, m, Math.ceil(n / mats.length)); const m4 = new THREE.Matrix4(); for (let i = 0; i < im.count; i++) { const [x, z] = area(); m4.makeTranslation(x, 0.12, z); im.setMatrixAt(i, m4); } g.add(im); });
}
function grassTufts(g, n, area, col = 0x4fae4a) {
  const geo = G.cone(0.12, 0.5, 4); const im = new THREE.InstancedMesh(geo, toon(col), n); const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler();
  for (let i = 0; i < n; i++) { const [x, z] = area(); e.set(rand(-0.3, 0.3), 0, rand(-0.3, 0.3)); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, 0.2, z), q, new THREE.Vector3(1, rand(0.6, 1.4), 1)); im.setMatrixAt(i, m4); }
  g.add(im);
}
const ring = (rMin, rMax, excludeFront = true) => () => { for (;;) { const a = rand(0, Math.PI * 2), r = rand(rMin, rMax); const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!excludeFront || z < 2 || Math.abs(x) > 12) return [x, z]; } };
function clouds(g, n, y = 22, col = 0xffffff) {
  for (let i = 0; i < n; i++) { const c = new THREE.Group(); c.position.set(rand(-60, 60), y + rand(-4, 6), rand(-70, -35)); g.add(c); for (let k = 0; k < 5; k++) { const s = mesh(G.sphere(rand(2, 3.5), 12, 8), toon(col, { rim: 0.2 }), { cast: false }); s.position.set(k * 2.4 - 5, rand(-0.5, 1), rand(-1, 1)); s.scale.y = 0.7; c.add(s); } }
}
function torch(world, fx, x, z, h = 2.2) {
  const t = new THREE.Group(); t.position.set(x, 0, z); world.group.add(t);
  const p = mesh(G.cyl(0.1, 0.14, h), toon(0x5a3620)); p.position.y = h / 2; t.add(p);
  const bowl = mesh(G.cyl(0.35, 0.18, 0.35, 10), toon(0x3a3550)); bowl.position.y = h + 0.1; t.add(bowl);
  const light = new THREE.PointLight(0xff9a40, 6, 9, 1.6); light.position.set(x, h + 0.8, z); world.group.add(light); world.flicker.push(light);
  const pos = { x, y: h + 0.35, z };
  world.emitters.push(() => { if (Math.random() < 0.7) fx.p.emit(pos, { color: Math.random() > 0.4 ? 0xff7a2a : 0xffd36b, vel: [0, 2.2, 0], spread: 0.25, life: 0.6, size: 0.7, drag: 0.97, jitter: 0.12 }); });
}

// ---------- dựng từng bối cảnh ----------
export function buildWorld(name, fx, { quality = 'high' } = {}) {
  const w = { name, group: new THREE.Group(), updates: [], emitters: [], flicker: [], cam: { pos: [0, 7.5, 17], look: [0, 2.2, 0] }, fog: null, sky: null };
  const g = w.group; const lo = quality === 'low';
  const groundMat = (kind) => { const m = toon(0xffffff); const mm = m.clone(); mm.map = groundTex(kind); mm.onBeforeCompile = m.onBeforeCompile; return mm; };
  const ground = (kind, r = 70) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), groundMat(kind)); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.userData.keep = true; g.add(m); return m; };
  const sky = (a, b, c) => { const s = new THREE.Mesh(G.sphere(150, 32, 16), skyMaterial(a, b, c)); s.userData.keep = true; g.add(s); };

  if (name === 'plaza' || name === 'victory') {
    sky(0x4fa8ff, 0xffd9a8, 0x9ad0ff); w.fog = [0xcfe4ff, 40, 140]; w.light = { sun: 0xfff1d6, sunI: 2.6, amb: 0xbcd4ff, ambI: 1.1, dir: [10, 18, 8] };
    ground('grass');
    const plaza = mesh(G.cyl(13, 13.2, 0.25, 48), groundMat('stone'), { receive: true, cast: false }); plaza.material.map.repeat.set(4, 4); plaza.position.y = 0.12; g.add(plaza);
    // đài phun nước
    const f = new THREE.Group(); f.position.set(0, 0, -5); g.add(f);
    const b1 = mesh(G.cyl(2.6, 2.8, 0.7, 32), toon(0xd8cfc0)); b1.position.y = 0.6; f.add(b1);
    const water = mesh(G.cyl(2.35, 2.35, 0.1, 32), toon(0x5fc8ff, { emissive: 0x1a6aa8, ei: 0.3, opacity: 0.85 }), { cast: false }); water.position.y = 0.92; water.userData.keep = true; f.add(water);
    const col = mesh(G.cyl(0.35, 0.5, 2.2, 16), toon(0xd8cfc0)); col.position.y = 1.8; f.add(col);
    const b2 = mesh(G.cyl(1.2, 0.6, 0.4, 24), toon(0xd8cfc0)); b2.position.y = 2.9; f.add(b2);
    const star = mesh(G.ico(0.4, 0), toon(0xffd36b, { emissive: 0xffb020, ei: 0.8 }), { cast: false }); star.position.y = 3.6; star.userData.keep = true; f.add(star);
    w.updates.push((dt, t) => { star.rotation.y = t; star.position.y = 3.6 + Math.sin(t * 2) * 0.1; });
    w.emitters.push(() => { fx.p.emit({ x: 0, y: 3.2, z: -5 }, { color: 0x9fe4ff, vel: [0, 3.5, 0], spread: 1.1, life: 0.9, size: 0.45, gravity: 7, drag: 0.99 }); });
    castle(g, 0, -34, 1.5, true);
    [[-17, -8, 0.6], [17, -8, -0.6], [-21, 2, 1.2], [21, 2, -1.2], [-15, -18, 0.3], [15, -18, -0.3]].forEach(([x, z, r], i) => house(g, x, z, r, 1.2, [0xfff0d6, 0xffe2c4, 0xf4f0ff][i % 3], [0xd9534f, 0x5b7bd6, 0xe39b2f][i % 3]));
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; if (Math.sin(a) > 0.5) continue; lamp(g, Math.cos(a) * 12, Math.sin(a) * 12); }
    for (let i = 0; i < 26; i++) { const [x, z] = ring(24, 55)(); tree(g, x, z, rand(1, 1.6), i % 4 ? 'round' : 'pine'); }
    // dây cờ
    const cols = [0xff4f8b, 0xffd36b, 0x3bc4ff, 0x6dff8a, 0xb27cff];
    for (let s of [-1, 1]) for (let i = 0; i < 9; i++) { const fl = mesh(G.cone(0.35, 0.7, 3), toon(cols[i % 5]), { cast: false }); fl.rotation.x = Math.PI; fl.position.set(s * (4 + i * 0.9), 5.4 - Math.sin(i / 8 * Math.PI) * 0.8, -9); g.add(fl); }
    flowers(g, lo ? 60 : 180, ring(14, 30)); grassTufts(g, lo ? 150 : 500, ring(13.5, 40));
    clouds(g, 8);
    w.cam = { pos: [0, 8, 19], look: [0, 2, -1] };
  } else if (name === 'village') {
    sky(0x5cb8ff, 0xfff0c8, 0xa8e0ff); w.fog = [0xd8f0ff, 35, 120]; w.light = { sun: 0xfff1d6, sunI: 2.7, amb: 0xc8e0ff, ambI: 1.1, dir: [12, 18, 6] };
    ground('grass');
    const path = mesh(new THREE.PlaneGeometry(6, 80), toon(0xd9b77e), { cast: false, receive: true }); path.rotation.x = -Math.PI / 2; path.rotation.z = 0.5; path.position.y = 0.02; g.add(path);
    [[-14, -10, 0.4], [-8, -16, 0.1], [9, -15, -0.2], [16, -9, -0.5], [-20, 0, 1.3], [22, -2, -1.2]].forEach(([x, z, r], i) => house(g, x, z, r, 1.1, [0xfff0d6, 0xffe2c4, 0xf4f0ff][i % 3], [0xd9534f, 0x5b7bd6, 0xe39b2f, 0x45a86b][i % 4]));
    // cối xay gió
    const wm = new THREE.Group(); wm.position.set(-24, 0, -22); g.add(wm);
    const tw = mesh(G.cyl(1.2, 2, 8, 12), toon(0xf4e6cc)); tw.position.y = 4; wm.add(tw); const rf = mesh(G.cone(1.7, 2, 12), toon(0xc0453a)); rf.position.y = 9; wm.add(rf);
    const blades = new THREE.Group(); blades.position.set(0, 7.5, 1.6); blades.userData.dyn = true; wm.add(blades);
    for (let i = 0; i < 4; i++) { const b = mesh(G.box(0.6, 4.2, 0.1), toon(0xfff6e6)); b.position.y = 2.1; const p = new THREE.Group(); p.rotation.z = i * Math.PI / 2; p.add(b); blades.add(p); }
    w.updates.push((dt) => { blades.rotation.z += dt * 0.8; });
    fence(g, -10, 6, -4, 9); fence(g, 4, 9, 11, 6);
    for (let i = 0; i < 30; i++) { const [x, z] = ring(20, 55)(); tree(g, x, z, rand(1, 1.7), i % 3 ? 'round' : 'pine', [0x58c15a, 0x7ccf5a, 0x3fae6a][i % 3]); }
    for (let i = 0; i < 6; i++) { const hay = mesh(G.cyl(0.8, 0.8, 1.2, 14), toon(0xf2cf5b)); hay.rotation.z = Math.PI / 2; hay.position.set(rand(-25, 25), 0.8, rand(-30, -18)); g.add(hay); }
    flowers(g, lo ? 80 : 250, ring(10, 35)); grassTufts(g, lo ? 200 : 700, ring(10, 45));
    clouds(g, 9);
  } else if (name === 'forest') {
    sky(0x1a1450, 0x5a3aa0, 0x2a1a60); w.fog = [0x3a2a78, 18, 70]; w.light = { sun: 0xbfa8ff, sunI: 1.7, amb: 0x8a7aff, ambI: 1.0, dir: [-8, 16, 6] };
    ground('forest');
    for (let i = 0; i < 34; i++) { const [x, z] = ring(13, 45)(); tree(g, x, z, rand(1.2, 2.2), i % 3 ? 'magic' : 'pine'); }
    const mushCols = [0xff5a8a, 0x5ad8ff, 0xffd36b];
    for (let i = 0; i < 26; i++) {
      const [x, z] = ring(10, 30)(); const s = rand(0.4, 1.2); const m = new THREE.Group(); m.position.set(x, 0, z); m.scale.setScalar(s); g.add(m);
      const st = mesh(G.cyl(0.2, 0.28, 0.9, 8), toon(0xfff0d8)); st.position.y = 0.45; m.add(st);
      const c = mushCols[i % 3]; const cap = mesh(G.sphere(0.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(c, { emissive: c, ei: 0.7 }), { cast: false }); cap.position.y = 0.85; m.add(cap);
    }
    for (let i = 0; i < 12; i++) { const [x, z] = ring(12, 28)(); crystal(g, x, z, rand(0.6, 1.4), [0x6ff3ff, 0xc86bff, 0x8dffb8][i % 3]); }
    for (let i = 0; i < 18; i++) { const [x, z] = ring(10, 30)(); rock(g, x, z, rand(0.5, 1.4), 0x5a4f7a); }
    grassTufts(g, lo ? 200 : 600, ring(9, 40), 0x2f8f6a);
    // đom đóm
    w.emitters.push(() => { if (Math.random() < (lo ? 0.3 : 0.8)) fx.s.emit({ x: rand(-20, 20), y: rand(0.5, 6), z: rand(-18, 6) }, { color: [0xc8ff6a, 0x7fffe0, 0xffe27a][Math.floor(rand(0, 3))], vel: [0, 0.3, 0], spread: 0.4, life: 3, size: 0.35, drag: 0.995 }); });
    const glow = new THREE.PointLight(0x9a6aff, 20, 30, 1.5); glow.position.set(0, 6, -6); g.add(glow);
  } else if (name === 'cave') {
    sky(0x120a20, 0x1c1030, 0x0a0614); w.fog = [0x160c28, 14, 55]; w.light = { sun: 0x9fb8ff, sunI: 1.1, amb: 0x6a5aa8, ambI: 0.9, dir: [4, 18, 10] };
    ground('rock');
    for (let i = 0; i < 46; i++) { const a = rand(Math.PI * 0.95, Math.PI * 2.05); const r = rand(16, 28); rock(g, Math.cos(a) * r, Math.sin(a) * r, rand(2, 5), [0x4a3f5c, 0x5a4f6a, 0x3d3450][i % 3]); }
    for (let i = 0; i < 20; i++) { const s = mesh(G.cone(rand(0.4, 1), rand(1.5, 4), 7), toon(0x5a4f6a)); const [x, z] = ring(10, 26)(); s.position.set(x, s.geometry.parameters.height / 2, z); g.add(s); }
    for (let i = 0; i < 14; i++) { const st = mesh(G.cone(rand(0.4, 1.2), rand(2, 5), 7), toon(0x4a3f5c)); st.rotation.x = Math.PI; st.position.set(rand(-25, 25), 16, rand(-25, -5)); g.add(st); }
    for (let i = 0; i < 16; i++) { const [x, z] = ring(9, 24)(); crystal(g, x, z, rand(0.7, 1.8), [0x6ff3ff, 0xc86bff, 0x5affc0][i % 3]); }
    // cánh cửa bí mật có các ô cổ ngữ phát sáng theo tiến độ
    const door = new THREE.Group(); door.position.set(0, 0, -12); g.add(door);
    const arch = mesh(G.torus(5.2, 1.1, 10, 32, Math.PI), toon(0x6a5f80)); arch.position.y = 4; door.add(arch);
    for (const s of [-1, 1]) { const col = mesh(G.box(2.2, 4.2, 2.2), toon(0x6a5f80)); col.position.set(s * 5.2, 2.1, 0); door.add(col); }
    const slab = new THREE.Group(); slab.userData.dyn = true; door.add(slab); w.doorSlab = slab;
    const disc = mesh(G.cyl(4.3, 4.3, 0.6, 40), toon(0x7d7296)); disc.rotation.x = Math.PI / 2; disc.position.y = 4.1; slab.add(disc);
    const sq = mesh(G.box(8.6, 4.2, 0.6), toon(0x7d7296)); sq.position.y = 2.1; slab.add(sq);
    w.doorRunes = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const m = new THREE.Mesh(G.ico(0.42, 0), toon(0x332a48, { unique: true, emissive: 0x000000 })); m.scale.z = 0.3; m.position.set(Math.cos(a) * 2.9, 4.1 + Math.sin(a) * 2.9, 0.4); slab.add(m); w.doorRunes.push(m); }
    const core = new THREE.Mesh(G.ico(0.9, 1), toon(0x332a48, { unique: true })); core.position.set(0, 4.1, 0.45); core.scale.z = 0.4; slab.add(core); w.doorCore = core;
    torch(w, fx, -7.5, -10); torch(w, fx, 7.5, -10); torch(w, fx, -12, 2); torch(w, fx, 12, 2);
    w.emitters.push(() => { if (Math.random() < 0.3) fx.p.emit({ x: rand(-20, 20), y: rand(0, 8), z: rand(-15, 5) }, { color: 0x6ff3ff, vel: [0, 0.2, 0], spread: 0.1, life: 3, size: 0.25 }); });
    w.cam = { pos: [0, 7, 17], look: [0, 2.6, -2] };
  } else if (name === 'arena') {
    sky(0x2a0820, 0xd2452a, 0x3a1020); w.fog = [0x5a1a2a, 30, 120]; w.light = { sun: 0xffc8a0, sunI: 2.2, amb: 0xff8a7a, ambI: 0.9, dir: [-10, 20, 10] };
    ground('lava');
    const floor = mesh(G.cyl(16, 16.5, 0.4, 48), groundMat('stone'), { receive: true, cast: false }); floor.material.map.repeat.set(5, 5); floor.position.y = 0.2; g.add(floor);
    // tường đấu trường hình vòng cung
    for (let i = 0; i < 22; i++) {
      const a = Math.PI * 0.95 + i / 21 * Math.PI * 1.1; const r = 22;
      const p = mesh(G.box(3.2, 7, 2), toon(0x8a6a6a)); p.position.set(Math.cos(a) * r, 3.5, Math.sin(a) * r); p.rotation.y = -a + Math.PI / 2; g.add(p);
      const arch = mesh(G.box(2, 3, 2.2), toon(0x3a1a1a)); arch.position.set(Math.cos(a) * r, 1.5, Math.sin(a) * r); arch.rotation.y = -a + Math.PI / 2; g.add(arch);
      const bn = mesh(new THREE.PlaneGeometry(1.4, 3), toon([0xb3261e, 0x5b2bb5][i % 2], { side: THREE.DoubleSide }), { cast: false }); bn.position.set(Math.cos(a) * (r - 1.05), 5, Math.sin(a) * (r - 1.05)); bn.rotation.y = -a - Math.PI / 2; g.add(bn);
    }
    for (const [x, z] of [[-13, -6], [13, -6], [-15, 4], [15, 4]]) { const col = mesh(G.cyl(0.9, 1.1, 6, 12), toon(0x9a7a7a)); col.position.set(x, 3, z); g.add(col); torch(w, fx, x, z, 6.2); }
    // núi lửa phía xa
    const vol = mesh(G.cone(30, 34, 24), toon(0x4a2a2a)); vol.position.set(26, 15, -75); g.add(vol);
    const crater = mesh(G.cyl(4.2, 4.2, 0.6, 20), toon(0xff7a20, { emissive: 0xff4a00, ei: 1.5 }), { cast: false }); crater.position.set(26, 31.8, -75); g.add(crater);
    w.emitters.push(() => {
      if (Math.random() < 0.6) fx.p.emit({ x: 26, y: 33, z: -75 }, { color: 0x6a4a5a, vel: [rand(1, 3), 5, 0], spread: 1, life: 4, size: 9, drag: 0.995 });
      if (Math.random() < 0.3) fx.p.emit({ x: 26, y: 33, z: -75 }, { color: 0xff6a20, vel: [rand(-3, 3), 10, rand(-2, 2)], spread: 2, life: 1.6, size: 3, gravity: 9 });
      if (Math.random() < 0.4) fx.p.emit({ x: rand(-30, 30), y: 0.3, z: rand(-30, 10) }, { color: 0xff8a2a, vel: [0, 2, 0], spread: 0.4, life: 1.4, size: 0.5 });
    });
    castle(g, -36, -62, 1.4, false);
    for (let i = 0; i < 18; i++) { const [x, z] = ring(26, 45)(); rock(g, x, z, rand(1.5, 3.5), 0x3a2a30); }
    w.cam = { pos: [-1, 8.5, 21], look: [2, 3.5, -1] };
  }
  bake(g);
  w.update = (dt, t) => {
    w.updates.forEach(f => f(dt, t)); w.emitters.forEach(f => f(dt));
    w.flicker.forEach((l, i) => { l.intensity = 5 + Math.sin(t * 13 + i) * 0.8 + Math.random() * 0.8; });
  };
  return w;
}
export { tree, house, castle };
