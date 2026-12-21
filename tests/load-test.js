// Kiểm thử tải: 1 giáo viên + N học sinh mô phỏng chơi trọn một ván qua HTTP và Socket.IO thật.
// Chỉ dùng cho kiểm thử – các phòng chơi thực tế không bao giờ có học sinh ảo.
// Cách dùng: node tests/load-test.js [URL] [số học sinh]   (mặc định http://localhost:3000, 60)
'use strict';
const { io } = require('socket.io-client');

const BASE = process.argv[2] || process.env.TEST_URL || 'http://localhost:3000';
const N = +(process.argv[3] || process.env.PLAYERS || 60);
const HEROES = ['warrior', 'mage', 'archer', 'guardian', 'healer', 'dragon'];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lat = { answer: [], join: [], phase: [] };
const stats = { answers: 0, rejected: 0, errors: [], reconnects: 0, phases: {}, dupBlocked: 0 };

let cookie = '';
async function http(path, opts = {}) {
  const r = await fetch(BASE + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  if (!r.ok) throw new Error(`${path}: ${data.error || r.status}`);
  return { data, ct, size: data.byteLength };
}
const emit = (s, ev, arg) => new Promise((res) => s.emit(ev, arg, res));

function randomAnswer(q) {
  const r = Math.random() < 0.6; // 60% cố gắng "đúng" một phần ngẫu nhiên
  switch (q.type) {
    case 'single': case 'media': return pick(q.options).id;
    case 'multiple': return q.options.filter(() => Math.random() < 0.5).map(o => o.id).concat(q.options[0].id).filter((v, i, a) => a.indexOf(v) === i);
    case 'truefalse': return Math.random() < 0.5;
    case 'tfgroup': return q.statements.map(() => Math.random() < 0.5);
    case 'short': return r ? '96' : 'không biết';
    case 'fill': return Array(q.blankCount).fill(0).map(() => pick(['Hà Nội', 'Hồ Chí Minh', 'abc']));
    case 'match': { const rights = q.rights.map(x => x.id).sort(() => Math.random() - 0.5); return Object.fromEntries(q.lefts.map((l, i) => [l.id, rights[i]])); }
    case 'dragdrop': return Object.fromEntries(q.items.map(it => [it.id, Math.floor(Math.random() * q.categories.length)]));
    case 'order': return q.items.map(i => i.id).sort(() => Math.random() - 0.5);
    case 'hotspot': return { x: Math.random() * 100, y: Math.random() * 100 };
    case 'essay': return 'Em sẽ nhặt rác và tiết kiệm điện ở lớp học.';
  }
  return null;
}

async function main() {
  console.log(`Máy chủ: ${BASE} • Học sinh mô phỏng: ${N}`);
  // TEACHER_EMAIL/TEACHER_PASS: dùng tài khoản có sẵn; nếu không có thì tự tạo tài khoản kiểm thử mới
  if (process.env.TEACHER_EMAIL) await http('/api/auth/login', { method: 'POST', body: { email: process.env.TEACHER_EMAIL, password: process.env.TEACHER_PASS } });
  else await http('/api/auth/register', { method: 'POST', body: { email: `kiemthu${Date.now()}@truong.edu.vn`, name: 'Giáo viên kiểm thử', password: 'matkhau123' } });
  const sets = (await http('/api/sets')).data; const set = sets[0];
  console.log(`Bộ câu hỏi mẫu: "${set.title}" – ${set.count} câu`);
  const room = (await http('/api/rooms', { method: 'POST', body: { setId: set.id, settings: { mode: 'team', teamCount: 4, shopSeconds: 15, randomEvents: true, bossGoal: +(process.env.BOSS_GOAL || 70) } } })).data;
  const info = (await http(`/api/rooms/${room.code}/info`)).data;
  console.log(`Phòng ${room.code} • link ${info.url} • QR ${info.qr.length} ký tự`);

  // màn hình giáo viên
  const host = io(BASE, { transports: ['websocket'], extraHeaders: { cookie } });
  let hostPhase = null; let hostState = null;
  host.on('phase', p => { hostPhase = p; stats.phases[p.phase] = (stats.phases[p.phase] || 0) + 1; });
  host.on('state', s => { hostState = s; });
  await new Promise(r => host.on('connect', r));
  const hj = await emit(host, 'host:join', room.code); if (hj.error) throw new Error(hj.error);

  // học sinh
  const players = [];
  await Promise.all([...Array(N)].map(async (_, i) => {
    await sleep(i * 15);
    const s = io(BASE, { transports: ['websocket'], reconnectionDelay: 300 });
    const p = { s, i, key: null, phase: null, self: null, results: 0, finals: 0 };
    s.on('phase', ph => { p.phase = ph; if (ph.phase === 'question') { const d = Date.now() - ph.serverNow; lat.phase.push(Math.max(0, d)); } });
    s.on('self', x => { p.self = x; }); s.on('result', () => { p.results++; }); s.on('final', () => { p.finals++; });
    await new Promise(r => s.on('connect', r));
    const t = Date.now();
    const r = await emit(s, 'player:join', { code: room.code, name: `Học sinh ${String(i + 1).padStart(2, '0')}`, studentCode: `HS${1000 + i}`, hero: HEROES[i % 6] });
    lat.join.push(Date.now() - t);
    if (r.error) stats.errors.push('join: ' + r.error); else p.key = r.key;
    s.on('connect', async () => { stats.reconnects++; await emit(s, 'player:join', { code: room.code, key: p.key }); });
    players.push(p);
  }));
  await sleep(600);
  console.log(`Đã tham gia: ${hostState?.players.length} / ${N} (kết nối ${hostState?.connectedCount})`);
  if (hostState.players.length !== N) stats.errors.push('Thiếu người chơi trong phòng');

  // kiểm tra học sinh không thể gọi lệnh giáo viên
  const forged = await emit(players[0].s, 'host:start'); if (!forged.error) stats.errors.push('Học sinh gọi được lệnh giáo viên!');

  const st = await emit(host, 'host:start'); if (st?.error) throw new Error(st.error);
  const answered = new Set(); let lastQ = ''; let disconnectedOnce = false; const t0 = Date.now();
  while (Date.now() - t0 < 10 * 60e3) {
    await sleep(150);
    const ph = hostPhase; if (!ph) continue;
    if (['intro', 'stage_intro'].includes(ph.phase)) { await emit(host, 'host:next'); await sleep(300); continue; }
    if (ph.phase === 'shop') {
      await Promise.all(players.map(p => emit(p.s, 'player:buy', pick(['weapon', 'armor', 'potion', 'shield', 'boots']))));
      await emit(host, 'host:next'); await sleep(300); continue;
    }
    if (ph.phase === 'question') {
      const key = `${ph.qIndex}:${ph.round}`; if (key === lastQ) continue; lastQ = key;
      // giả lập rớt mạng & kết nối lại giữa trận
      if (!disconnectedOnce && ph.stage === 'forest') { disconnectedOnce = true; players.slice(0, 5).forEach(p => { p.s.io.engine.close(); }); }
      await sleep(200);
      await Promise.all(players.map(async (p, i) => {
        await sleep(Math.random() * 1500);
        const q = (p.phase && p.phase.qIndex === ph.qIndex && p.phase.question) || ph.question;
        if (q && JSON.stringify(q).match(/"correct"/)) stats.errors.push('LỘ ĐÁP ÁN trong câu hỏi gửi học sinh!');
        const t = Date.now(); const r = await emit(p.s, 'player:answer', { qIndex: ph.qIndex, answer: randomAnswer(q) });
        lat.answer.push(Date.now() - t);
        if (r.error) stats.rejected++; else stats.answers++;
        if (i < 3 && !r.error) { const dup = await emit(p.s, 'player:answer', { qIndex: ph.qIndex, answer: randomAnswer(q) }); if (dup.error) stats.dupBlocked++; else stats.errors.push('Gửi đáp án 2 lần được chấp nhận!'); }
        if (Math.random() < 0.15) await emit(p.s, 'player:skill', 'skill');
        if (Math.random() < 0.05) await emit(p.s, 'player:item', 'potion');
      }));
      answered.add(key);
      continue;
    }
    if (ph.phase === 'reveal') { await sleep(400); await emit(host, 'host:next'); await sleep(200); continue; }
    if (ph.phase === 'boss_fail') { console.log(`  Boss chưa bị hạ (độ chính xác ${ph.accuracy}%) → thử thách bổ sung`); if (ph.canBonus) await emit(host, 'host:bonus'); else await emit(host, 'host:end'); await sleep(300); continue; }
    if (ph.phase === 'unity') { await emit(host, 'host:next'); await sleep(300); continue; }
    if (ph.phase === 'victory') break;
  }
  await sleep(1000);
  const finals = players.filter(p => p.finals > 0).length;
  console.log(`Kết thúc ở giai đoạn: ${hostPhase.phase} • Boss bị hạ: ${hostPhase.defeated} • ${answered.size} câu đã chơi`);
  console.log(`Học sinh nhận kết quả cuối: ${finals}/${N} • kết nối lại: ${stats.reconnects}`);
  await emit(host, 'host:finish');

  // báo cáo & xuất tệp
  const rep = (await http(`/api/sessions/${room.sessionId}/report`)).data;
  console.log(`Báo cáo: ${rep.players.length} học sinh • độ chính xác ${rep.summary.accuracy}% • ${rep.questions.length} câu • ${rep.essays.length} bài tự luận`);
  for (const f of ['xlsx', 'csv', 'pdf']) { const r = await http(`/api/sessions/${room.sessionId}/export.${f}`); console.log(`  Xuất ${f.toUpperCase()}: ${r.size} byte (${r.ct})`); if (r.size < 200) stats.errors.push('Tệp xuất quá nhỏ: ' + f); }
  if (rep.essays[0]) { await http(`/api/answers/${rep.essays[0].answerId}/grade`, { method: 'POST', body: { points: 80, comment: 'Tốt' } }); console.log('  Chấm tự luận: OK'); }

  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0; };
  console.log('\n===== KẾT QUẢ KIỂM THỬ TẢI =====');
  console.log(`Lượt trả lời được chấp nhận: ${stats.answers} • bị từ chối: ${stats.rejected} • chặn gửi lặp: ${stats.dupBlocked}`);
  console.log(`Độ trễ tham gia  : trung vị ${pct(lat.join, 0.5)} ms • p95 ${pct(lat.join, 0.95)} ms`);
  console.log(`Độ trễ gửi đáp án: trung vị ${pct(lat.answer, 0.5)} ms • p95 ${pct(lat.answer, 0.95)} ms • tối đa ${Math.max(...lat.answer)} ms`);
  console.log(`Các giai đoạn máy chủ phát: ${JSON.stringify(stats.phases)}`);
  console.log(stats.errors.length ? `LỖI (${stats.errors.length}):\n - ${[...new Set(stats.errors)].join('\n - ')}` : 'Không phát hiện lỗi.');
  players.forEach(p => p.s.close()); host.close();
  process.exit(stats.errors.length ? 1 : 0);
}
main().catch(e => { console.error('THẤT BẠI:', e); process.exit(1); });
