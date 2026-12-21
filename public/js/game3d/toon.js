// Vật liệu hoạt hình (toon shading), viền, kết cấu sinh bằng canvas và các hàm hình học dùng chung
import * as THREE from 'three';

let gradient = null;
export function gradientMap() {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter; gradient.needsUpdate = true;
  return gradient;
}
const matCache = new Map();
// vật liệu toon có ánh viền (rim light) giúp nhân vật nổi khối
export function toon(color, opts = {}) {
  const key = JSON.stringify([color, opts]);
  if (!opts.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...(opts.emissive ? { emissive: opts.emissive, emissiveIntensity: opts.ei ?? 1 } : {}), transparent: !!opts.opacity, opacity: opts.opacity ?? 1 });
  if (opts.side) m.side = opts.side;
  const rim = opts.rim ?? 0.35;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimStrength = { value: rim };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float rimStrength;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float rimF = 1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0);
        gl_FragColor.rgb += vec3(1.0, 0.95, 0.85) * smoothstep(0.55, 1.0, rimF) * rimStrength;`);
  };
  m.customProgramCacheKey = () => 'rim' + rim;
  if (!opts.unique) matCache.set(key, m);
  return m;
}
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1a0d2e, side: THREE.BackSide });
export function outline(mesh, thickness = 0.045) {
  const o = new THREE.Mesh(mesh.geometry, outlineMat);
  o.scale.setScalar(1 + thickness / Math.max(0.05, mesh.geometry.boundingSphere?.radius || (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere.radius)));
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}
export function mesh(geo, mat, { cast = true, receive = false, out = 0 } = {}) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive;
  if (out) outline(m, out);
  return m;
}
export const G = {
  sphere: (r = 1, w = 24, h = 18, ...rest) => new THREE.SphereGeometry(r, w, h, ...rest),
  box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
  cyl: (rt, rb, h, s = 20) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r, h, s = 20) => new THREE.ConeGeometry(r, h, s),
  capsule: (r, l, s = 10) => new THREE.CapsuleGeometry(r, l, 6, s),
  torus: (r, t, rs = 10, ts = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc),
  lathe: (pts, s = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s),
  ico: (r, d = 1) => new THREE.IcosahedronGeometry(r, d),
  dodeca: (r, d = 0) => new THREE.DodecahedronGeometry(r, d),
};
// kết cấu canvas
export function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  t.anisotropy = 4;
  return t;
}
let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  glowTex = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  return glowTex;
}
let starTex = null;
export function sparkleTexture() {
  if (starTex) return starTex;
  starTex = canvasTex(128, 128, (g, w) => {
    const c = w / 2; const gr = g.createRadialGradient(c, c, 0, c, c, c * 0.5); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w);
    g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; const r = i % 2 ? 10 : 62; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.closePath(); g.fill();
  });
  return starTex;
}
export function runeCircleTexture(color = '#ffd36b') {
  return canvasTex(512, 512, (g, w) => {
    const c = w / 2; g.strokeStyle = color; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 18; g.lineWidth = 8;
    g.beginPath(); g.arc(c, c, 236, 0, Math.PI * 2); g.stroke(); g.lineWidth = 4; g.beginPath(); g.arc(c, c, 200, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, 120, 0, Math.PI * 2); g.stroke();
    // ngôi sao 6 cánh
    g.lineWidth = 5; for (let k = 0; k < 2; k++) { g.beginPath(); for (let i = 0; i <= 3; i++) { const a = k * Math.PI / 3 + i * 2 * Math.PI / 3 - Math.PI / 2; g.lineTo(c + Math.cos(a) * 196, c + Math.sin(a) * 196); } g.stroke(); }
    // ký tự cổ tự vẽ
    g.lineWidth = 4;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8; g.save(); g.translate(c + Math.cos(a) * 218, c + Math.sin(a) * 218); g.rotate(a + Math.PI / 2);
      g.beginPath(); const t = i % 4;
      if (t === 0) { g.moveTo(-8, -8); g.lineTo(0, 8); g.lineTo(8, -8); } else if (t === 1) { g.arc(0, 0, 7, 0, Math.PI * 1.5); } else if (t === 2) { g.moveTo(-8, 0); g.lineTo(8, 0); g.moveTo(0, -8); g.lineTo(0, 8); } else { g.rect(-6, -6, 12, 12); }
      g.stroke(); g.restore();
    }
  });
}
export function skyMaterial(top, mid, bottom) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h=vP.y; vec3 c = h>0.0 ? mix(mid, top, smoothstep(0.0,0.6,h)) : mix(mid, bottom, smoothstep(0.0,-0.3,h)); gl_FragColor=vec4(c,1.0); }',
  });
}
export const rand = (a, b) => a + Math.random() * (b - a);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = { out: t => 1 - Math.pow(1 - t, 3), inOut: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, back: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); } };
