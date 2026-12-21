// Phòng chơi thời gian thực: máy chủ là nơi duy nhất xác nhận thời gian, đáp án, điểm số và trạng thái Boss.
'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const Q = require('../questions');
const { HEROES, SHOP, ITEM_KEYS, STAGES, MONSTERS, EVENTS, RANDOM_EVENTS, DEFAULT_SETTINGS } = require('./catalog');

const TEAM_NAMES = ['Đội Phượng Hoàng', 'Đội Kỳ Lân', 'Đội Bạch Hổ', 'Đội Thanh Long', 'Đội Huyền Vũ', 'Đội Thiên Mã', 'Đội Sao Băng', 'Đội Bình Minh'];
const GRACE_MS = 1500; // bù độ trễ mạng
const INTRO_MS = 14000;
const STAGE_INTRO_MS = 6500;
const XP_PER_LEVEL = 250;

const stmt = {
  insPlayer: db.prepare(`INSERT INTO session_players (session_id, player_key, name, student_code, hero, team, joined_at) VALUES (?,?,?,?,?,?,?)`),
  updPlayer: db.prepare(`UPDATE session_players SET name=?, hero=?, team=?, knowledge=?, xp=?, gold=?, level=?, power=?, correct=?, wrong=?, answered=?, total_time_ms=? WHERE id=?`),
  delPlayer: db.prepare(`DELETE FROM session_players WHERE id=?`),
  insAnswer: db.prepare(`INSERT INTO answers (session_id, player_id, q_index, question_id, round, answer, ratio, is_correct, points, speed_bonus, time_ms, needs_grading, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  sessStatus: db.prepare(`UPDATE game_sessions SET status=?, started_at=COALESCE(started_at, ?), ended_at=?, boss_defeated=? WHERE id=?`),
};

const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const now = () => Date.now();

class Room {
  constructor({ io, code, sessionId, teacherId, setTitle, questions, settings }) {
    this.io = io; this.code = code; this.sessionId = sessionId; this.teacherId = teacherId; this.setTitle = setTitle;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.questions = questions; // [{id,type,level,points,time_limit,data}]
    this.players = new Map(); this.byKey = new Map();
    this.phase = 'lobby'; this.locked = false; this.paused = false; this.pausedRemain = 0;
    this.plan = this.buildPlan(); this.stageIdx = -1; this.qPos = -1; this.qIndex = -1; this.round = 'main';
    this.answersThisQ = new Map(); this.qStartedAt = 0; this.deadline = 0;
    this.boss = null; this.monster = null; this.door = { progress: 0, segments: 0 };
    this.mods = {}; // hiệu ứng sự kiện cho lượt kế tiếp: sleep, frog
    this.lastEventAt = 0; this.eventCount = 0; this.timer = null; this.secretShopUntil = 0; this.shopUntil = 0;
    this.createdAt = now(); this.lastActivity = now(); this.hostSockets = new Set();
    this.bossStats = { correctRatioSum: 0, answers: 0 }; this.bonusUsed = 0; this.bossDefeated = false;
    this._stateTimer = null; this.leaderboardVisible = this.settings.showLeaderboard;
    this.history = []; // tóm tắt từng câu cho màn trình chiếu
  }

  get rid() { return `room:${this.code}`; }
  get hostRoom() { return `host:${this.code}`; }

  // ---------------- Kế hoạch các giai đoạn ----------------
  buildPlan() {
    let idx = this.questions.map((q, i) => i);
    if (this.settings.shuffleQuestions) idx = idx.sort(() => Math.random() - 0.5);
    if (this.settings.mode === 'classboss') return [{ stage: 'boss', qs: idx }];
    const sorted = idx.slice().sort((a, b) => this.questions[a].level - this.questions[b].level || 0);
    const n = sorted.length;
    let bossN = this.settings.bossQuestionCount > 0 ? Math.min(this.settings.bossQuestionCount, n) : Math.max(1, Math.round(n * 0.3));
    if (n >= 2 && bossN >= n) bossN = n - 1;
    const bossQs = sorted.slice(n - bossN);
    const rest = sorted.slice(0, n - bossN);
    const byLv = [1, 2, 3].map(l => rest.filter(i => this.questions[i].level === l));
    let groups;
    if (byLv.every(g => g.length > 0) || rest.length < 3) groups = byLv;
    else { const k = Math.ceil(rest.length / 3); groups = [rest.slice(0, k), rest.slice(k, 2 * k), rest.slice(2 * k)]; }
    const plan = [];
    if (groups[0].length) plan.push({ stage: 'village', qs: groups[0] });
    if (groups[1].length) plan.push({ stage: 'forest', qs: groups[1] });
    plan.push({ stage: 'shop', qs: [] });
    if (groups[2].length) plan.push({ stage: 'cave', qs: groups[2] });
    plan.push({ stage: 'boss', qs: bossQs });
    return plan;
  }
  get stage() { return this.plan[this.stageIdx]?.stage || (this.phase === 'victory' ? 'victory' : 'lobby'); }
  get currentQ() { return this.qIndex >= 0 ? this.questions[this.qIndex] : null; }
  qkey(i = this.qIndex) { return `${this.code}:${this.sessionId}:${i}`; }
  connectedPlayers() { return [...this.players.values()].filter(p => p.connected); }
  activeCount() { return Math.max(1, this.connectedPlayers().length || this.players.size); }

  // ---------------- Người chơi ----------------
  newPlayer({ name, studentCode, hero }) {
    const key = crypto.randomBytes(18).toString('base64url');
    const team = this.settings.mode === 'team' && this.phase !== 'lobby' ? this.smallestTeam() : -1;
    const info = stmt.insPlayer.run(this.sessionId, key, name, studentCode || '', hero, team, now());
    const p = {
      id: Number(info.lastInsertRowid), key, name, studentCode: studentCode || '', hero, team,
      socketId: null, connected: false, knowledge: 0, xp: 0, gold: 30, level: 1, energy: 0, hp: 100, maxHp: 100,
      streak: 0, bestStreak: 0, correct: 0, wrong: 0, answered: 0, totalTime: 0,
      equip: { weapon: 0, armor: 0, skill: 0, boots: 0 }, items: { shield: 0, potion: 1, thunder: 0, egg: 0 },
      buffs: { double: 0, crit: 0, splash: 0, dragon: 0, shielded: 0 }, aura: 0, dmgTotal: 0, lastAnswer: null,
    };
    this.players.set(p.id, p); this.byKey.set(key, p);
    return p;
  }
  smallestTeam() {
    const counts = Array(this.settings.teamCount).fill(0);
    for (const p of this.players.values()) if (p.team >= 0) counts[p.team]++;
    return counts.indexOf(Math.min(...counts));
  }
  autoTeams() {
    const list = [...this.players.values()].sort(() => Math.random() - 0.5);
    list.forEach((p, i) => { p.team = i % this.settings.teamCount; });
    this.persistAll(); this.pushState(); this.broadcastSelves();
  }
  power(p) { return 10 + p.equip.weapon * 6 + p.equip.armor * 3 + p.equip.skill * 4 + p.equip.boots * 2 + p.level * 2; }

  persist(p) {
    stmt.updPlayer.run(p.name, p.hero, p.team, Math.round(p.knowledge * 100) / 100, p.xp, p.gold, p.level, this.power(p), p.correct, p.wrong, p.answered, p.totalTime, p.id);
  }
  persistAll() { db.exec('BEGIN'); try { for (const p of this.players.values()) this.persist(p); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.error(e); } }

  join(socket, { name, studentCode, hero, key }) {
    this.lastActivity = now();
    let p = key ? this.byKey.get(key) : null;
    if (!p) {
      if (this.phase === 'ended') return { error: 'Trò chơi đã kết thúc.' };
      if (this.locked) return { error: 'Phòng đã khóa. Hãy nhờ giáo viên mở khóa.' };
      name = String(name || '').trim().slice(0, 40);
      if (!name) return { error: 'Vui lòng nhập họ tên.' };
      if (this.settings.requireStudentCode && !String(studentCode || '').trim()) return { error: 'Vui lòng nhập mã học sinh.' };
      if (!HEROES[hero]) hero = 'warrior';
      if (this.players.size >= 200) return { error: 'Phòng đã đủ 200 người chơi.' };
      p = this.newPlayer({ name, studentCode: String(studentCode || '').trim().slice(0, 30), hero });
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) { old.emit('kicked', { reason: 'Tài khoản này vừa đăng nhập ở thiết bị khác.' }); old.leave(this.rid); old.data.playerId = null; }
    }
    p.socketId = socket.id; p.connected = true;
    socket.join(this.rid); socket.data.room = this.code; socket.data.playerId = p.id;
    this.fx({ type: 'join', id: p.id });
    this.pushState();
    return { ok: true, key: p.key, playerId: p.id };
  }
  leave(socket) {
    const p = this.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) { p.connected = false; this.pushState(); this.maybeAllAnswered(); }
  }
  kick(id) {
    const p = this.players.get(id); if (!p) return;
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) { s.emit('kicked', { reason: 'Giáo viên đã mời bạn rời phòng (có thể do tên chưa đúng). Hãy tham gia lại.' }); s.leave(this.rid); }
    this.players.delete(id); this.byKey.delete(p.key);
    if (this.phase === 'lobby') stmt.delPlayer.run(id);
    this.pushState();
  }
  changeHero(p, hero) { if (HEROES[hero] && this.phase === 'lobby') { p.hero = hero; this.persist(p); this.pushState(); this.sendSelf(p); } }

  // ---------------- Điều khiển của giáo viên ----------------
  start() {
    if (this.phase !== 'lobby') return;
    if (!this.players.size) return { error: 'Chưa có học sinh nào tham gia.' };
    if (this.settings.mode === 'team') {
      const unassigned = [...this.players.values()].filter(p => p.team < 0 || p.team >= this.settings.teamCount);
      unassigned.sort(() => Math.random() - 0.5).forEach(p => { p.team = this.smallestTeam(); });
    }
    stmt.sessStatus.run('running', now(), null, 0, this.sessionId);
    this.persistAll();
    this.setPhase('intro', { duration: INTRO_MS });
    this.schedule(INTRO_MS, () => this.nextStage());
  }
  schedule(ms, fn) { clearTimeout(this.timer); this.timerFn = fn; this.timerAt = now() + ms; this.timer = setTimeout(() => { this.timer = null; if (!this.paused) fn(); }, ms); }
  pause() {
    if (this.paused || ['lobby', 'ended', 'victory'].includes(this.phase)) return;
    this.paused = true; this.pausedRemain = Math.max(0, (this.timerAt || now()) - now()); clearTimeout(this.timer);
    this.broadcastPhase(); this.pushState();
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.phase === 'question') this.deadline = now() + this.pausedRemain;
    if (this.phase === 'shop') this.shopUntil = now() + this.pausedRemain;
    if (this.timerFn && this.pausedRemain >= 0) this.schedule(this.pausedRemain, this.timerFn);
    this.broadcastPhase(); this.pushState();
  }
  setLock(v) { this.locked = !!v; this.pushState(); }
  next() {
    if (this.paused) return;
    // chống bấm đúp: lần bấm thứ hai ngay sau khi chuyển giai đoạn sẽ không bỏ qua câu hỏi vừa hiện
    if (now() - this.phaseAt < 1500 && ['question', 'reveal'].includes(this.phase)) return { error: 'Vừa chuyển câu, vui lòng bấm lại sau giây lát.' };
    if (['intro', 'stage_intro', 'shop', 'reveal', 'unity'].includes(this.phase)) { clearTimeout(this.timer); this.timerFn && this.timerFn(); }
    else if (this.phase === 'question') this.doReveal();
  }
  end() {
    clearTimeout(this.timer);
    if (this.phase !== 'victory') this.victory(false);
  }
  finish() {
    clearTimeout(this.timer); this.phase = 'ended'; this.persistAll();
    stmt.sessStatus.run('ended', now(), now(), this.bossDefeated ? 1 : 0, this.sessionId);
    this.broadcastPhase(); this.pushState();
  }

  // ---------------- Luồng giai đoạn & câu hỏi ----------------
  nextStage() {
    this.stageIdx++;
    const st = this.plan[this.stageIdx];
    if (!st) return this.victory(this.bossDefeated);
    this.qPos = -1;
    if (st.stage === 'shop') {
      this.shopUntil = now() + this.settings.shopSeconds * 1000;
      this.setPhase('shop', { duration: this.settings.shopSeconds * 1000 });
      this.schedule(this.settings.shopSeconds * 1000, () => this.nextStage());
      return;
    }
    if (st.stage === 'boss') {
      const n = this.activeCount();
      const hp = Math.round(n * st.qs.length * 100 * (this.settings.bossGoal / 100) * 1.35);
      this.boss = { hp, maxHp: hp, form: 1 };
      this.bossStats = { correctRatioSum: 0, answers: 0 };
    } else if (st.stage === 'cave') {
      this.door = { progress: 0, segments: st.qs.length };
    }
    this.setPhase('stage_intro', { duration: STAGE_INTRO_MS });
    this.schedule(STAGE_INTRO_MS, () => this.nextQuestion());
  }
  newMonster() {
    const pool = MONSTERS[this.stage] || ['slime'];
    const hp = Math.round(this.activeCount() * 100 * 0.8);
    this.monster = { kind: pool[(this.qPos) % pool.length], hp, maxHp: hp, count: this.stage === 'forest' ? 3 : 1 };
  }
  nextQuestion() {
    const st = this.plan[this.stageIdx];
    this.qPos++;
    if (this.round === 'bonus') {
      if (this.qPos >= this.bonusQs.length) return this.bossCheck(true);
      this.qIndex = this.bonusQs[this.qPos];
    } else {
      if (this.qPos >= st.qs.length) {
        if (st.stage === 'boss') return this.bossCheck(false);
        if (st.stage === 'cave') { this.fx({ type: 'door_open', progress: this.door.progress }); }
        return this.nextStage();
      }
      this.qIndex = st.qs[this.qPos];
    }
    if (st.stage !== 'boss' && st.stage !== 'cave') this.newMonster();
    if (st.stage === 'cave') this.monster = { kind: rnd(MONSTERS.cave), hp: 1, maxHp: 1, count: 1 };
    // hồi sức nhẹ cho anh hùng kiệt sức
    for (const p of this.players.values()) if (p.hp <= 0) p.hp = Math.round(p.maxHp * 0.3);
    this.answersThisQ = new Map();
    const q = this.currentQ;
    this.qStartedAt = now() + 600; // khoảng đệm hiển thị
    this.deadline = this.qStartedAt + q.time_limit * 1000;
    this.setPhase('question', {});
    this.schedule(this.deadline - now() + GRACE_MS, () => this.doReveal());
    this.broadcastSelves();
  }

  // ---------------- Nhận đáp án ----------------
  submit(p, { qIndex, answer }) {
    if (this.phase !== 'question' || this.paused) return { error: 'Hiện chưa nhận đáp án.' };
    if (qIndex !== this.qIndex) return { error: 'Câu hỏi đã thay đổi.' };
    if (this.answersThisQ.has(p.id)) return { error: 'Bạn đã gửi đáp án cho câu này.' };
    const t = now();
    if (t > this.deadline + GRACE_MS) return { error: 'Đã hết thời gian.' };
    let ansStr;
    try { ansStr = JSON.stringify(answer ?? null); } catch { return { error: 'Đáp án không hợp lệ.' }; }
    if (ansStr.length > 20000) return { error: 'Đáp án quá dài.' };
    const q = this.currentQ;
    const g = Q.grade(q, this.qkey(), answer);
    const timeMs = Math.max(0, Math.min(t, this.deadline) - this.qStartedAt);
    let points = 0, speed = 0;
    if (this.round === 'main' && !g.needsGrading) {
      points = q.points * g.ratio;
      if (this.settings.speedBonus && g.correct) speed = Math.round(q.points * 0.2 * Math.max(0, (this.deadline - t) / (q.time_limit * 1000)));
    }
    try {
      stmt.insAnswer.run(this.sessionId, p.id, this.qIndex, q.id || null, this.round === 'bonus' ? this.roundTag : 'main', ansStr, g.ratio, g.correct ? 1 : 0, points, speed, timeMs, g.needsGrading ? 1 : 0, t);
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) return { error: 'Bạn đã gửi đáp án cho câu này.' };
      throw e;
    }
    this.answersThisQ.set(p.id, { ...g, points, speed, timeMs, at: t, answer });
    this.lastActivity = t;
    this.fx({ type: 'answered', id: p.id });
    this.pushState();
    this.maybeAllAnswered();
    return { ok: true };
  }
  maybeAllAnswered() {
    if (this.phase !== 'question' || !this.settings.endWhenAllAnswered) return;
    const conn = this.connectedPlayers();
    if (conn.length && conn.every(p => this.answersThisQ.has(p.id))) {
      clearTimeout(this.timer);
      this.schedule(1200, () => this.doReveal());
    }
  }

  // ---------------- Công bố & chiến đấu ----------------
  doReveal() {
    if (this.phase !== 'question') return;
    clearTimeout(this.timer);
    const q = this.currentQ; const st = this.stage;
    const results = []; let totalDamage = 0; let correctCount = 0; const n = this.activeCount();
    const correctTimes = [];
    const mult = (this.mods.sleep ? 1.5 : 1) * (this.mods.frog ? 2 : 1);
    const consumedMods = { ...this.mods }; this.mods = {};

    for (const p of this.players.values()) {
      const a = this.answersThisQ.get(p.id);
      const r = { id: p.id, answered: !!a, ratio: 0, correct: false, knowledge: 0, xp: 0, gold: 0, energy: 0, damage: 0, levelUp: false, pending: false, crit: false, ult: false };
      if (a) {
        p.answered++; p.totalTime += a.timeMs;
        r.pending = a.needsGrading; r.ratio = a.ratio; r.correct = a.correct;
        if (this.round === 'main') { p.knowledge += a.points + a.speed; r.knowledge = a.points + a.speed; }
        if (a.needsGrading) { r.xp = 50; r.gold = 25; r.energy = 15; }
        else if (a.ratio > 0) {
          if (a.correct) { p.correct++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); correctCount++; correctTimes.push(a.at); }
          else { p.wrong++; p.streak = 0; }
          r.xp = Math.round(100 * a.ratio) + 20;
          r.gold = Math.round(50 * a.ratio) + (p.streak >= 3 ? 20 : 0);
          r.energy = Math.round(25 * a.ratio) + (p.streak >= 2 ? 10 : 0);
          // sát thương giải trí (không ảnh hưởng điểm kiến thức)
          let dmg = 100 * a.ratio * (1 + p.equip.weapon * 0.12 + p.level * 0.02 + p.equip.boots * 0.03);
          if (p.buffs.double) { dmg *= p.buffs.double; p.buffs.double = 0; r.skillHit = 'double'; }
          if (p.buffs.crit) { dmg *= p.buffs.crit; p.buffs.crit = 0; r.crit = true; }
          if (p.buffs.splash) { dmg *= p.buffs.splash; p.buffs.splash = 0; r.skillHit = 'splash'; }
          if (p.buffs.dragon > 0) { dmg *= 1.4; p.buffs.dragon--; r.dragon = true; }
          if (p.streak >= 3 && p.streak % 3 === 0) { dmg *= 1.5; r.ult = true; } // tuyệt kỹ liên hoàn
          if (p.hp <= 0) dmg *= 0.5;
          r.damage = Math.round(dmg * mult);
        } else { p.wrong++; p.streak = 0; r.xp = 20; r.energy = 5; }
        if (!a.correct && !a.needsGrading && a.ratio === 0) r.encourage = true;
      } else { p.streak = 0; }
      p.xp += r.xp; p.gold += r.gold; p.energy = Math.min(100, p.energy + r.energy);
      const newLv = 1 + Math.floor(p.xp / XP_PER_LEVEL);
      if (newLv > p.level) { p.level = newLv; r.levelUp = true; p.maxHp = 100 + p.equip.armor * 25 + (p.level - 1) * 5; p.hp = p.maxHp; }
      p.dmgTotal += r.damage; totalDamage += r.damage;
      p.lastAnswer = r;
      results.push(r);
    }

    // Kỹ năng liên hoàn: nhiều học sinh đúng trong khoảng 4 giây
    correctTimes.sort((a, b) => a - b);
    let maxWindow = 0;
    for (let i = 0, j = 0; i < correctTimes.length; i++) { while (correctTimes[i] - correctTimes[j] > 4000) j++; maxWindow = Math.max(maxWindow, i - j + 1); }
    const combo = maxWindow >= Math.max(3, Math.ceil(n * 0.3));
    if (combo) totalDamage = Math.round(totalDamage * 1.2);
    const answeredCount = results.filter(r => r.answered).length;
    const correctRate = Math.round(correctCount / n * 100);
    const unity = correctRate >= this.settings.unityThreshold;
    if (unity) totalDamage = Math.round(totalDamage * 1.5);

    const extra = {};
    if (st === 'boss' && this.boss) {
      const ratioSum = results.reduce((s, r) => s + (r.pending ? 0.5 : r.ratio), 0);
      this.bossStats.correctRatioSum += ratioSum; this.bossStats.answers += n;
      const isLast = this.round === 'bonus' ? this.qPos >= this.bonusQs.length - 1 : this.qPos >= this.plan[this.stageIdx].qs.length - 1;
      const floor = isLast ? 0 : Math.ceil(this.boss.maxHp * 0.05);
      const before = this.boss.hp;
      this.boss.hp = Math.max(floor, this.boss.hp - totalDamage);
      if (before > this.boss.maxHp * 0.25 && this.boss.hp <= this.boss.maxHp * 0.25 && this.boss.form === 1) {
        this.boss.form = 2; extra.transform = true;
      }
      // đòn phản công của Boss (giải trí): Khiên chặn sát thương
      extra.bossAttack = this.bossAttack(25);
    } else if (st === 'cave') {
      const ratioSum = results.reduce((s, r) => s + r.ratio, 0);
      this.door.progress = Math.min(1, this.door.progress + ratioSum / n / Math.max(1, this.door.segments));
      extra.door = this.door.progress;
      if (Math.random() < 0.5) extra.bossAttack = this.bossAttack(10, 3);
    } else if (this.monster) {
      this.monster.hp = Math.max(0, this.monster.hp - totalDamage);
      extra.monsterDefeated = this.monster.hp <= 0;
      if (Math.random() < 0.5) extra.bossAttack = this.bossAttack(10, 3);
      if (st === 'forest' && Math.random() < 0.35) extra.chest = this.chestDrop();
    }

    const dist = this.distribution(q);
    const summary = {
      qIndex: this.qIndex, stage: st, round: this.round, answeredCount, correctCount, correctRate, combo, unity, totalDamage,
      mods: consumedMods, ...extra, dist,
      reveal: Q.reveal(q, this.qkey()),
      boss: this.boss, monster: this.monster, door: this.door,
      results: results.filter(r => r.answered).map(r => ({ id: r.id, correct: r.correct, ratio: r.ratio, damage: r.damage, crit: r.crit, ult: r.ult, dragon: r.dragon, skillHit: r.skillHit, levelUp: r.levelUp })),
    };
    this.lastReveal = summary;
    this.history.push({ qIndex: this.qIndex, correctRate, answeredCount });
    this.persistAll();
    this.setPhase('reveal', { summary });
    // gửi kết quả riêng cho từng học sinh
    for (const r of results) {
      const p = this.players.get(r.id);
      if (p?.socketId) this.io.to(p.socketId).emit('result', { ...r, explanation: this.settings.showExplanation ? q.data.explanation : '', reveal: summary.reveal, combo, unity, mods: consumedMods });
    }
    this.broadcastSelves();
    // sự kiện bất ngờ (sau khi công bố, phù hợp bối cảnh)
    setTimeout(() => this.maybeRandomEvent(), 3500);
    if (this.settings.autoAdvance) this.schedule(this.settings.revealSeconds * 1000, () => this.nextQuestion());
    else { this.timerFn = () => this.nextQuestion(); this.timerAt = 0; }
  }

  bossAttack(dmg, maxTargets = 0) {
    let targets = [...this.players.values()];
    if (maxTargets) targets = targets.sort(() => Math.random() - 0.5).slice(0, maxTargets);
    const hit = [], blocked = [];
    for (const p of targets) {
      if (p.buffs.shielded > 0) { p.buffs.shielded--; blocked.push(p.id); continue; }
      p.hp = Math.max(0, p.hp - Math.round(dmg)); hit.push(p.id);
    }
    return { hit: maxTargets ? hit : hit.length, blocked: maxTargets ? blocked : blocked.length, targets: maxTargets ? targets.map(t => t.id) : null, dmg };
  }
  chestDrop() {
    const lucky = [...this.players.values()].filter(p => p.lastAnswer?.correct).sort(() => Math.random() - 0.5).slice(0, 5);
    const bonus = Math.round(30 * 1);
    for (const p of lucky) p.gold += Math.round(bonus * (p.equip.boots ? 1.1 : 1));
    return { ids: lucky.map(p => p.id), gold: bonus };
  }
  distribution(q) {
    const counts = {}; let correct = 0, partial = 0, wrong = 0, pending = 0;
    for (const a of this.answersThisQ.values()) {
      if (a.needsGrading) pending++; else if (a.correct) correct++; else if (a.ratio > 0) partial++; else wrong++;
      if (['single', 'media'].includes(q.type)) counts[a.answer] = (counts[a.answer] || 0) + 1;
      else if (q.type === 'multiple' && Array.isArray(a.answer)) a.answer.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
      else if (q.type === 'truefalse') { const k = String(a.answer === true || a.answer === 'true'); counts[k] = (counts[k] || 0) + 1; }
    }
    return { counts, correct, partial, wrong, pending, noAnswer: this.players.size - this.answersThisQ.size };
  }

  bossCheck(fromBonus) {
    const acc = this.bossStats.answers ? this.bossStats.correctRatioSum / this.bossStats.answers * 100 : 0;
    const reached = acc >= this.settings.bossGoal || (this.boss && this.boss.hp <= 0);
    if (reached) {
      this.bossDefeated = true; if (this.boss) this.boss.hp = 0;
      this.setPhase('unity', { accuracy: Math.round(acc), duration: 9000 });
      this.schedule(9000, () => this.victory(true));
    } else {
      this.setPhase('boss_fail', { accuracy: Math.round(acc), goal: this.settings.bossGoal, canBonus: this.bonusUsed < 2 });
      this.timerFn = null;
    }
  }
  bonusRound() {
    if (this.phase !== 'boss_fail') return;
    // chọn các câu có tỉ lệ đúng thấp nhất để thử thách bổ sung
    const rows = db.prepare(`SELECT q_index, AVG(ratio) r FROM answers WHERE session_id=? AND round='main' GROUP BY q_index ORDER BY r ASC LIMIT 3`).all(this.sessionId);
    this.bonusQs = rows.map(r => r.q_index).filter(i => this.questions[i] && this.questions[i].type !== 'essay');
    if (!this.bonusQs.length) this.bonusQs = this.plan[this.stageIdx].qs.slice(0, 2);
    this.bonusUsed++;
    this.round = 'bonus'; this.roundTag = `bonus${this.bonusUsed}`;
    this.bossStats = { correctRatioSum: 0, answers: 0 };
    this.qPos = -1;
    this.setPhase('stage_intro', { duration: 4000, bonus: true });
    this.schedule(4000, () => this.nextQuestion());
  }
  victory(defeated) {
    clearTimeout(this.timer); this.timerFn = null;
    this.bossDefeated = !!defeated;
    this.persistAll();
    stmt.sessStatus.run('ended', now(), now(), this.bossDefeated ? 1 : 0, this.sessionId);
    this.setPhase('victory', { defeated: this.bossDefeated, podium: this.leaderboard(5), teams: this.teamBoard(), classStats: this.classStats() });
    for (const p of this.players.values()) if (p.socketId) this.io.to(p.socketId).emit('final', this.personalFinal(p));
  }

  // ---------------- Sự kiện bất ngờ ----------------
  maybeRandomEvent() {
    if (!this.settings.randomEvents || this.phase !== 'reveal') return;
    if (now() - this.lastEventAt < 25000 || Math.random() > 0.35) return;
    let pool = RANDOM_EVENTS.slice();
    if (!['forest', 'village', 'boss', 'cave'].includes(this.stage)) pool = pool.filter(e => !['monster_sleep', 'frog', 'dragon_ally'].includes(e));
    if (this.stage === 'cave') pool = pool.filter(e => e !== 'frog');
    this.triggerEvent(rnd(pool));
  }
  triggerEvent(type) {
    if (!EVENTS[type] || ['lobby', 'ended', 'intro'].includes(this.phase)) return;
    this.lastEventAt = now(); this.eventCount++;
    const ev = { type, ...EVENTS[type], at: now() };
    const all = [...this.players.values()];
    switch (type) {
      case 'gold_rain': ev.gold = 40; all.forEach(p => { p.gold += 40; }); break;
      case 'secret_shop': this.secretShopUntil = now() + 30000; ev.until = this.secretShopUntil; ev.discount = 40; break;
      case 'legendary_chest': case 'mystery_box': {
        ev.gifts = {};
        all.forEach(p => { const it = rnd(ITEM_KEYS); p.items[it]++; ev.gifts[p.id] = it; });
        break;
      }
      case 'monster_sleep': this.mods.sleep = true; break;
      case 'frog': this.mods.frog = true; break;
      case 'glow_up': all.forEach(p => { p.aura = Math.max(p.aura, 1); }); break;
      case 'dragon_ally': {
        if (this.boss && this.stage === 'boss') { const d = Math.round(this.boss.maxHp * 0.05); this.boss.hp = Math.max(Math.ceil(this.boss.maxHp * 0.05), this.boss.hp - d); ev.damage = d; }
        all.forEach(p => { p.buffs.dragon = Math.max(p.buffs.dragon, 1); });
        break;
      }
      case 'boss_roar': ev.attack = this.bossAttack(15); break;
      case 'team_combo': all.forEach(p => { p.energy = Math.min(100, p.energy + 20); }); break;
    }
    ev.boss = this.boss;
    this.io.to(this.rid).emit('event', ev);
    this.io.to(this.hostRoom).emit('event', ev);
    this.broadcastSelves(); this.pushState();
  }

  // ---------------- Kỹ năng, cửa hàng, vật phẩm ----------------
  canAct() { return !['lobby', 'intro', 'ended', 'victory'].includes(this.phase); }
  allies(p, max) {
    let list = [...this.players.values()].filter(o => o.id !== p.id);
    if (this.settings.mode === 'team') list = list.filter(o => o.team === p.team);
    else list = list.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, max);
    return list;
  }
  useSkill(p, kind) {
    if (!this.canAct()) return { error: 'Chưa thể dùng kỹ năng lúc này.' };
    if (p.level < 2 && kind === 'skill') return { error: 'Đạt cấp 2 để mở khóa kỹ năng.' };
    const cost = kind === 'ult' ? 100 : Math.max(25, 50 - p.equip.skill * 8);
    if (p.energy < cost) return { error: `Cần ${cost} năng lượng.` };
    p.energy -= cost;
    const lv = 1 + p.equip.skill * 0.25; const u = kind === 'ult';
    const fx = { type: 'skill', id: p.id, hero: p.hero, kind, targets: [] };
    switch (p.hero) {
      case 'warrior': p.buffs.double = (u ? 3 : 2) * lv; break;
      case 'mage': p.buffs.splash = (u ? 2.5 : 1.5) * lv; break;
      case 'archer': p.buffs.crit = (u ? 2.5 : 1.8) * lv; break;
      case 'guardian': {
        const t = u ? [...this.players.values()] : [p, ...this.allies(p, 5)];
        t.forEach(o => { o.buffs.shielded = Math.max(o.buffs.shielded, u ? 2 : 1); }); fx.targets = t.map(o => o.id); break;
      }
      case 'healer': {
        const t = u ? [...this.players.values()] : [p, ...this.allies(p, 6)];
        t.forEach(o => { o.hp = o.maxHp; if (o !== p) o.energy = Math.min(100, o.energy + (u ? 30 : 15)); }); fx.targets = t.map(o => o.id); break;
      }
      case 'dragon': p.buffs.dragon = u ? 3 : 2; break;
    }
    this.fx(fx); this.sendSelf(p);
    for (const id of fx.targets) { const o = this.players.get(id); if (o && o !== p) this.sendSelf(o, { buffFrom: { name: p.name, hero: p.hero } }); }
    return { ok: true };
  }
  shopOpen() { return this.phase === 'shop' || now() < this.secretShopUntil; }
  buy(p, key) {
    if (!this.shopOpen()) return { error: 'Cửa hàng đang đóng.' };
    const it = SHOP[key]; if (!it) return { error: 'Vật phẩm không tồn tại.' };
    const disc = now() < this.secretShopUntil ? 0.6 : 1;
    let price;
    if (it.kind === 'upgrade') { const lv = p.equip[key]; if (lv >= it.max) return { error: 'Đã nâng cấp tối đa.' }; price = it.prices[lv]; }
    else price = it.price;
    price = Math.round(price * disc);
    if (p.gold < price) return { error: 'Không đủ vàng. Hãy trả lời đúng để kiếm thêm!' };
    p.gold -= price;
    let got = key;
    if (it.kind === 'upgrade') {
      p.equip[key]++;
      if (key === 'armor') { p.maxHp = 100 + p.equip.armor * 25 + (p.level - 1) * 5; p.hp = p.maxHp; }
    } else if (key === 'chest') {
      got = rnd([...ITEM_KEYS, 'aura']);
      if (got === 'aura') p.aura = 2; else p.items[got]++;
    } else p.items[key]++;
    this.persist(p);
    this.fx({ type: it.kind === 'upgrade' ? 'upgrade' : key === 'chest' ? 'chest' : 'buy', id: p.id, item: key, got });
    this.sendSelf(p);
    return { ok: true, got };
  }
  useItem(p, key) {
    if (!this.canAct()) return { error: 'Chưa thể dùng vật phẩm lúc này.' };
    if (!ITEM_KEYS.includes(key) || !(p.items[key] > 0)) return { error: 'Bạn không có vật phẩm này.' };
    p.items[key]--;
    if (key === 'shield') p.buffs.shielded = Math.max(1, p.buffs.shielded + 1);
    if (key === 'potion') { p.hp = p.maxHp; p.energy = Math.min(100, p.energy + 40); }
    if (key === 'thunder') p.buffs.splash = Math.max(p.buffs.splash, 1.5);
    if (key === 'egg') p.buffs.dragon = Math.max(p.buffs.dragon, 1);
    this.fx({ type: 'item', id: p.id, item: key });
    this.sendSelf(p);
    return { ok: true };
  }
  gift(p, toId, amount) {
    if (this.settings.mode !== 'team') return { error: 'Chỉ tặng vàng trong chế độ đồng đội.' };
    const o = this.players.get(Number(toId)); amount = Math.floor(+amount);
    if (!o || o.team !== p.team || o === p) return { error: 'Chỉ tặng cho đồng đội.' };
    if (!(amount > 0) || amount > p.gold) return { error: 'Số vàng không hợp lệ.' };
    p.gold -= amount; o.gold += amount;
    this.fx({ type: 'gift', id: p.id, to: o.id, amount });
    this.sendSelf(p); this.sendSelf(o, { giftFrom: { name: p.name, amount } });
    return { ok: true };
  }

  // ---------------- Bảng xếp hạng & thống kê ----------------
  leaderboard(limit = 10) {
    return [...this.players.values()]
      .sort((a, b) => b.knowledge - a.knowledge || b.correct - a.correct || a.totalTime - b.totalTime)
      .slice(0, limit).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, hero: p.hero, knowledge: Math.round(p.knowledge), correct: p.correct, level: p.level, team: p.team }));
  }
  teamBoard() {
    if (this.settings.mode !== 'team') return null;
    const teams = [];
    for (let t = 0; t < this.settings.teamCount; t++) {
      const m = [...this.players.values()].filter(p => p.team === t);
      if (!m.length) continue;
      const avg = m.reduce((s, p) => s + p.knowledge, 0) / m.length;
      teams.push({ team: t, name: TEAM_NAMES[t], members: m.length, avg: Math.round(avg), power: m.reduce((s, p) => s + this.power(p), 0) });
    }
    return teams.sort((a, b) => b.avg - a.avg);
  }
  classStats() {
    const ps = [...this.players.values()];
    const answered = ps.reduce((s, p) => s + p.answered, 0);
    const correct = ps.reduce((s, p) => s + p.correct, 0);
    return { players: ps.length, accuracy: answered ? Math.round(correct / answered * 100) : 0, questions: this.history.length, totalDamage: ps.reduce((s, p) => s + p.dmgTotal, 0) };
  }
  personalFinal(p) {
    const rank = this.leaderboard(1000).findIndex(x => x.id === p.id) + 1;
    return { knowledge: Math.round(p.knowledge), correct: p.correct, wrong: p.wrong, answered: p.answered, bestStreak: p.bestStreak, level: p.level, gold: p.gold, damage: p.dmgTotal, rank: rank <= 10 ? rank : null, defeated: this.bossDefeated, teams: this.teamBoard(), team: p.team };
  }

  // ---------------- Đồng bộ trạng thái ----------------
  phasePayload(extra = {}) {
    const q = this.currentQ;
    const st = this.plan[this.stageIdx];
    const base = {
      phase: this.phase, stage: this.stage, stageName: STAGES[this.stage]?.name, paused: this.paused, serverNow: now(),
      mode: this.settings.mode, round: this.round, locked: this.locked,
      stageIndex: this.stageIdx, stages: this.plan.map(s => s.stage),
      qPos: this.qPos, qTotal: this.round === 'bonus' ? this.bonusQs?.length : st?.qs?.length || 0,
      qNumber: this.history.length + (this.phase === 'question' ? 1 : 0), qGrand: this.questions.length,
      boss: this.boss, monster: this.monster, door: this.door,
      shopOpen: this.shopOpen(), shopUntil: this.phase === 'shop' ? this.shopUntil : this.secretShopUntil, secretShop: now() < this.secretShopUntil,
      teamNames: TEAM_NAMES.slice(0, this.settings.teamCount), setTitle: this.setTitle,
      leaderboardVisible: this.leaderboardVisible,
      ...extra,
    };
    if (this.phase === 'question' && q) {
      base.qIndex = this.qIndex; base.question = Q.sanitize(q, this.qkey());
      base.startsAt = this.qStartedAt; base.deadline = this.deadline;
      base.remaining = this.paused ? this.pausedRemain : undefined;
    }
    if (this.phase === 'reveal' && this.lastReveal) { base.qIndex = this.qIndex; base.question = Q.sanitize(q, this.qkey()); }
    if (this.paused) base.remaining = this.pausedRemain;
    return base;
  }
  setPhase(phase, extra) {
    this.phase = phase; this.phaseExtra = extra || {}; this.phaseAt = now();
    this.broadcastPhase(); this.pushState(true);
  }
  broadcastPhase() {
    const payload = this.phasePayload(this.phaseExtra);
    // học sinh: không nhận summary đầy đủ (kết quả riêng gửi qua 'result')
    const forPlayers = { ...payload };
    if (forPlayers.summary) forPlayers.summary = { ...forPlayers.summary, results: undefined };
    this.io.to(this.rid).emit('phase', forPlayers);
    this.io.to(this.hostRoom).emit('phase', payload);
  }
  selfPayload(p) {
    const team = p.team >= 0 ? { index: p.team, name: TEAM_NAMES[p.team], mates: [...this.players.values()].filter(o => o.team === p.team && o.id !== p.id).map(o => ({ id: o.id, name: o.name, hero: o.hero })) } : null;
    return {
      id: p.id, name: p.name, hero: p.hero, knowledge: Math.round(p.knowledge), xp: p.xp, xpNext: p.level * XP_PER_LEVEL, gold: p.gold, level: p.level,
      energy: p.energy, hp: p.hp, maxHp: p.maxHp, streak: p.streak, power: this.power(p), equip: p.equip, items: p.items, buffs: p.buffs, aura: p.aura,
      correct: p.correct, wrong: p.wrong, team, answeredCurrent: this.answersThisQ.has(p.id) && this.phase === 'question',
      skillCost: Math.max(25, 50 - p.equip.skill * 8), skillUnlocked: p.level >= 2,
    };
  }
  sendSelf(p, extra) { if (p.socketId) this.io.to(p.socketId).emit('self', { ...this.selfPayload(p), ...(extra || {}) }); }
  broadcastSelves() { for (const p of this.players.values()) this.sendSelf(p); }
  fx(ev) { this.io.to(this.hostRoom).emit('fx', ev); }

  hostState() {
    return {
      code: this.code, sessionId: this.sessionId, setTitle: this.setTitle, settings: this.settings, phase: this.phase, paused: this.paused, locked: this.locked,
      stage: this.stage, stages: this.plan.map(s => ({ stage: s.stage, count: s.qs.length })), stageIdx: this.stageIdx,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, hero: p.hero, team: p.team, level: p.level, equip: p.equip, aura: p.aura, hp: p.hp, maxHp: p.maxHp, energy: p.energy,
        connected: p.connected, answered: this.answersThisQ.has(p.id), shielded: p.buffs.shielded > 0, dragon: p.buffs.dragon > 0, studentCode: p.studentCode,
      })),
      answeredCount: this.answersThisQ.size, connectedCount: this.connectedPlayers().length,
      leaderboard: this.leaderboardVisible ? this.leaderboard(10) : null, teams: this.teamBoard(), teamNames: TEAM_NAMES.slice(0, this.settings.teamCount),
      boss: this.boss, monster: this.monster, door: this.door, history: this.history, classStats: this.classStats(),
      leaderboardVisible: this.leaderboardVisible,
    };
  }
  // gom cập nhật để không quá tải với lớp đông
  pushState(immediate) {
    if (immediate) { clearTimeout(this._stateTimer); this._stateTimer = null; this.io.to(this.hostRoom).emit('state', this.hostState()); return; }
    if (this._stateTimer) return;
    this._stateTimer = setTimeout(() => { this._stateTimer = null; this.io.to(this.hostRoom).emit('state', this.hostState()); }, 250);
  }
  hostQuestion() {
    // câu hỏi đầy đủ cho màn hình giáo viên (đáp án chỉ gửi khi công bố)
    return this.currentQ ? Q.sanitize(this.currentQ, this.qkey()) : null;
  }
}

module.exports = { Room, TEAM_NAMES };
