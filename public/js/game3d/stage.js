// Đạo diễn sân khấu 3D: camera điện ảnh, đội hình anh hùng, quái vật/Boss, chuỗi tấn công và hoạt cảnh sự kiện
import * as THREE from 'three';
import { Hero, HERO_TYPES } from './heroes.js';
import { Monster, Boss, Dragon, Chest, buildTrophy, buildGiftBox } from './monsters.js';
import { FX } from './fx.js';
import { buildWorld } from './world.js';
import { toon, mesh, G, ease, rand, lerp } from './toon.js';
import { sfx, audioSettings } from '../audio.js';

const HERO_FX = {
  warrior: { color: 0xbfe9ff, kind: 'slash', snd: 'sword' },
  mage: { color: 0xb27cff, kind: 'orb', snd: 'magic' },
  archer: { color: 0xb9ff8a, kind: 'arrow', snd: 'arrow' },
  guardian: { color: 0x7fd4ff, kind: 'disc', snd: 'shield' },
  healer: { color: 0xffb3e6, kind: 'orb', snd: 'heal' },
  dragon: { color: 0xff8a2a, kind: 'fire', snd: 'dragon' },
};
// Khi giáo viên bấm "Tiếp theo" giữa hoạt cảnh, mọi lệnh chờ được bỏ qua để chuyển giai đoạn ngay
const skipState = { on: false, resolvers: new Set() };
const wait = (ms) => skipState.on ? Promise.resolve() : new Promise(r => {
  const f = () => { clearTimeout(t); skipState.resolvers.delete(f); r(); };
  const t = setTimeout(f, ms); skipState.resolvers.add(f);
});

export class Stage {
  constructor(container, { quality = 'high', mode = 'host', maxHeroes = 24 } = {}) {
    this.container = container; this.mode = mode; this.quality = quality; this.maxHeroes = maxHeroes;
    const low = quality === 'low';
    this.renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, low ? 1.25 : 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !low; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    Object.assign(this.renderer.domElement.style, { width: '100%', height: '100%', display: 'block' });
    this.overlay = document.createElement('div'); this.overlay.className = 'stage-overlay'; container.appendChild(this.overlay);
    this.fade = document.createElement('div'); this.fade.className = 'stage-fade'; container.appendChild(this.fade);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x6a5040, 1.1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5); this.sun.castShadow = !low;
    this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -14, near: 1, far: 90 }); this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.fx = new FX(this.scene);
    this.heroes = new Map(); this.heroData = new Map(); this.hidden = [];
    this.monsters = []; this.boss = null; this.enemyKind = null;
    this.cam = { pos: new THREE.Vector3(0, 8, 18), look: new THREE.Vector3(0, 2, 0) }; this.camTween = null; this.shakeAmt = 0;
    this.labels = new Map(); this.props = [];
    this.clock = new THREE.Clock(); this.t = 0; this.running = true;
    this.resize(); window.addEventListener('resize', () => this.resize());
    new ResizeObserver(() => this.resize()).observe(container);
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 62 : 45; this.camera.updateProjectionMatrix();
  }
  // ---------- bối cảnh ----------
  async setScene(name, { instant = false } = {}) {
    if (this.worldName === name) return;
    if (!instant && this.world) { this.fade.classList.add('on'); await wait(450); }
    if (this.world) { this.scene.remove(this.world.group); this.world.group.traverse(o => { if (o.geometry && !o.userData.keepGeo) o.geometry.dispose(); }); }
    this.world = buildWorld(name, this.fx, { quality: this.quality }); this.worldName = name;
    this.scene.add(this.world.group);
    const L = this.world.light; this.sun.color.set(L.sun); this.sun.intensity = L.sunI; this.hemi.color.set(L.amb); this.hemi.intensity = L.ambI;
    this.sun.position.set(...L.dir); this.scene.fog = new THREE.Fog(...this.world.fog);
    this.props.forEach(p => this.scene.remove(p.root || p)); this.props = [];
    if (this.mode !== 'player') this.setCamera(this.world.cam.pos, this.world.cam.look, 0);
    this.arrange();
    if (!instant) { await wait(60); this.fade.classList.remove('on'); }
  }
  setCamera(pos, look, dur = 1.2, ez = ease.inOut) {
    const P = new THREE.Vector3(...pos), Lk = new THREE.Vector3(...look);
    if (!dur) { this.cam.pos.copy(P); this.cam.look.copy(Lk); this.camTween = null; return; }
    this.camTween = { p0: this.cam.pos.clone(), l0: this.cam.look.clone(), p1: P, l1: Lk, t: 0, dur, ez };
    return wait(dur * 1000);
  }
  skip(on) {
    skipState.on = !!on; if (!on) return;
    [...skipState.resolvers].forEach(f => f());
    if (this.camTween) { this.cam.pos.copy(this.camTween.p1); this.cam.look.copy(this.camTween.l1); this.camTween = null; }
  }
  homeCamera(dur = 1.2) { if (this.mode === 'player') return; return this.setCamera(this.world.cam.pos, this.world.cam.look, dur); }
  shake(a = 0.4) { if (audioSettings.calm) a *= 0.15; this.shakeAmt = Math.max(this.shakeAmt, a); }

  // ---------- anh hùng ----------
  syncHeroes(list) {
    const ids = new Set(list.map(p => p.id));
    for (const [id, h] of this.heroes) if (!ids.has(id)) { this.scene.remove(h.root); this.heroes.delete(id); this.removeLabel(id); }
    const shown = this.mode === 'host' ? list.slice(0, this.maxHeroes) : list;
    this.hidden = this.mode === 'host' ? list.slice(this.maxHeroes) : [];
    const shownIds = new Set(shown.map(p => p.id));
    for (const [id, h] of this.heroes) if (!shownIds.has(id)) { this.scene.remove(h.root); this.heroes.delete(id); this.removeLabel(id); }
    for (const p of shown) {
      let h = this.heroes.get(p.id);
      if (!h || h.type !== p.hero) {
        if (h) this.scene.remove(h.root);
        h = new Hero(p.hero, { outline: this.quality !== 'low' }); h.id = p.id; this.heroes.set(p.id, h); this.scene.add(h.root);
        h.root.position.set(-14, 0, rand(-3, 3)); h.arrivalPending = true;
      }
      this.heroData.set(p.id, p);
      h.setEquip(p.equip || {}); h.setAura(p.aura || 0); h.setReady(!!p.answered); h.setShield(!!p.shielded); h.setExhausted(p.hp != null && p.hp <= 0);
      h.offline = p.connected === false; h.root.visible = true;
      this.label(p.id, p.name, p.team);
    }
    this.arrange();
    this.updateSquad();
  }
  updateSquad() {
    if (!this.squadEl) { this.squadEl = document.createElement('div'); this.squadEl.className = 'squad-badge'; this.overlay.appendChild(this.squadEl); }
    this.squadEl.style.display = this.hidden.length ? '' : 'none';
    this.squadEl.textContent = `+${this.hidden.length} anh hùng trong đội quân hậu phương`;
  }
  slots(n) {
    const out = []; const sc = this.worldName;
    if (this.mode === 'player') { out.push({ x: sc === 'plaza' || sc === 'victory' ? 0 : -1.6, z: 2.2, ry: sc === 'plaza' || sc === 'victory' ? 0 : 0.9 }); return out; }
    if (['plaza', 'victory', 'village'].includes(sc) && !this.enemyKind) {
      const perRow = Math.min(n, 8); let i = 0;
      for (let r = 0; i < n; r++) { const cnt = Math.min(perRow + r, n - i); for (let c = 0; c < cnt; c++, i++) { const a = (c - (cnt - 1) / 2) * (0.32 - r * 0.03); const R = 6 + r * 2; out.push({ x: Math.sin(a) * R, z: 7 - Math.cos(a) * R + 5 - r * 0.2, ry: -a * 0.4 }); } }
      return out;
    }
    // đội hình chiến đấu: trải theo chiều ngang màn hình (trục x) để không che nhau, tối đa 3 hàng sâu
    const rows = n <= 4 ? 1 : n <= 10 ? 2 : 3; const cols = Math.ceil(n / rows); const baseX = this.boss ? -2.6 : -1.6;
    const dx = Math.min(1.9, 10.5 / Math.max(1, cols));
    for (let i = 0; i < n; i++) { const col = i % cols, row = Math.floor(i / cols); out.push({ x: baseX - col * dx - row * dx * 0.5, z: 1.2 + (row - (rows - 1) / 2) * 2.3 + (col % 2) * 0.35, ry: Math.PI / 2 - 0.35 }); }
    return out;
  }
  arrange() {
    const hs = [...this.heroes.values()]; const sl = this.slots(hs.length);
    hs.forEach((h, i) => { const s = sl[i]; h.target = new THREE.Vector3(s.x, 0, s.z); h.targetRy = s.ry; });
  }
  heroPos(id, v = new THREE.Vector3()) { const h = this.heroes.get(id); if (!h) return null; v.copy(h.root.position); v.y += 1.3; return v; }
  label(id, name, team) {
    let el = this.labels.get(id);
    if (!el) { el = document.createElement('div'); el.className = 'hero-tag'; this.overlay.appendChild(el); this.labels.set(id, el); }
    const short = String(name).split(' ').slice(-2).join(' ');
    if (el.dataset.n !== short + team) { el.textContent = short; el.dataset.n = short + team; el.dataset.team = team ?? -1; }
  }
  removeLabel(id) { const el = this.labels.get(id); if (el) { el.remove(); this.labels.delete(id); } }
  heroAnim(id, name) { const h = this.heroes.get(id); return h ? h.play(name) : 0; }
  allHeroes(name) { this.heroes.forEach(h => { setTimeout(() => h.play(name), rand(0, 300)); }); }

  // ---------- kẻ địch ----------
  clearEnemies() { this.monsters.forEach(m => this.scene.remove(m.root)); this.monsters = []; if (this.boss) { this.scene.remove(this.boss.root); this.boss = null; } this.enemyKind = null; this.arrange(); }
  setMonsters(kind, count = 1) {
    const key = kind + count; if (this.enemyKind === key && this.monsters.length && !this.monsters.some(m => m.defeated)) return;
    this.clearEnemies(); this.enemyKind = key;
    for (let i = 0; i < count; i++) {
      const m = new Monster(kind, count > 1 ? 1.1 : 1.6); const z = (i - (count - 1) / 2) * 3.2;
      m.root.position.set(5.5 + Math.abs(z) * 0.3, 0, z + 0.5); m.root.rotation.y = -Math.PI / 2 + 0.35; this.scene.add(m.root); this.monsters.push(m);
      m.root.scale.setScalar(0.001); const s = m.baseScale; this.fx.add(null, 0.6, (k) => m.root.scale.setScalar(Math.max(0.001, ease.back(k) * s)));
      this.fx.burst(m.root.position.clone().setY(1), 0xd8c8ff, 25, 3);
    }
    this.arrange();
  }
  setBoss(form = 1) {
    if (this.boss) { if (this.boss.form !== form) this.boss.setForm(form); return; }
    this.clearEnemies(); this.enemyKind = 'boss';
    this.boss = new Boss(); this.boss.root.position.set(7, 0, -2.5); this.boss.root.rotation.y = -Math.PI / 2 + 0.55; this.scene.add(this.boss.root);
    this.boss.setForm(form); this.arrange();
  }
  enemyTarget(v = new THREE.Vector3(), i = 0) {
    if (this.boss) { v.copy(this.boss.root.position); v.y = this.boss.isFrog ? 2.5 : 4.2; return v; }
    const alive = this.monsters.filter(m => !m.defeated); const m = alive[i % Math.max(1, alive.length)] || this.monsters[0];
    if (!m) return v.set(6, 1.5, 0);
    v.copy(m.root.position); v.y = m.kind === 'bat' ? 2.6 : m.kind === 'golem' ? 2 : 1.1; return v;
  }
  enemyHit(strong, i = 0) {
    if (this.boss) this.boss.hit(strong); else { const alive = this.monsters.filter(m => !m.defeated); const m = alive[i % Math.max(1, alive.length)]; if (m) m.hit(strong); }
  }

  // ---------- số sát thương & biểu ngữ ----------
  project(v) { const p = v.clone().project(this.camera); const r = this.renderer.domElement.getBoundingClientRect(); return { x: (p.x + 1) / 2 * r.width, y: (1 - p.y) / 2 * r.height, vis: p.z < 1 }; }
  popText(world, text, cls = 'dmg') {
    const s = this.project(world); const el = document.createElement('div'); el.className = `pop ${cls}`; el.textContent = text;
    el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; this.overlay.appendChild(el); setTimeout(() => el.remove(), 1500);
  }
  banner(title, sub = '', cls = '', ms = 2600) {
    const el = document.createElement('div'); el.className = `stage-banner ${cls}`; el.innerHTML = `<div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}`;
    this.overlay.appendChild(el); setTimeout(() => el.classList.add('out'), ms - 400); setTimeout(() => el.remove(), ms);
  }

  // ---------- chuỗi tấn công khi công bố đáp án ----------
  async attackWave(summary) {
    const res = (summary.results || []).filter(r => r.damage > 0);
    const shown = res.filter(r => this.heroes.has(r.id)); const hiddenHits = res.filter(r => !this.heroes.has(r.id));
    const tgt = new THREE.Vector3(); const from = new THREE.Vector3();
    if (summary.unity || summary.combo) { sfx.drumroll(1.6); await wait(1700); }
    const step = Math.max(60, Math.min(220, 2600 / Math.max(1, shown.length)));
    shown.forEach((r, i) => {
      const h = this.heroes.get(r.id); const f = HERO_FX[h.type];
      setTimeout(() => {
        const st = h.play(r.ult || r.skillHit ? 'skill' : 'attack');
        if (r.ult || r.skillHit) this.fx.magicCircle(h.root.position, { mage: 'blue', healer: 'pink', archer: 'green', dragon: 'red' }[h.type] || 'gold', 2.6, 1.2);
        setTimeout(() => {
          this.enemyTarget(tgt, i); h.weaponTip(from);
          const big = r.crit || r.ult || r.skillHit;
          const hit = () => {
            this.enemyHit(big, i); sfx.hit(); if (big) { this.shake(0.25); sfx.bigHit(); }
            this.popText(tgt.clone().add(new THREE.Vector3(rand(-1, 1), rand(0, 1.5), 0)), (r.crit ? 'Chí mạng! ' : '') + r.damage, big ? 'dmg big' : 'dmg');
            if (r.skillHit === 'splash' || (h.type === 'mage' && big)) this.fx.lightning(tgt.clone().add(new THREE.Vector3(0, 9, 0)), tgt.clone());
          };
          if (i < 14 || i % 3 === 0) sfx[f.snd]?.();
          if (f.kind === 'slash') this.fx.projectile(from, tgt, { color: f.color, size: big ? 2.2 : 1.3, dur: 0.4, arc: 0.3, onHit: hit });
          else if (f.kind === 'arrow') this.fx.projectile(from, tgt, { color: f.color, size: 0.6, dur: 0.38, arc: 1.2, kind: 'arrow', onHit: hit });
          else if (f.kind === 'fire') { if (h.pet) h.pet.getWorldPosition(from); this.fx.projectile(from, tgt, { color: f.color, size: big ? 2.6 : 1.6, dur: 0.6, arc: 2, onHit: hit }); }
          else this.fx.projectile(from, tgt, { color: f.color, size: big ? 2.0 : 1.2, dur: 0.55, arc: 2.2, onHit: hit });
          if (r.dragon) this.summonMiniDragon(h);
        }, (st ? h.strikeTime : 0.3) * 1000);
        if (r.levelUp) setTimeout(() => this.levelUp(r.id), 900);
      }, i * step);
    });
    // đội quân hậu phương: gộp hiệu ứng theo nhóm để màn hình không quá rối
    if (hiddenHits.length) {
      setTimeout(() => {
        const total = hiddenHits.reduce((s, r) => s + r.damage, 0);
        for (let k = 0; k < Math.min(12, hiddenHits.length); k++) setTimeout(() => {
          from.set(-12, 3 + rand(0, 3), rand(-5, 5)); this.enemyTarget(tgt);
          this.fx.projectile(from.clone(), tgt.clone(), { color: [0xffd36b, 0xb27cff, 0x7fd4ff, 0xb9ff8a][k % 4], size: 1.4, dur: 0.6, arc: 4, onHit: () => this.enemyHit(false) });
        }, k * 80);
        setTimeout(() => { this.enemyTarget(tgt); this.popText(tgt.clone().setY(tgt.y + 2), `Đội quân +${hiddenHits.length}: ${total}`, 'dmg big'); sfx.bigHit(); }, 800);
      }, shown.length * step + 200);
    }
    const dur = shown.length * step + 1200 + (hiddenHits.length ? 1200 : 0);
    await wait(dur);
    if (summary.combo) await this.comboStrike();
    if (summary.unity) await this.unityStrike(false);
    return dur;
  }
  levelUp(id) { const h = this.heroes.get(id); if (!h) return; h.play('levelup'); this.fx.pillar(h.root.position, 0xffd36b, 7, 1.4, 0.8); this.popText(this.heroPos(id).add(new THREE.Vector3(0, 1.4, 0)), 'Lên cấp!', 'lvl'); sfx.levelup(); }
  summonMiniDragon(h) {
    const d = new Dragon(0xff8a2a); d.root.scale.setScalar(0.45); const start = h.root.position.clone().add(new THREE.Vector3(-3, 5, 0)); const end = this.enemyTarget(new THREE.Vector3()).add(new THREE.Vector3(-3, 2, 0)); const tmp = new THREE.Vector3();
    d.root.rotation.y = Math.PI / 2;
    this.fx.add(d.root, 1.4, (k, dt) => { d.update(dt); d.root.position.lerpVectors(start, end, ease.out(Math.min(1, k * 1.5))); if (k > 0.5) { d.mouth(tmp); this.fx.fire(tmp, new THREE.Vector3(8, -2, 0), 4); } });
  }
  async comboStrike() {
    this.banner('KỸ NĂNG LIÊN HOÀN!', 'Nhiều anh hùng trả lời đúng cùng lúc', 'combo', 2200); sfx.magic();
    const tgt = this.enemyTarget(new THREE.Vector3());
    const hs = [...this.heroes.values()].slice(0, 12);
    hs.forEach((h, i) => setTimeout(() => { h.play('skill'); this.fx.lightning(h.root.position.clone().setY(2), tgt.clone()); }, i * 90));
    await wait(hs.length * 90 + 300); this.enemyHit(true); this.shake(0.5); sfx.thunder(); this.fx.burst(tgt, 0xb27cff, 80, 8, 1); await wait(900);
  }
  async unityStrike(finisher) {
    this.banner('SỨC MẠNH ĐOÀN KẾT!', finisher ? 'Cả lớp đã đạt mục tiêu tri thức!' : 'Cả lớp cùng trả lời đúng', 'unity', finisher ? 3800 : 2600);
    const tgt = this.enemyTarget(new THREE.Vector3()); const orb = new THREE.Vector3(-1, 9, 0);
    this.setCamera([-4, 7, 20], [1, 5, 0], 1.2);
    this.heroes.forEach(h => { h.play('skill'); this.fx.pillar(h.root.position, 0xffe28a, 10, 1.8, 0.6); });
    const sphere = new THREE.Mesh(G.sphere(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sphere.position.copy(orb);
    this.fx.add(sphere, 2.4, (k) => { const s = k < 0.7 ? ease.out(k / 0.7) * 2.6 : 2.6; sphere.scale.setScalar(s + Math.sin(this.t * 20) * 0.1); for (let i = 0; i < 6; i++) { const h = [...this.heroes.values()][Math.floor(rand(0, this.heroes.size))]; if (h) this.fx.p.emit(h.root.position.clone().setY(2), { color: 0xffe28a, vel: [(orb.x - h.root.position.x) * 1.5, 6, (orb.z - h.root.position.z) * 1.5], spread: 0.3, life: 0.6, size: 0.6 }); } if (k > 0.85) sphere.position.lerp(tgt, 0.3); });
    sfx.magic(); await wait(2400);
    this.fx.burst(tgt, 0xfff2b0, 160, 12, 1.4); this.fx.ring(tgt.clone().setY(0), 0xffe28a, 14, 1.2); this.shake(0.9); sfx.thunder(); sfx.bigHit(); this.enemyHit(true);
    await wait(900); this.homeCamera(1.2);
  }
  async bossAttack(info) {
    if (!info) return;
    const hitIds = Array.isArray(info.hit) ? info.hit : null; const blockedIds = Array.isArray(info.blocked) ? info.blocked : null;
    if (this.boss) {
      const t = this.boss.slam(); sfx.roar(); await wait(t * 1000);
      const p = this.boss.root.position.clone().setY(0).add(new THREE.Vector3(-3, 0, 1)); this.fx.shockwave(p, this.boss.form === 2 ? 0xff5a2a : 0xb27cff); this.shake(0.7); sfx.bigHit();
    } else if (this.monsters.length) { this.monsters.forEach(m => m.attack()); sfx.whoosh(); await wait(350); }
    await wait(250);
    this.heroes.forEach((h, id) => {
      const blocked = blockedIds ? blockedIds.includes(id) : h.shieldBubble.visible;
      const hit = hitIds ? hitIds.includes(id) : !blocked;
      if (blocked) { this.fx.burst(h.root.position.clone().setY(1.2), 0x7fd4ff, 14, 2); h.setShield(false); }
      else if (hit) { h.play('hurt'); }
    });
    if (blockedIds?.length || info.blocked > 0) sfx.shield();
  }
  async monsterDefeat() {
    for (const m of this.monsters) { m.defeat(); this.fx.burst(m.root.position.clone().setY(1.2), 0xfff2b0, 40, 5); }
    sfx.coins(5); const pos = this.monsters[0]?.root.position.clone();
    await wait(1000); if (pos) for (let i = 0; i < 12; i++) this.fx.s.emit(pos.clone().setY(1), { color: 0xffd36b, vel: [rand(-3, 0), rand(4, 7), rand(-2, 2)], spread: 0.5, life: 1.2, size: 0.5, gravity: 9 });
    this.allHeroes('cheer');
  }
  doorProgress(p) {
    const w = this.world; if (!w?.doorRunes) return;
    const n = Math.floor(p * w.doorRunes.length + 0.001);
    w.doorRunes.forEach((r, i) => { const on = i < n; if (r.userData.on !== on) { r.userData.on = on; r.material.color.set(on ? 0x8af6ff : 0x332a48); r.material.emissive.set(on ? 0x2fd3ff : 0x000000); r.material.emissiveIntensity = on ? 1.6 : 0; if (on) { const v = new THREE.Vector3(); r.getWorldPosition(v); this.fx.burst(v, 0x8af6ff, 20, 2.5); } } });
    if (p >= 0.999) { w.doorCore.material.color.set(0xfff2b0); w.doorCore.material.emissive.set(0xffc040); w.doorCore.material.emissiveIntensity = 1.5; }
  }
  async openDoor() {
    const w = this.world; if (!w?.doorSlab) return;
    this.doorProgress(1); sfx.door(); this.setCamera([0, 6, 9], [0, 4, -12], 1.2);
    await wait(800); this.shake(0.3);
    this.fx.add(null, 2, (k) => { w.doorSlab.position.y = -ease.inOut(k) * 8.5; if (Math.random() < 0.5) this.fx.p.emit({ x: rand(-4, 4), y: 0.3, z: -11.5 }, { color: 0x9a8a9a, vel: [0, 2, 1], spread: 1, life: 1, size: 1.5 }); });
    await wait(1600); this.fx.pillar({ x: 0, y: 0, z: -12.5 }, 0xfff2b0, 12, 2, 3); sfx.chest();
    this.heroes.forEach(h => { h.play('run'); h.target = new THREE.Vector3(rand(-2, 2), 0, -10); h.targetRy = Math.PI; });
    await wait(1800);
  }

  // ---------- sự kiện bất ngờ (có hoạt cảnh riêng) ----------
  async event(ev) {
    sfx.event();
    const center = new THREE.Vector3(0, 0, 0);
    switch (ev.type) {
      case 'gold_rain': this.banner('MƯA VÀNG!', `Mỗi anh hùng +${ev.gold || 40} vàng`, 'gold'); this.fx.coins(center, 70, 10, () => sfx.coin()); this.allHeroes('cheer'); break;
      case 'dragon_ally': await this.dragonAlly(ev); break;
      case 'legendary_chest': case 'mystery_box': await this.chestEvent(ev.type === 'legendary_chest'); break;
      case 'monster_sleep': this.banner('QUÁI VẬT NGỦ QUÊN!', 'Lượt sau sát thương +50%', 'calm'); sfx.snore(); if (this.boss) this.boss.setSleep(true); this.monsters.forEach(m => m.setSleep(true)); break;
      case 'frog': {
        this.banner('BIẾN THÀNH ẾCH!', 'Lượt sau sát thương x2', 'fun'); const tgt = this.enemyTarget(new THREE.Vector3());
        this.fx.projectile(new THREE.Vector3(-6, 6, 0), tgt, { color: 0x8dffb8, size: 1.8, dur: 0.8, arc: 3, onHit: () => { this.fx.burst(tgt, 0x8dffb8, 80, 6, 1); if (this.boss) this.boss.setFrog(true); this.monsters.forEach(m => m.setFrog(true)); sfx.frog(); this.allHeroes('cheer'); } });
        break;
      }
      case 'glow_up': this.banner('NÂNG CẤP NGOẠI HÌNH!', 'Hào quang anh hùng toả sáng', 'gold'); sfx.upgrade(); this.heroes.forEach(h => { this.fx.pillar(h.root.position, 0xffe28a, 8, 1.6, 0.7); setTimeout(() => h.setAura(Math.max(1, h.auraLv || 0)), 600); }); break;
      case 'secret_shop': await this.merchant(); break;
      case 'team_combo': await this.comboStrike(); break;
      case 'boss_roar': this.banner('BOSS GẦM THÉT!', 'Khiên bảo vệ các anh hùng', 'danger'); if (this.boss) { this.boss.roar(); sfx.roar(); this.shake(0.6); } await wait(900); await this.bossAttack(ev.attack); break;
      case 'boss_transform': await this.bossTransform(); break;
    }
  }
  clearMods() { if (this.boss) { this.boss.setSleep(false); this.boss.setFrog(false); } this.monsters.forEach(m => { m.setSleep(false); m.setFrog(false); }); }
  async dragonAlly(ev) {
    this.banner('RỒNG THẦN XUẤT HIỆN!', ev.damage ? `Phun lửa gây ${ev.damage} sát thương` : 'Hỗ trợ cả đội ở lượt kế', 'fire', 3200);
    const d = new Dragon(); d.root.scale.setScalar(1.3); const tgt = this.enemyTarget(new THREE.Vector3()); const tmp = new THREE.Vector3();
    sfx.dragon(); this.setCamera([-2, 9, 22], [2, 5, 0], 1);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-30, 14, -10), new THREE.Vector3(-8, 9, 2), new THREE.Vector3(tgt.x - 6, 7, tgt.z + 3), new THREE.Vector3(tgt.x + 10, 14, -12), new THREE.Vector3(40, 20, -20)]);
    this.fx.add(d.root, 4.2, (k, dt) => {
      d.update(dt); curve.getPoint(k, d.root.position); curve.getTangent(k, tmp); d.root.rotation.y = Math.atan2(tmp.x, tmp.z);
      if (k > 0.38 && k < 0.62) { d.mouth(tmp); const dir = tgt.clone().sub(tmp).normalize().multiplyScalar(12); this.fx.fire(tmp, dir, 8); if (Math.random() < 0.3) { this.enemyHit(true); this.shake(0.15); } }
    });
    await wait(1800); sfx.thunder(); await wait(2200); this.homeCamera(1);
  }
  async chestEvent(legendary) {
    this.banner(legendary ? 'RƯƠNG HUYỀN THOẠI!' : 'HỘP QUÀ BÍ ẨN!', 'Mỗi anh hùng nhận một vật phẩm', 'gold', 3200);
    const obj = legendary ? new Chest(true) : { root: buildGiftBox(), update() {}, open() {} };
    obj.root.position.set(0, 12, 3); obj.root.scale.setScalar(1.6); this.scene.add(obj.root); this.props.push(obj);
    this.setCamera([0, 5, 12], [0, 2, 3], 1);
    this.fx.add(null, 0.9, (k, dt) => { obj.root.position.y = 12 * (1 - ease.out(k)); obj.update(dt); }, () => { this.shake(0.3); sfx.hit(); this.fx.ring(obj.root.position, 0xffe28a, 6); });
    await wait(1300); obj.open(); sfx.chest();
    if (!legendary) this.fx.add(null, 0.6, (k) => { obj.root.scale.setScalar(1.6 * (1 - k)); });
    const items = ['shield', 'potion', 'bolt', 'egg'];
    for (let i = 0; i < 26; i++) this.fx.s.emit(obj.root.position.clone().setY(1.5), { color: [0xffe28a, 0x8dffb8, 0x7fd4ff, 0xff9cf0][i % 4], vel: [rand(-4, 4), rand(6, 10), rand(-3, 3)], spread: 0.3, life: 1.5, size: 0.7, gravity: 10 });
    this.fx.add(null, 2.2, (k, dt) => obj.update(dt), () => { this.scene.remove(obj.root); });
    this.allHeroes('celebrate'); await wait(2200); this.homeCamera(1);
    return items;
  }
  async merchant() {
    this.banner('CỬA HÀNG BÍ MẬT!', 'Thương nhân bí ẩn giảm giá 40% trong 30 giây', 'gold', 3200);
    const cart = new THREE.Group(); const base = mesh(G.box(2.6, 1, 1.4), toon(0x9a5a2a)); base.position.y = 1.1; cart.add(base);
    for (const s of [-1, 1]) { const wh = mesh(G.torus(0.5, 0.12, 8, 20), toon(0x5a3620)); wh.position.set(s * 0.9, 0.55, 0.75); cart.add(wh); }
    const roofM = toon(0xb27cff); const roof = mesh(G.cyl(0.01, 1.9, 1.2, 4), roofM); roof.rotation.y = Math.PI / 4; roof.scale.set(1.1, 1, 0.8); roof.position.y = 2.9; cart.add(roof);
    for (const x of [-1.1, 1.1]) { const p = mesh(G.cyl(0.06, 0.06, 1.8), toon(0x5a3620)); p.position.set(x, 2.1, 0); cart.add(p); }
    [0xff5a8a, 0x7fd4ff, 0x8dffb8].forEach((c, i) => { const pot = mesh(G.sphere(0.22, 12, 10), toon(c, { emissive: c, ei: 0.5 })); pot.position.set(-0.7 + i * 0.7, 1.8, 0.3); cart.add(pot); });
    const mer = new Hero('mage'); mer.root.scale.setScalar(0.9); mer.root.position.set(1.8, 0, 0.3); mer.root.rotation.y = -0.6; cart.add(mer.root);
    cart.position.set(16, 0, 3); cart.rotation.y = -0.3; this.scene.add(cart); this.props.push(cart);
    mer.play('run');
    this.fx.add(null, 2, (k, dt) => { cart.position.x = 16 - ease.out(k) * 12; mer.update(dt); }, () => { mer.play('idle'); mer.play('wave'); this.fx.burst(cart.position.clone().setY(2.5), 0xb27cff, 40, 3); });
    this.fx.add(null, 30, (k, dt) => { mer.update(dt); if (k > 0.95) cart.position.x += dt * 10; }, () => this.scene.remove(cart));
    sfx.coins(4); await wait(2000);
  }
  async bossTransform() {
    if (!this.boss) return;
    this.banner('BOSS BIẾN HÌNH!', 'Chúa Tể Grumbor hoá thành Hỏa Ma Vương!', 'danger', 3600);
    this.setCamera([2, 6, 14], [7, 5, -2], 1); sfx.roar(); this.boss.transform();
    this.fx.add(null, 2.6, () => { for (let i = 0; i < 6; i++) this.fx.p.emit(this.boss.root.position.clone().setY(rand(0, 7)), { color: Math.random() > 0.5 ? 0xff5a2a : 0xffd36b, vel: [0, 5, 0], spread: 2, life: 1, size: 1.4 }); });
    await wait(1300); this.shake(1); sfx.thunder(); this.fx.ring(this.boss.root.position, 0xff5a2a, 14, 1.2);
    await wait(1500); this.homeCamera(1);
  }
  async bossDefeat() {
    if (!this.boss) return;
    this.setCamera([0, 6, 15], [6, 4, -2], 1.2); this.boss.defeat(); sfx.roar();
    const p = this.boss.root.position.clone();
    this.fx.add(null, 3.2, (k) => { for (let i = 0; i < 8; i++) this.fx.s.emit(p.clone().setY(rand(1, 7)), { color: [0xfff2b0, 0xffe28a, 0xb27cff][i % 3], vel: [rand(-3, 3), rand(3, 9), rand(-3, 3)], spread: 0.5, life: 1.4, size: 0.8 }); });
    await wait(2800); this.fx.pillar(p, 0xfff2b0, 30, 2.5, 4); this.fx.burst(p.clone().setY(4), 0xffffff, 200, 14, 1.6); sfx.thunder(); this.shake(1);
    await wait(1200);
  }
  async intro() {
    // hoạt cảnh mở đầu: Boss chiếm lâu đài, triệu tập anh hùng
    const ghost = new Boss(); ghost.root.position.set(0, 4, -26); ghost.root.scale.setScalar(2.2); this.scene.add(ghost.root); this.props.push(ghost);
    ghost.root.traverse(o => { if (o.isMesh && o.material?.isMeshToonMaterial) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0; } });
    const fadeMats = []; ghost.root.traverse(o => { if (o.isMesh && o.material?.transparent) fadeMats.push(o.material); });
    this.fx.add(null, 30, (k, dt) => ghost.update(dt));
    await this.setCamera([0, 3, 14], [0, 3, -5], 0.01);
    this.banner('Vương quốc Tri Thức', 'Một buổi sáng yên bình...', 'story', 3300);
    await this.setCamera([0, 9, 4], [0, 10, -34], 3.2);
    this.fx.add(null, 1.5, (k) => fadeMats.forEach(m => { m.opacity = k * 0.85; }));
    sfx.roar(); ghost.roar(); this.shake(0.6);
    this.banner('Chúa Tể Grumbor đã chiếm lâu đài!', 'Hắn phong ấn mọi tri thức bằng bóng tối', 'danger', 3600);
    this.scene.fog.color.set(0x5a3a8a);
    await wait(3600);
    this.fx.add(null, 1, (k) => fadeMats.forEach(m => { m.opacity = 0.85 * (1 - k); }), () => this.scene.remove(ghost.root));
    this.homeCamera(2.2);
    this.banner('Hỡi các anh hùng!', 'Hãy dùng tri thức làm sức mạnh để giải cứu vương quốc', 'gold', 4200);
    this.allHeroes('cheer'); sfx.fanfare();
  }
  async stageIntro(name, sub) {
    const w = this.world.cam;
    await this.setCamera([w.pos[0] - 10, w.pos[1] + 8, w.pos[2] + 6], w.look, 0.01);
    this.heroes.forEach(h => { h.root.position.x = -16 + rand(-2, 2); h.play('run'); });
    this.banner(name, sub, 'stage', 4000);
    await this.setCamera(w.pos, w.look, 3, ease.out);
  }
  async victory(defeated) {
    this.clearEnemies(); this.arrange();
    this.setCamera([0, 6, 16], [0, 3, 0], 0.01);
    const trophy = buildTrophy(); trophy.position.set(0, 0, -1.5); trophy.scale.setScalar(1.1); this.scene.add(trophy); this.props.push(trophy);
    this.fx.add(null, 9999, (k, dt) => { trophy.rotation.y += dt * 0.8; trophy.position.y = 0.4 + Math.sin(this.t * 2) * 0.15; });
    this.fx.pillar({ x: 0, y: 0, z: -1.5 }, 0xfff2b0, 14, 3, 1.6);
    sfx.fanfare(); sfx.applause(4); sfx.cheer();
    this.allHeroes('celebrate'); this.fx.confetti(new THREE.Vector3(0, 0, 0), this.quality === 'low' ? 150 : 400, 14, 12);
    const fw = () => { for (let i = 0; i < 3; i++) setTimeout(() => this.fx.firework({ x: rand(-18, 18), y: rand(12, 20), z: rand(-30, -15) }), i * 400); };
    fw(); this.fireworkTimer = setInterval(() => { fw(); this.allHeroes('celebrate'); }, 3500);
    this.setCamera([0, 7, 18], [0, 2.5, 0], 4);
  }
  stopVictory() { clearInterval(this.fireworkTimer); }

  // ---------- vòng lặp ----------
  loop() {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, this.clock.getDelta()); this.t += dt;
    if (this.camTween) {
      const c = this.camTween; c.t += dt; const k = c.ez(Math.min(1, c.t / c.dur));
      this.cam.pos.lerpVectors(c.p0, c.p1, k); this.cam.look.lerpVectors(c.l0, c.l1, k); if (c.t >= c.dur) this.camTween = null;
    }
    this.camera.position.copy(this.cam.pos);
    if (!this.camTween && this.mode !== 'player') { this.camera.position.x += Math.sin(this.t * 0.15) * 0.6; this.camera.position.y += Math.sin(this.t * 0.2) * 0.15; }
    if (this.shakeAmt > 0) { this.camera.position.x += rand(-1, 1) * this.shakeAmt; this.camera.position.y += rand(-1, 1) * this.shakeAmt; this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.8); }
    this.camera.lookAt(this.cam.look);
    if (this.mode === 'player' && this.followHero) { const h = this.followHero; const p = h.root.position; this.cam.look.lerp(new THREE.Vector3(p.x + 1.8, 1.4, p.z - 1), 0.08); this.cam.pos.lerp(new THREE.Vector3(p.x + 1.2, 3.0, p.z + 7.2), 0.05); }
    // anh hùng di chuyển tới vị trí
    for (const h of this.heroes.values()) {
      if (h.target) {
        const d = h.target.clone().sub(h.root.position); d.y = 0; const dist = d.length();
        if (dist > 0.08) { const sp = 6 * h.speed * dt; h.root.position.addScaledVector(d.normalize(), Math.min(sp, dist)); h.root.rotation.y = lerpAngle(h.root.rotation.y, Math.atan2(d.x, d.z), 0.2); if (h.base !== 'run') h.play('run'); }
        else { if (h.base === 'run') h.play('idle'); if (h.targetRy != null) h.root.rotation.y = lerpAngle(h.root.rotation.y, h.targetRy, 0.12); }
      }
      h.update(dt);
    }
    this.monsters.forEach(m => m.update(dt)); if (this.boss) this.boss.update(dt);
    this.props.forEach(p => p.update && p.update(dt));
    if (this.world) this.world.update(dt, this.t);
    this.fx.update(dt);
    // tên anh hùng
    const v = new THREE.Vector3(); const rect = this.renderer.domElement.getBoundingClientRect();
    for (const [id, el] of this.labels) {
      const h = this.heroes.get(id); if (!h) continue;
      v.copy(h.root.position); v.y += 2.75; v.project(this.camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      el.style.display = vis && this.showLabels !== false ? '' : 'none';
      el.style.transform = `translate(${(v.x + 1) / 2 * rect.width}px, ${(1 - v.y) / 2 * rect.height}px) translate(-50%, -100%)`;
      el.classList.toggle('off', !!h.offline);
    }
    this.renderer.render(this.scene, this.camera);
  }
  dispose() { this.running = false; this.renderer.dispose(); this.container.innerHTML = ''; }
}
function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }

// Ảnh chân dung nhân vật (dùng chung một renderer tạm để tiết kiệm bộ nhớ)
let portraits = null;
export function heroPortraits(size = 256) {
  if (portraits) return portraits;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(size, size); r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7aa0, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 5, 6); sc.add(d);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50); cam.position.set(1.4, 2.0, 6.0); cam.lookAt(0, 1.25, 0);
  portraits = {};
  for (const t of HERO_TYPES) { const h = new Hero(t); h.root.rotation.y = 0.3; h.setEquip({ weapon: 1 }); h.update(0.016); sc.add(h.root); r.render(sc, cam); portraits[t] = r.domElement.toDataURL('image/png'); sc.remove(h.root); }
  r.dispose(); r.forceContextLoss?.();
  return portraits;
}
export { HERO_TYPES };
