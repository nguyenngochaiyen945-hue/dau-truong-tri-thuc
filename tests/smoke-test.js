// Kiểm thử nhanh toàn hệ thống: khởi động máy chủ trên CSDL tạm, kiểm tra API, chấm điểm 12 dạng câu hỏi,
// chống lộ đáp án, nhập/xuất tệp, tự học và một ván chơi ngắn qua Socket.IO.
// Chạy: npm test
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { io } = require('socket.io-client');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'dttt-'));
process.env.DATA_DIR = DATA; // máy chủ và bài kiểm thử dùng chung khóa mã hóa trong thư mục dữ liệu tạm
const Q = require('../server/questions.js');
let pass = 0, fail = 0; let cookie = '';
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ĐẠT  ', name); } else { fail++; console.log('  LỖI  ', name, extra); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function http(p, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(BASE + p, { method: opts.method || 'GET', headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), cookie }, body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const emit = (s, ev, arg) => new Promise((res) => s.emit(ev, arg, res));

function correctAnswer(q, key) {
  const d = q.data; const t = (k, i) => Q.tok(key, k, i);
  switch (q.type) {
    case 'single': case 'media': return t('opt', d.correct);
    case 'multiple': return d.correct.map(i => t('opt', i));
    case 'truefalse': return d.correct;
    case 'tfgroup': return d.statements.map(s => s.correct);
    case 'short': return d.accepted[0];
    case 'fill': return Q.parseBlanks(d.text).blanks.map(b => b[0]);
    case 'match': return Object.fromEntries(d.pairs.map((_, i) => [t('L', i), t('R', i)]));
    case 'dragdrop': return Object.fromEntries(d.items.map((it, i) => [t('I', i), it.cat]));
    case 'order': return d.items.map((_, i) => t('O', i));
    case 'hotspot': return { x: d.regions[0].x, y: d.regions[0].y };
    case 'essay': return 'Bài làm tự luận';
  }
}

async function main() {
  const srv = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch { } await sleep(150); }
    console.log('1. Máy chủ & trang');
    for (const p of ['/', '/giao-vien', '/play', '/tu-hoc', '/health', '/vendor/three/build/three.module.js', '/socket.io/socket.io.esm.min.js']) { const r = await http(p); ok(r.status === 200, `GET ${p}`, r.status); }

    console.log('2. Tài khoản giáo viên');
    ok((await http('/api/sets')).status === 401, 'Chưa đăng nhập thì không xem được bộ câu hỏi');
    const reg = await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'Cô Mai', password: 'matkhau123' } });
    ok(reg.data.ok, 'Đăng ký');
    ok((await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'X', password: 'matkhau123' } })).status >= 400, 'Không đăng ký trùng email');
    await http('/api/auth/logout', { method: 'POST' }); cookie = '';
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'sai' } })).status >= 400, 'Sai mật khẩu bị từ chối');
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'matkhau123' } })).data.ok, 'Đăng nhập');
    ok((await http('/api/auth/me')).data.name === 'Cô Mai', 'Thông tin tài khoản');

    console.log('3. Ngân hàng câu hỏi & 12 dạng câu hỏi');
    const sets = (await http('/api/sets')).data; ok(sets.length === 1 && sets[0].count === 14, 'Bộ câu hỏi mẫu 14 câu');
    const full = (await http(`/api/sets/${sets[0].id}`)).data; const qs = full.questions || full;
    const types = new Set(qs.map(q => q.type)); ok(types.size === 12, 'Bộ mẫu có đủ 12 dạng', [...types].join(','));
    for (const q of qs) {
      const key = 'test:' + q.id; const san = JSON.stringify(Q.sanitize(q, key));
      const leak = /"correct"|"accepted"|"regions"|"explanation"|"cat"\s*:/.test(san) || (q.type === 'fill' && san.includes('|'));
      ok(!leak, `[${q.type}] câu hỏi gửi học sinh không chứa đáp án`);
      const g = Q.grade(q, key, correctAnswer(q, key));
      if (q.type === 'essay') ok(g.needsGrading, '[essay] chuyển giáo viên chấm'); else ok(g.correct, `[${q.type}] chấm đúng khi trả lời đúng`, JSON.stringify(g));
      if (!['essay', 'truefalse'].includes(q.type)) { const w = Q.grade(q, key, q.type === 'hotspot' ? { x: -50, y: -50 } : null); ok(w.ratio === 0, `[${q.type}] chấm sai khi bỏ trống`); }
    }
    const created = await http('/api/sets', { method: 'POST', body: { title: 'Bộ kiểm thử', subject: 'Toán', grade: 'Lớp 7' } });
    const sid = created.data.id; ok(sid, 'Tạo bộ câu hỏi');
    const add = await http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'single', level: 2, points: 150, time_limit: 25, data: { text: 'Tính $\\sqrt{16}$', options: [{ text: '2' }, { text: '4' }, { text: '8' }], correct: 1, explanation: 'Vì 4·4 = 16' } } });
    ok(add.data.id, 'Thêm câu hỏi có công thức');
    ok((await http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'single', data: { text: '', options: [] } } })).status >= 400, 'Từ chối câu hỏi không hợp lệ');
    ok((await http(`/api/questions/${add.data.id}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản câu hỏi');
    ok((await http(`/api/sets/${sid}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản bộ câu hỏi');

    console.log('4. Nhập/xuất tệp');
    const tpl = await http('/api/import/template'); ok(tpl.status === 200 && tpl.data.length > 5000, 'Tải tệp Excel mẫu');
    const fd = new FormData(); fd.append('file', new Blob([tpl.data]), 'mau.xlsx');
    const parsed = await http('/api/import/parse', { method: 'POST', body: fd }); ok(parsed.data.questions?.length >= 8, 'Đọc lại tệp Excel mẫu', JSON.stringify(parsed.data.errors || '').slice(0, 200));
    const fd2 = new FormData(); fd2.append('text', 'Câu 1: Thủ đô của Việt Nam là?\nA. Huế\n*B. Hà Nội\nC. Đà Nẵng\nGiải thích: Hà Nội.\n\nCâu 2: 2 + 2 = ?\nĐáp án: 4\nDạng: Trả lời ngắn');
    const pw = await http('/api/import/parse', { method: 'POST', body: fd2 }); ok(pw.data.questions?.length === 2 && pw.data.questions[0].data.correct === 1, 'Nhập văn bản dán từ Word');
    const csv = new FormData(); csv.append('file', new Blob(['\ufeffSTT,Dạng câu hỏi,Mức độ,Nội dung câu hỏi,Phương án A,Phương án B,Phương án C,Phương án D,Phương án E,Phương án F,Đáp án đúng,Giải thích,Thời gian (giây),Điểm\n1,Một đáp án,Nhận biết,5 x 5 = ?,10,25,30,,,,B,,20,100\n']), 'cau-hoi.csv');
    const pc = await http('/api/import/parse', { method: 'POST', body: csv }); ok(pc.data.questions?.length === 1, 'Nhập tệp CSV', JSON.stringify(pc.data).slice(0, 200));
    const CFB = require('xlsx').CFB; const z = CFB.utils.cfb_new();
    CFB.utils.cfb_add(z, 'word/document.xml', Buffer.from('<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Câu 1: Số nào chia hết cho 3?</w:t></w:r></w:p><w:p><w:r><w:t>A. 10</w:t></w:r></w:p><w:p><w:r><w:t>*B. 12</w:t></w:r></w:p></w:body></w:document>'));
    const fd3 = new FormData(); fd3.append('file', new Blob([CFB.write(z, { fileType: 'zip', type: 'buffer' })]), 'de-on-tap.docx');
    const pd = await http('/api/import/parse', { method: 'POST', body: fd3 }); ok(pd.data.questions?.length === 1 && pd.data.questions[0].data.correct === 1, 'Nhập tệp Word .docx', JSON.stringify(pd.data).slice(0, 200));
    ok((await http(`/api/sets/${sid}/questions/bulk`, { method: 'POST', body: { questions: pw.data.questions } })).status === 200, 'Lưu câu hỏi đã nhập');

    console.log('5. Tự học');
    const pr = (await http(`/api/sets/${sets[0].id}/practice`, { method: 'POST', body: { enabled: true } })).data; ok(pr.code, 'Bật link tự học');
    const pset = (await http(`/api/practice/${pr.code}`)).data; ok(pset.questions?.length === 14 && !JSON.stringify(pset).includes('"correct"'), 'Học sinh tải bộ tự học không kèm đáp án');
    const q0 = qs[0]; const chk = (await http(`/api/practice/${pr.code}/check`, { method: 'POST', body: { qid: q0.id, answer: correctAnswer(q0, `P:${sets[0].id}:${q0.id}`) } })).data;
    ok(chk.correct && chk.explanation, 'Kiểm tra đáp án tự học + giải thích');

    console.log('6. Phòng chơi trực tuyến');
    const room = (await http('/api/rooms', { method: 'POST', body: { setId: sets[0].id, settings: { mode: 'classboss', bossGoal: 10, shopSeconds: 5 } } })).data;
    ok(/^\d{6}$/.test(room.code), 'Tạo phòng mã 6 chữ số');
    const info = (await http(`/api/rooms/${room.code}/info`)).data; ok(info.qr?.startsWith('data:image/png') && info.url.includes(room.code), 'Mã QR & link tham gia');
    const host = io(BASE, { transports: ['websocket'], extraHeaders: { cookie } }); await new Promise(r => host.on('connect', r));
    let hph = null; host.on('phase', p => { hph = p; });
    ok((await emit(host, 'host:join', room.code)).ok, 'Giáo viên điều khiển phòng');
    const stranger = io(BASE, { transports: ['websocket'] }); await new Promise(r => stranger.on('connect', r));
    ok((await emit(stranger, 'host:join', room.code)).error, 'Người lạ không điều khiển được phòng');
    const studs = [];
    for (let i = 0; i < 3; i++) {
      const s = io(BASE, { transports: ['websocket'] }); await new Promise(r => s.on('connect', r));
      const st = { s, results: [] }; s.on('phase', p => { st.ph = p; }); s.on('result', r => st.results.push(r)); s.on('final', f => { st.final = f; });
      st.join = await emit(s, 'player:join', { code: room.code, name: `Học sinh ${i + 1}`, hero: ['warrior', 'mage', 'healer'][i] }); studs.push(st);
    }
    ok(studs.every(x => x.join.ok && x.join.key), 'Học sinh tham gia không cần tài khoản');
    ok((await emit(stranger, 'player:join', { code: room.code, name: '' })).error, 'Bắt buộc nhập tên');
    await emit(host, 'host:start');
    let answered = 0; const qSeen = new Set(); const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      await sleep(100); if (!hph) continue;
      if (['intro', 'stage_intro', 'unity', 'shop'].includes(hph.phase)) { await emit(host, 'host:next'); await sleep(150); continue; }
      if (hph.phase === 'question' && !qSeen.has(hph.qIndex + hph.round)) {
        qSeen.add(hph.qIndex + hph.round); await sleep(80);
        const sq = studs[0].ph?.question; ok(!JSON.stringify(studs[0].ph || {}).match(/"correct"|"accepted"|"regions"/), `Câu ${hph.qNumber}: không lộ đáp án trên máy học sinh`);
        const real = qs.find(q => q.data.text === sq?.text) || qs[hph.qIndex];
        const key = `${room.code}:${room.sessionId}:${hph.qIndex}`;
        for (const [i, st] of studs.entries()) { const r = await emit(st.s, 'player:answer', { qIndex: hph.qIndex, answer: i < 2 ? correctAnswer(real, key) : null }); if (r.ok) answered++; }
        const dup = await emit(studs[0].s, 'player:answer', { qIndex: hph.qIndex, answer: 'x' }); if (qSeen.size === 1) ok(dup.error, 'Chỉ được gửi một lần mỗi câu');
        continue;
      }
      if (hph.phase === 'reveal') { await sleep(150); await emit(host, 'host:next'); await sleep(100); continue; }
      if (hph.phase === 'boss_fail') { await emit(host, 'host:end'); continue; }
      if (hph.phase === 'victory') break;
    }
    ok(hph?.phase === 'victory', 'Chơi hết ván tới màn vinh danh', hph?.phase);
    ok(answered >= 30, 'Máy chủ nhận các đáp án', answered);
    const r0 = studs[0].results.filter(r => !r.pending); ok(r0.length >= 10 && r0.filter(r => r.correct).length >= 10, 'Học sinh trả lời đúng được chấm đúng', `${r0.filter(r => r.correct).length}/${r0.length}`);
    ok(studs[2].results.every(r => !r.correct), 'Học sinh bỏ trống không được tính đúng');
    await sleep(300); ok(studs.every(st => st.final), 'Mỗi học sinh nhận kết quả cá nhân');
    ok(studs[0].final.knowledge > studs[2].final.knowledge, 'Điểm kiến thức phản ánh đúng mức độ trả lời');
    // kết nối lại không mất tiến trình
    const re = io(BASE, { transports: ['websocket'] }); await new Promise(r => re.on('connect', r));
    const rj = await emit(re, 'player:join', { code: room.code, key: studs[0].join.key }); ok(rj.ok && rj.playerId === studs[0].join.playerId, 'Kết nối lại giữ nguyên người chơi');
    await emit(host, 'host:finish');

    console.log('7. Báo cáo');
    const rep = (await http(`/api/sessions/${room.sessionId}/report`)).data;
    ok(rep.players?.length === 3 && rep.questions?.length === 14, 'Báo cáo theo học sinh & theo câu');
    ok(rep.levels && rep.hardest, 'Thống kê theo mức độ & câu sai nhiều');
    for (const f of ['xlsx', 'csv', 'pdf']) { const r = await http(`/api/sessions/${room.sessionId}/export.${f}`); ok(r.status === 200 && r.data.length > 150, `Xuất ${f.toUpperCase()}`); }
    const essay = rep.essays?.[0]; if (essay) ok((await http(`/api/answers/${essay.answerId}/grade`, { method: 'POST', body: { points: 70, comment: 'Khá' } })).data.ok, 'Chấm bài tự luận');
    cookie = ''; ok((await http(`/api/sessions/${room.sessionId}/report`)).status === 401, 'Báo cáo được bảo vệ (cần đăng nhập)');
    [host, stranger, re, ...studs.map(s => s.s)].forEach(s => s.close());
  } catch (e) { fail++; console.error('LỖI NGOẠI LỆ:', e); console.log(log.slice(-2000)); }
  srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  process.exit(fail ? 1 : 0);
}
main();
