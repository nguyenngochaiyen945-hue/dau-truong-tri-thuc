// Hệ thống hạt năng lượng, đạn phép, vòng phép thuật, tia sét, mưa vàng, pháo giấy, pháo hoa
import * as THREE from 'three';
import { glowTexture, sparkleTexture, runeCircleTexture, G, toon, rand } from './toon.js';
import { audioSettings } from '../audio.js';

const MAX = 6000;
export class Particles {
  constructor(scene, tex = glowTexture()) {
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 3); this.size = new Float32Array(MAX); this.alpha = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3); this.life = new Float32Array(MAX); this.maxLife = new Float32Array(MAX); this.grav = new Float32Array(MAX); this.drag = new Float32Array(MAX); this.size0 = new Float32Array(MAX);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 400 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/-mv.z; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t=texture2D(map, gl_PointCoord); gl_FragColor=vec4(vC*t.rgb, t.a*vA); }',
    });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    this.head = 0; this.count = 0;
  }
  emit(p, { color = 0xffffff, vel = [0, 0, 0], spread = 1, life = 1, size = 0.5, gravity = 0, drag = 0.98, jitter = 0 } = {}) {
    const i = this.head; this.head = (this.head + 1) % MAX; this.count = Math.min(MAX, this.count + 1);
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.pos[i * 3] = p.x + rand(-jitter, jitter); this.pos[i * 3 + 1] = p.y + rand(-jitter, jitter); this.pos[i * 3 + 2] = p.z + rand(-jitter, jitter);
    this.vel[i * 3] = vel[0] + rand(-spread, spread); this.vel[i * 3 + 1] = vel[1] + rand(-spread, spread); this.vel[i * 3 + 2] = vel[2] + rand(-spread, spread);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.life[i] = this.maxLife[i] = life * rand(0.7, 1.2); this.size0[i] = size * rand(0.6, 1.3); this.grav[i] = gravity; this.drag[i] = drag;
  }
  burst(p, n, opts) { for (let i = 0; i < n; i++) this.emit(p, opts); }
  update(dt) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.maxLife[i]);
      const d = Math.pow(this.drag[i], dt * 60);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.min(1, k * 2.5); this.size[i] = this.size0[i] * (0.4 + 0.6 * k);
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; this.geo.attributes.size.needsUpdate = true; this.geo.attributes.alpha.needsUpdate = true;
  }
}

// Các hiệu ứng có thời hạn, cập nhật mỗi khung hình
export class FX {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.p = new Particles(scene, glowTexture()); this.s = new Particles(scene, sparkleTexture());
    this.coinGeo = G.cyl(0.22, 0.22, 0.06, 16); this.coinMat = toon(0xffd36b, { emissive: 0x7a5200, ei: 0.5, rim: 0.9 });
    this.circleTex = { gold: runeCircleTexture('#ffd36b'), blue: runeCircleTexture('#7fe3ff'), pink: runeCircleTexture('#ff9cf0'), green: runeCircleTexture('#8dffb8'), red: runeCircleTexture('#ff7a50') };
  }
  add(obj, dur, fn, onEnd) { this.list.push({ obj, t: 0, dur, fn, onEnd }); if (obj) this.scene.add(obj); }
  update(dt) {
    this.p.update(dt); this.s.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i]; e.t += dt; const k = Math.min(1, e.t / e.dur);
      e.fn && e.fn(k, dt, e);
      if (k >= 1) { this.list.splice(i, 1); if (e.obj) { this.scene.remove(e.obj); e.obj.traverse?.(o => { if (o.geometry && !o.userData.keepGeo) o.geometry.dispose?.(); }); } e.onEnd && e.onEnd(); }
    }
  }
  // đạn phép bay theo đường cong từ a tới b
  projectile(a, b, { color = 0xffd36b, size = 0.9, dur = 0.55, arc = 1.5, trail = true, kind = 'orb', onHit } = {}) {
    const g = new THREE.Group();
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    spr.scale.setScalar(size); g.add(spr);
    if (kind === 'arrow') { const ar = new THREE.Mesh(G.cyl(0.03, 0.03, 0.9, 6), toon(0x8a5a2b)); ar.rotation.z = Math.PI / 2; g.add(ar); const tip = new THREE.Mesh(G.cone(0.08, 0.2, 6), toon(0xe0f0ff)); tip.rotation.z = -Math.PI / 2; tip.position.x = 0.5; g.add(tip); }
    const p0 = a.clone(), p1 = b.clone(); const mid = p0.clone().lerp(p1, 0.5); mid.y += arc;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1); const c = new THREE.Color(color); const tmp = new THREE.Vector3();
    this.add(g, dur, (k) => {
      curve.getPoint(k, g.position);
      if (kind === 'arrow') { curve.getTangent(k, tmp); g.rotation.z = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)); g.rotation.y = -Math.atan2(tmp.z, tmp.x); }
      if (trail) for (let i = 0; i < 3; i++) this.p.emit(g.position, { color: c, spread: 0.3, life: 0.4, size: size * 0.6 });
    }, () => { this.burst(p1, color, 26, 4); onHit && onHit(); });
  }
  burst(p, color = 0xffd36b, n = 30, speed = 4, size = 0.6) {
    this.p.burst(p, n, { color, spread: speed, life: 0.7, size, drag: 0.92 });
    this.s.burst(p, Math.ceil(n / 3), { color: 0xffffff, spread: speed * 0.8, life: 0.6, size: size * 0.9, drag: 0.92 });
  }
  // vệt chém hình lưỡi liềm
  slash(p, color = 0xbfe9ff, scale = 1.6, yaw = 0) {
    const geo = new THREE.RingGeometry(0.8, 1.15, 32, 1, -0.4, Math.PI * 0.9);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(p); m.rotation.y = yaw; m.rotation.x = 0.3; m.scale.setScalar(scale);
    this.add(m, 0.35, (k) => { m.material.opacity = 1 - k; m.scale.setScalar(scale * (0.7 + k * 0.6)); m.rotation.z = -k * 1.5; });
  }
  ring(p, color = 0xffd36b, maxR = 5, dur = 0.7, y = 0.06) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, y, p.z);
    this.add(m, dur, (k) => { m.scale.setScalar(0.3 + k * maxR); m.material.opacity = 1 - k; });
  }
  magicCircle(p, color = 'gold', size = 3, dur = 1.6) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.circleTex[color] || this.circleTex.gold, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, (p.y || 0) + 0.06, p.z);
    this.add(m, dur, (k) => { const a = k < 0.2 ? k / 0.2 : k > 0.75 ? (1 - k) / 0.25 : 1; m.material.opacity = a; m.scale.setScalar(size * (0.6 + 0.4 * Math.min(1, k * 4))); m.rotation.z = k * 3; });
  }
  pillar(p, color = 0xffd36b, h = 9, dur = 1.4, r = 0.9) {
    const geo = new THREE.CylinderGeometry(r, r, h, 24, 1, true); geo.translate(0, h / 2, 0);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) }, o: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 c; uniform float o; varying vec2 vU; void main(){ gl_FragColor=vec4(c, (1.0-vU.y)*o*0.85); }',
    }));
    m.position.set(p.x, p.y || 0, p.z);
    this.add(m, dur, (k) => { m.material.uniforms.o.value = Math.sin(k * Math.PI); m.scale.set(1 - k * 0.5, Math.min(1, k * 5), 1 - k * 0.5); for (let i = 0; i < 3; i++) this.s.emit({ x: p.x + rand(-r, r), y: (p.y || 0) + rand(0, 1), z: p.z + rand(-r, r) }, { color, vel: [0, rand(3, 7), 0], spread: 0.2, life: 1, size: 0.4 }); });
  }
  lightning(from, to, color = 0xbfe6ff) {
    if (audioSettings.calm) return this.burst(to, color, 50, 6, 0.8); // chế độ dịu mắt: thay tia sét chớp bằng chùm hạt nhẹ
    const pts = []; const n = 12;
    for (let i = 0; i <= n; i++) { const k = i / n; const v = from.clone().lerp(to, k); if (i > 0 && i < n) { v.x += rand(-0.6, 0.6); v.z += rand(-0.4, 0.4); } pts.push(v); }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.08, 6), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.3, 6), new THREE.MeshBasicMaterial({ color: 0x6fa8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.add(glow);
    this.add(m, 0.45, (k) => { m.material.opacity = (1 - k) * (Math.random() > 0.3 ? 1 : 0.3); glow.material.opacity = 0.35 * (1 - k); });
    this.burst(to, color, 30, 6);
  }
  shockwave(p, color = 0xffb35c) { this.ring(p, color, 8, 0.8); this.ring(p, 0xffffff, 5, 0.5); this.p.burst({ x: p.x, y: 0.3, z: p.z }, 50, { color: 0x9a8270, spread: 3, vel: [0, 2.5, 0], life: 0.9, size: 0.9, gravity: 4 }); }
  heal(p, n = 30) { for (let i = 0; i < n; i++) this.s.emit({ x: p.x + rand(-0.8, 0.8), y: p.y + rand(0, 0.5), z: p.z + rand(-0.8, 0.8) }, { color: i % 2 ? 0x8dffb8 : 0xfff3a0, vel: [0, rand(1.5, 3.5), 0], spread: 0.2, life: 1.3, size: 0.45, drag: 0.99 }); }
  fire(p, dir, n = 6, color = 0xff7a2a) { for (let i = 0; i < n; i++) this.p.emit(p, { color: Math.random() > 0.5 ? color : 0xffd36b, vel: [dir.x, dir.y, dir.z], spread: 1.2, life: 0.7, size: 1.1, drag: 0.96 }); }
  coins(center, n = 40, area = 8, onLand) {
    const mesh = new THREE.InstancedMesh(this.coinGeo, this.coinMat, n); mesh.userData.keepGeo = true; mesh.castShadow = true;
    const data = [...Array(n)].map(() => ({ x: center.x + rand(-area, area), z: center.z + rand(-area / 2, area / 2), y: rand(8, 16), vy: 0, r: rand(0, 6), bounce: 0 }));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    this.add(mesh, 3.2, (k, dt) => {
      data.forEach((d, i) => {
        d.vy -= 18 * dt; d.y += d.vy * dt; d.r += dt * 8;
        if (d.y < 0.12) { d.y = 0.12; if (d.bounce < 2) { d.vy = Math.abs(d.vy) * 0.4; d.bounce++; if (d.bounce === 1) { this.s.emit({ x: d.x, y: 0.3, z: d.z }, { color: 0xffe28a, spread: 1, life: 0.4, size: 0.5 }); onLand && i % 6 === 0 && onLand(); } } else d.vy = 0; }
        e.set(d.r, d.r * 0.5, 0); q.setFromEuler(e); s.setScalar(k > 0.85 ? (1 - k) / 0.15 : 1); m4.compose(v.set(d.x, d.y, d.z), q, s); mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  confetti(center, n = 300, area = 14, dur = 6) {
    const geo = new THREE.PlaneGeometry(0.18, 0.3);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    const cols = [0xff4f8b, 0xffd36b, 0x3bc4ff, 0x6dff8a, 0xb27cff, 0xff8a3d].map(c => new THREE.Color(c));
    const data = [...Array(n)].map((_, i) => { mesh.setColorAt(i, cols[i % cols.length]); return { x: center.x + rand(-area, area), y: rand(6, 20), z: center.z + rand(-area / 2, area / 2), r: rand(0, 6), sp: rand(1.2, 2.6), sw: rand(0, 6) }; });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    this.add(mesh, dur, (k, dt) => {
      data.forEach((d, i) => { d.y -= d.sp * dt; d.r += dt * 5; if (d.y < 0) d.y = 20; e.set(d.r, d.r * 0.7, d.r * 0.3); q.setFromEuler(e); m4.compose(v.set(d.x + Math.sin(d.r + d.sw) * 0.4, d.y, d.z), q, s); mesh.setMatrixAt(i, m4); });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  firework(p) {
    const col = [0xff4f8b, 0xffd36b, 0x3bc4ff, 0x6dff8a, 0xb27cff][Math.floor(Math.random() * 5)];
    const start = { x: p.x, y: 0, z: p.z }; const g = new THREE.Object3D(); g.position.set(start.x, start.y, start.z);
    this.add(g, 0.9, (k) => { g.position.y = p.y * (1 - Math.pow(1 - k, 2)); this.p.emit(g.position, { color: 0xffe28a, spread: 0.1, life: 0.4, size: 0.4 }); }, () => {
      for (let i = 0; i < 70; i++) { const a = rand(0, Math.PI * 2), b = rand(-1, 1); const sp = rand(4, 6); this.s.emit(g.position, { color: col, vel: [Math.cos(a) * Math.sqrt(1 - b * b) * sp, b * sp, Math.sin(a) * Math.sqrt(1 - b * b) * sp], spread: 0.2, life: 1.4, size: 0.55, gravity: 2, drag: 0.97 }); }
    });
  }
  // luồng hạt liên tục (lửa đuốc, đom đóm...)
  emitter(fn, dur = 9999) { const o = { stop: false }; this.add(null, dur, (k, dt, e) => { if (o.stop) e.t = e.dur; fn(dt); }); return o; }
}
