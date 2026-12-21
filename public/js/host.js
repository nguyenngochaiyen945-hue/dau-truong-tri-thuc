// Màn hình trình chiếu của giáo viên: điều khiển phòng + đấu trường 3D thời gian thực
import { io } from '/socket.io/socket.io.esm.min.js';
import { $, $$, esc, api, toast, icon, copyText, rich, renderMath, confirmBox } from './common.js';
import { Stage, heroPortraits } from './game3d/stage.js';
import { sfx, playMusic, setIntensity, audioSettings, setVolume, setMuted, ensureAudio, setCalm } from './audio.js';
import { renderQuestionDisplay } from './qrender.js';

const code = new URLSearchParams(location.search).get('code');
if (!code) location.href = '/giao-vien';
const STAGE_INFO = {
  village: ['Làng khởi đầu', 'Câu hỏi nhận biết – tích lũy vàng, kinh nghiệm và năng lượng', 'village'],
  forest: ['Rừng quái vật', 'Câu hỏi thông hiểu – mỗi câu đúng là một đòn phép', 'forest'],
  cave: ['Hang động thử thách', 'Câu hỏi vận dụng – mở khóa cánh cửa bí mật', 'cave'],
  boss: ['Đại chiến Boss', 'Cả lớp hợp sức đánh bại Chúa Tể Grumbor', 'arena'],
  shop: ['Nâng cấp sức mạnh', 'Dùng vàng mua trang bị tại cửa hàng làng', 'village'],
};
const STEP_NAMES = { village: 'Làng', forest: 'Rừng', shop: 'Cửa hàng', cave: 'Hang động', boss: 'Boss' };
const MODE_NAMES = { individual: 'Chế độ cá nhân', team: 'Chế độ đồng đội', classboss: 'Chế độ cả lớp đánh Boss' };
const OPT_COLORS = ['#e8455a', '#2f86e8', '#e8a21f', '#23a85d', '#b27cff', '#ff8a3d', '#3bc4ff', '#ff4f8b'];

const stage = new Stage($('#stage'), { quality: new URLSearchParams(location.search).get('q') || 'high', mode: 'host', maxHeroes: 24 });
window.__stage = stage; // phục vụ gỡ lỗi trên trình duyệt
let st = null; let ph = null; let clockOffset = 0; let portraits = {}; let info = null; let timerInt = null; let lastPhaseKey = ''; let busy = Promise.resolve();
let phasePending = 0;
// hàng đợi hoạt cảnh: giai đoạn mới đến khi hoạt cảnh cũ chưa xong thì tua nhanh hoạt cảnh cũ
const queue = (fn, isPhase = true) => {
  if (isPhase) { phasePending++; if (phasePending > 1) stage.skip(true); }
  busy = busy.then(async () => { stage.skip(phasePending > (isPhase ? 1 : 0)); try { await fn(); } finally { if (isPhase) phasePending--; } }).catch(e => console.error(e));
  return busy;
};
stage.setScene('plaza', { instant: true });
setTimeout(() => { portraits = heroPortraits(128); renderLobby(); }, 50);

const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => socket.emit('host:join', code, (r) => { if (r?.error) { toast(r.error, 'err'); setTimeout(() => { location.href = '/giao-vien'; }, 2000); } }));
socket.on('disconnect', () => toast('Mất kết nối máy chủ – đang kết nối lại...', 'err'));
api(`/api/rooms/${code}/info`).then(r => { info = r; $('#qrImg').src = r.qr; $('#joinHost').textContent = r.url.replace(/^https?:\/\//, '').replace(/\/play.*/, '') + '/play'; $('#bigCode').textContent = r.code; $('#tCode').textContent = r.code; }).catch(e => toast(e.message, 'err'));

// ---------- trạng thái ----------
socket.on('state', (s) => {
  const prevCount = st?.players.length || 0; st = s;
  $('#tPlayers').textContent = s.connectedCount;
  $('#tAnswered').textContent = `${s.answeredCount}/${s.connectedCount}`;
  stage.syncHeroes(s.players);
  if (s.players.length > prevCount && ph?.phase === 'lobby') { sfx.join(); }
  renderSteps(); renderLobby(); renderControls(); renderBoard(); renderBossHud();
});
socket.on('phase', (p) => { const prev = ph; ph = p; clockOffset = p.serverNow - Date.now(); onPhase(p, prev); });
socket.on('fx', (e) => onFx(e));
socket.on('event', (ev) => queue(async () => { await stage.event(ev); if (ev.boss) renderBossHud(ev.boss); }, false));

function renderSteps() {
  if (!st) return; const el = $('#tSteps');
  el.innerHTML = st.stages.map((s, i) => `<span class="${i < st.stageIdx ? 'done' : i === st.stageIdx ? 'on' : ''}">${STEP_NAMES[s.stage]}${s.count ? ` (${s.count})` : ''}</span>`).join('');
}

// ---------- phòng chờ ----------
function renderLobby() {
  if (!st) return;
  const lob = $('#lobby'); lob.classList.toggle('hidden', !(ph?.phase === 'lobby'));
  $('#setTitle').textContent = st.setTitle; $('#modeText').textContent = MODE_NAMES[st.settings.mode] + (st.locked ? ' • Phòng đang khóa' : '');
  const team = st.settings.mode === 'team';
  $('#teamTools').innerHTML = team ? `<button class="btn sm blue" id="autoTeams">Chia đội tự động</button><span class="muted small">Hoặc chọn đội cho từng học sinh bên dưới.</span>` : '';
  if (team) $('#autoTeams').onclick = () => socket.emit('host:autoTeams');
  $('#plist').innerHTML = st.players.map(p => `<span class="pchip ${p.connected ? '' : 'off'}">${portraits[p.hero] ? `<img src="${portraits[p.hero]}" alt="">` : ''}${esc(p.name)}${team ? `<select data-team="${p.id}"><option value="-1">–</option>${st.teamNames.map((n, i) => `<option value="${i}" ${p.team === i ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}<span class="x" data-kick="${p.id}" title="Mời rời phòng">${icon('x', 'ico')}</span></span>`).join('') || '<div class="panel muted">Đang chờ học sinh tham gia...</div>';
  $$('[data-team]').forEach(s => s.onchange = () => socket.emit('host:setTeam', { id: +s.dataset.team, team: +s.value }));
  $$('[data-kick]').forEach(x => x.onclick = async () => { if (await confirmBox('Mời học sinh này rời phòng?', 'Mời rời')) socket.emit('host:kick', +x.dataset.kick); });
}
$('#copyLink').onclick = () => info && copyText(info.url).then(() => toast('Đã sao chép link tham gia', 'ok'));
const zoomQr = () => { if (!info) return; const d = document.createElement('div'); d.className = 'qr-full'; d.innerHTML = `<img src="${info.qr}" alt="QR"><div class="code">${info.code}</div><div class="muted">${esc(info.url)}</div>`; d.onclick = () => d.remove(); document.body.appendChild(d); };
$('#zoomQr').onclick = zoomQr; $('#qrImg').onclick = zoomQr;

// ---------- nút điều khiển ----------
function renderControls() {
  if (!st) return; const p = ph?.phase || st.phase; const c = $('#controls');
  const b = (id, cls, ic, txt, show = true) => show ? `<button class="btn sm ${cls}" id="${id}">${icon(ic)}${txt}</button>` : '';
  c.innerHTML = [
    b('cStart', 'green', 'play', 'Bắt đầu', p === 'lobby'),
    b('cLock', 'ghost', st.locked ? 'unlock' : 'lock', st.locked ? 'Mở khóa' : 'Khóa phòng', !['ended', 'victory'].includes(p)),
    b('cPause', 'ghost', 'pause', 'Tạm dừng', !st.paused && !['lobby', 'ended', 'victory', 'boss_fail'].includes(p)),
    b('cResume', 'gold', 'play', 'Tiếp tục', st.paused),
    b('cNext', 'blue', 'next', p === 'question' ? 'Công bố đáp án' : p === 'shop' ? 'Đóng cửa hàng' : 'Tiếp theo', ['question', 'reveal', 'intro', 'stage_intro', 'shop', 'unity'].includes(p) && !st.paused),
    b('cBonus', 'gold', 'refresh', 'Thử thách bổ sung', p === 'boss_fail' && ph?.canBonus),
    b('cEnd', 'red', 'stop', p === 'victory' ? 'Đóng phòng' : 'Kết thúc', p !== 'ended'),
    b('cReport', 'gold', 'report', 'Xem báo cáo', ['victory', 'ended'].includes(p)),
    `<label class="check btn sm ghost" title="Tự động chuyển câu"><input type="checkbox" id="cAuto" ${st.settings.autoAdvance ? 'checked' : ''}>Tự chuyển</label>`,
    `<label class="check btn sm ghost"><input type="checkbox" id="cLb" ${st.leaderboardVisible ? 'checked' : ''}>Bảng xếp hạng</label>`,
    !['lobby', 'ended', 'victory'].includes(p) ? `<select class="input" id="cEvent" style="width:auto;padding:6px"><option value="">Sự kiện bất ngờ...</option><option value="gold_rain">Mưa vàng</option><option value="dragon_ally">Rồng thần hỗ trợ</option><option value="secret_shop">Cửa hàng bí mật</option><option value="legendary_chest">Rương huyền thoại</option><option value="monster_sleep">Quái vật ngủ quên</option><option value="frog">Biến quái vật thành ếch</option><option value="glow_up">Nâng cấp ngoại hình</option><option value="mystery_box">Hộp quà bí ẩn</option><option value="team_combo">Kỹ năng liên hoàn toàn đội</option>${st.stage === 'boss' ? '<option value="boss_roar">Boss gầm thét</option>' : ''}</select>` : '',
    `<button class="icon-btn" id="cSound" title="Âm thanh">${icon(audioSettings.muted ? 'mute' : 'sound')}</button>`,
    `<button class="icon-btn" id="cFull" title="Toàn màn hình">${icon('full')}</button>`,
  ].join('');
  const on = (id, fn) => { const el = $('#' + id); if (el) el.onclick = fn; };
  on('cStart', () => { ensureAudio(); socket.emit('host:start', null, (r) => r?.error && toast(r.error, 'err')); });
  on('cLock', () => socket.emit('host:lock', !st.locked));
  on('cPause', () => socket.emit('host:pause'));
  on('cResume', () => socket.emit('host:resume'));
  on('cNext', () => socket.emit('host:next', null, (r) => r?.error && toast(r.error)));
  on('cBonus', () => socket.emit('host:bonus'));
  on('cEnd', async () => { if (p === 'victory') { socket.emit('host:finish'); return; } if (await confirmBox('Kết thúc trò chơi và chuyển tới phần vinh danh?', 'Kết thúc')) socket.emit('host:end'); });
  on('cReport', () => window.open(`/giao-vien#bao-cao/${st.sessionId}`, '_blank'));
  on('cFull', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); });
  on('cSound', () => audioPanel());
  const auto = $('#cAuto'); if (auto) auto.onchange = () => socket.emit('host:auto', auto.checked);
  const lb = $('#cLb'); if (lb) lb.onchange = () => socket.emit('host:leaderboard', lb.checked);
  const ev = $('#cEvent'); if (ev) ev.onchange = () => { if (ev.value) socket.emit('host:event', ev.value); ev.value = ''; };
}
function audioPanel() {
  const old = $('#audioPop'); if (old) { old.remove(); return; }
  const d = document.createElement('div'); d.id = 'audioPop'; d.className = 'panel'; Object.assign(d.style, { position: 'fixed', bottom: '80px', right: '20px', zIndex: 50, width: '260px' });
  d.innerHTML = `<label class="check"><input type="checkbox" id="aMute" ${audioSettings.muted ? 'checked' : ''}> Tắt toàn bộ âm thanh</label><label class="f" style="margin-top:10px">Nhạc nền</label><input type="range" min="0" max="1" step="0.05" value="${audioSettings.music}" id="aMusic" style="width:100%"><label class="f">Hiệu ứng</label><input type="range" min="0" max="1" step="0.05" value="${audioSettings.sfx}" id="aSfx" style="width:100%"><label class="check" style="margin-top:10px"><input type="checkbox" id="aCalm" ${audioSettings.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy, rung màn hình</label>`;
  document.body.appendChild(d); ensureAudio();
  $('#aMute').onchange = (e) => { setMuted(e.target.checked); renderControls(); };
  $('#aMusic').oninput = (e) => setVolume('music', +e.target.value);
  $('#aSfx').oninput = (e) => { setVolume('sfx', +e.target.value); sfx.coin(); };
  $('#aCalm').onchange = (e) => setCalm(e.target.checked);
}
let idleT; document.addEventListener('mousemove', () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 5000); });

// ---------- bảng xếp hạng & Boss ----------
function renderBoard() {
  const el = $('#sideBoard'); if (!st) return;
  const show = st.leaderboardVisible && !['lobby', 'intro', 'victory', 'ended'].includes(ph?.phase) && ph?.phase !== 'question';
  el.classList.toggle('hidden', !show); document.body.classList.toggle('board-on', show);
  if (!show) return;
  let html = '';
  if (st.teams) html += `<h3>Đồng đội</h3>${st.teams.map((t, i) => `<div class="lb-row"><span class="r">${i + 1}</span><span class="nm">${esc(t.name)} <small class="muted">(${t.members})</small></span><span class="sc">${t.avg}</span></div>`).join('')}<div class="muted small" style="margin-bottom:8px">Điểm trung bình theo thành viên</div>`;
  if (st.leaderboard) html += `<h3>Top anh hùng</h3>${st.leaderboard.map(p => `<div class="lb-row"><span class="r">${p.rank}</span>${portraits[p.hero] ? `<img src="${portraits[p.hero]}" width="26" height="26">` : ''}<span class="nm">${esc(p.name)}</span><span class="sc">${p.knowledge}</span></div>`).join('')}`;
  el.innerHTML = html;
}
function renderBossHud(boss = st?.boss) {
  const hud = $('#bossHud'); const p = ph?.phase;
  const stageName = st?.stage;
  if (stageName === 'boss' && boss && !['victory', 'ended', 'stage_intro'].includes(p)) {
    hud.classList.remove('hidden');
    $('#bossName').textContent = boss.form === 2 ? 'Hỏa Ma Vương Grumbor' : 'Chúa Tể Grumbor';
    $('#bossBar').style.width = (boss.hp / boss.maxHp * 100) + '%'; $('#bossLbl').textContent = `${Math.max(0, Math.round(boss.hp)).toLocaleString('vi-VN')} / ${boss.maxHp.toLocaleString('vi-VN')}`;
    setIntensity(1 - boss.hp / boss.maxHp);
  } else if (stageName === 'cave' && st?.door && ['question', 'reveal'].includes(p)) {
    hud.classList.remove('hidden'); $('#bossName').textContent = 'Cánh cửa bí mật';
    $('#bossBar').style.width = (st.door.progress * 100) + '%'; $('#bossLbl').textContent = `Đã mở khóa ${Math.round(st.door.progress * 100)}%`;
  } else if (st?.monster && ['village', 'forest'].includes(stageName) && ['question', 'reveal'].includes(p)) {
    hud.classList.remove('hidden'); $('#bossName').textContent = { slime: 'Slime Thạch Xanh', mushroom: 'Nấm Cáu Kỉnh', imp: 'Yêu Tinh Nghịch Ngợm', bat: 'Dơi Tím Tinh Quái' }[st.monster.kind] || 'Quái vật';
    $('#bossBar').style.width = (st.monster.hp / st.monster.maxHp * 100) + '%'; $('#bossLbl').textContent = '';
  } else hud.classList.add('hidden');
}

// ---------- các giai đoạn ----------
function stageSetup(s) {
  if (s === 'boss') { stage.setBoss(st?.boss?.form || ph?.boss?.form || 1); playMusic('boss'); }
  else if (s === 'village' || s === 'forest') { playMusic(s === 'village' ? 'village' : 'forest'); }
  else if (s === 'cave') { stage.clearEnemies(); playMusic('cave'); }
  else if (s === 'shop') { stage.clearEnemies(); playMusic('village'); }
}
function onPhase(p, prev) {
  const key = `${p.phase}:${p.stageIndex}:${p.qIndex}:${p.round}`; const same = key === lastPhaseKey; lastPhaseKey = key;
  $('#lobby').classList.toggle('hidden', p.phase !== 'lobby');
  $('#tAnsweredBox').classList.toggle('hidden', p.phase !== 'question');
  if (p.phase !== 'question' && p.phase !== 'reveal') $('#qpanel').classList.add('hidden');
  if (!['boss_fail', 'victory', 'ended'].includes(p.phase)) $('#center').classList.add('hidden');
  clearInterval(timerInt);
  renderControls(); renderBoard(); renderBossHud(p.boss);
  if (p.paused) { showPaused(); return; } else $('#pausedCard')?.remove();
  if (same && prev && !prev.paused) return;
  switch (p.phase) {
    case 'lobby': queue(async () => { await stage.setScene('plaza'); playMusic('lobby'); }); break;
    case 'intro': queue(async () => { await stage.setScene('plaza'); playMusic('lobby'); await stage.intro(); }); break;
    case 'stage_intro': queue(async () => {
      const [n, sub, scene] = STAGE_INFO[p.stage]; await stage.setScene(scene); stage.clearMods(); stageSetup(p.stage);
      if (p.stage === 'village' || p.stage === 'forest') stage.setMonsters(p.stage === 'village' ? 'slime' : 'mushroom', p.stage === 'forest' ? 3 : 1);
      await stage.stageIntro(p.bonus ? 'Thử thách bổ sung' : n, p.bonus ? 'Ôn lại các câu khó – cả lớp cùng tung đòn quyết định!' : sub);
      if (p.stage === 'boss' && !p.bonus) { stage.boss?.roar(); sfx.roar(); stage.shake(0.5); }
    }); break;
    case 'question': queue(async () => {
      const [, , scene] = STAGE_INFO[p.stage] || []; if (scene) await stage.setScene(scene);
      stage.clearMods(); stageSetup(p.stage);
      if (p.monster && p.stage !== 'cave' && p.stage !== 'boss') stage.setMonsters(p.monster.kind, p.monster.count);
      if (p.stage === 'cave') { stage.setMonsters(p.monster?.kind || 'golem', 1); stage.doorProgress(p.door?.progress || 0); }
      stage.homeCamera(0.8); showQuestion(p);
    }); break;
    case 'reveal': queue(() => doReveal(p)); break;
    case 'shop': queue(async () => { await stage.setScene('village'); stage.clearEnemies(); stageSetup('shop'); stage.banner('Nâng cấp sức mạnh', 'Dùng vàng để mua trang bị trên thiết bị của em', 'stage', 3500); await stage.merchant(); showShopTimer(p); }); break;
    case 'boss_fail': queue(() => showBossFail(p)); break;
    case 'unity': queue(async () => { $('#qpanel').classList.add('hidden'); await stage.unityStrike(true); await stage.bossDefeat(); stage.banner('CHIẾN THẮNG!', 'Lâu đài đã được giải cứu', 'gold', 3500); }); break;
    case 'victory': queue(async () => { await stage.setScene('victory'); playMusic('victory'); stage.victory(p.defeated); showVictory(p); }); break;
    case 'ended': showEnded(); break;
  }
}
function showPaused() {
  if ($('#pausedCard')) return; const d = document.createElement('div'); d.id = 'pausedCard'; d.className = 'center-card panel fancy'; d.style.zIndex = 20;
  d.innerHTML = `<h1>Tạm dừng</h1><p class="muted">Giáo viên đang giảng giải. Thời gian đã được giữ nguyên.</p>`; document.body.appendChild(d);
}
function startTimer(p, elRing) {
  const total = p.question.time_limit * 1000;
  const tick = () => {
    const now = Date.now() + clockOffset; const remain = Math.max(0, p.deadline - now); const k = remain / total;
    const n = Math.ceil(remain / 1000); elRing.querySelector('.n').textContent = n;
    const c = elRing.querySelector('circle.f'); c.style.strokeDashoffset = 220 * (1 - k); c.style.stroke = k > 0.5 ? '#5ef0a0' : k > 0.2 ? '#ffd36b' : '#ff6b7a';
    if (n <= 5 && n > 0 && n !== tick.last) { sfx.tick(); tick.last = n; }
  };
  tick(); timerInt = setInterval(tick, 200);
}
function showQuestion(p) {
  const q = p.question; const el = $('#qpanel'); el.classList.remove('hidden', 'mini');
  const choice = ['single', 'multiple', 'media'].includes(q.type);
  el.innerHTML = `<div class="qmeta"><span class="badge l${q.level}">${['', 'Nhận biết', 'Thông hiểu', 'Vận dụng'][q.level]}</span><span class="badge gold">Câu ${p.qNumber}/${p.qGrand}${p.round === 'bonus' ? ' • Bổ sung' : ''}</span><span class="badge">${q.points} điểm</span>
    <div class="grow"></div><div class="answer-count"><b id="ansCnt">${st?.answeredCount || 0}</b><small class="muted">đã trả lời</small></div>
    <div class="timer-ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="35" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="8"/><circle class="f" cx="40" cy="40" r="35" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="220" stroke-dashoffset="0"/></svg><div class="n"></div></div></div>
    <div id="qdisp"></div>
    ${choice ? `<div class="opts host-opts">${q.options.map((o, i) => `<div class="opt" data-id="${o.id}"><span class="key">${String.fromCharCode(65 + i)}</span><span class="rich">${rich(o.text, { inline: true })}</span>${o.image ? `<img src="${esc(o.image)}">` : ''}</div>`).join('')}</div>` : ''}
    ${q.type === 'truefalse' ? '<div class="tf-row"><div class="opt t">Đúng</div><div class="opt f">Sai</div></div>' : ''}
    ${q.type === 'tfgroup' ? q.statements.map((s, i) => `<div class="stmt"><b>${String.fromCharCode(97 + i)})</b><span class="t rich">${rich(s, { inline: true })}</span><span class="mark"></span></div>`).join('') : ''}
    ${q.type === 'match' ? `<div class="match-grid"><div>${q.lefts.map((l, i) => `<div class="match-item">${i + 1}. ${rich(l.text, { inline: true })}</div>`).join('')}</div><div>${q.rights.map((r, i) => `<div class="match-item">${String.fromCharCode(97 + i)}. ${rich(r.text, { inline: true })}</div>`).join('')}</div></div>` : ''}
    ${q.type === 'order' ? `<div class="chips">${q.items.map(i => `<span class="chip">${rich(i.text, { inline: true })}</span>`).join('')}</div>` : ''}
    ${q.type === 'dragdrop' ? `<div class="chips">${q.items.map(i => `<span class="chip">${rich(i.text, { inline: true })}</span>`).join('')}</div><div class="dd-cats">${q.categories.map(c => `<div class="dd-cat"><h4>${esc(c)}</h4></div>`).join('')}</div>` : ''}
    ${q.type === 'hotspot' ? `<div class="center"><div class="hotspot-wrap" id="hsWrap"><img src="${esc(q.media?.url)}" style="max-height:40vh"></div></div>` : ''}
    <div id="revealBox"></div>`;
  renderQuestionDisplay($('#qdisp'), q); renderMath(el);
  startTimer(p, el.querySelector('.timer-ring'));
}
socket.on('state', () => { const c = $('#ansCnt'); if (c && st) c.textContent = st.answeredCount; });

async function doReveal(p) {
  const s = p.summary; if (!s) return;
  const el = $('#qpanel'); if (el.classList.contains('hidden') && p.question) showQuestion({ ...p, deadline: 0 });
  clearInterval(timerInt); const ring = el.querySelector('.timer-ring .n'); if (ring) ring.textContent = '0';
  const q = p.question; const rv = s.reveal;
  if (['single', 'multiple', 'media'].includes(q.type)) el.querySelectorAll('.host-opts .opt').forEach(o => { const ok = rv.correct.includes(o.dataset.id); o.classList.toggle('right', ok); if (!ok) o.classList.add('dim'); });
  if (q.type === 'truefalse') el.querySelectorAll('.tf-row .opt').forEach(o => { const ok = o.classList.contains('t') === rv.correct; o.classList.toggle('right', ok); if (!ok) o.classList.add('dim'); });
  if (q.type === 'tfgroup') el.querySelectorAll('.stmt .mark').forEach((m, i) => { m.innerHTML = `<span class="badge ${rv.correct[i] ? 'l1' : 'l3'}">${rv.correct[i] ? 'Đúng' : 'Sai'}</span>`; });
  if (q.type === 'hotspot') rv.correct.forEach(r => { const d = document.createElement('div'); d.className = 'hotspot-region'; Object.assign(d.style, { left: r.x + '%', top: r.y + '%', width: r.r * 2 + '%', aspectRatio: '1' }); $('#hsWrap')?.appendChild(d); });
  // biểu đồ phân bố
  const d = s.dist; let bars;
  if (['single', 'multiple', 'media'].includes(q.type)) bars = q.options.map((o, i) => ({ k: String.fromCharCode(65 + i), v: d.counts[o.id] || 0, c: OPT_COLORS[i % 8], ok: rv.correct.includes(o.id) }));
  else if (q.type === 'truefalse') bars = [{ k: 'Đúng', v: d.counts.true || 0, c: '#23a85d', ok: rv.correct === true }, { k: 'Sai', v: d.counts.false || 0, c: '#e8455a', ok: rv.correct === false }];
  else bars = [{ k: 'Đúng hết', v: d.correct, c: '#23a85d', ok: true }, { k: 'Đúng một phần', v: d.partial, c: '#e8a21f' }, { k: 'Chưa đúng', v: d.wrong, c: '#e8455a' }, ...(d.pending ? [{ k: 'Chờ chấm', v: d.pending, c: '#8a7aff' }] : [])];
  const max = Math.max(1, ...bars.map(b => b.v));
  let correctText = '';
  if (q.type === 'short') correctText = rv.correct.map(esc).join(' / ');
  if (q.type === 'fill') correctText = rv.correct.map((b, i) => `(${i + 1}) ${esc(b[0])}`).join('; ');
  if (q.type === 'match') correctText = rv.pairs.map(pp => `${esc(pp.left)} – ${esc(pp.right)}`).join('; ');
  if (q.type === 'order') correctText = rv.items.map(esc).join(' → ');
  if (q.type === 'dragdrop') correctText = q.items.map(it => `${esc(it.text)} → ${esc(q.categories[rv.correct[it.id]])}`).join('; ');
  if (q.type === 'essay') correctText = 'Giáo viên sẽ chấm bài tự luận sau buổi học.';
  $('#revealBox').innerHTML = `<div class="row" style="align-items:flex-end;justify-content:center;gap:30px">
      <div class="dist">${bars.map(b => `<div class="col"><span class="v">${b.v}</span><i style="height:${b.v / max * 110}px;background:${b.c};${b.ok ? 'outline:3px solid #fff' : ''}"></i><span class="k">${b.k}${b.ok ? ' ✓' : ''}</span></div>`).join('')}</div>
      <div class="center"><div class="answer-count"><b>${s.correctRate}%</b><small class="muted">cả lớp trả lời đúng</small></div><div class="muted small">${s.answeredCount} lượt trả lời</div></div></div>
    ${correctText ? `<div class="explain"><b>Đáp án đúng:</b> ${correctText}</div>` : ''}
    ${rv.explanation ? `<div class="explain rich"><b>Giải thích:</b> ${rich(rv.explanation)}</div>` : ''}
    <div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn sm ghost" id="miniBtn">Thu gọn / mở rộng</button></div><div class="mini-hint">Bấm để xem lại câu hỏi và đáp án</div>`;
  renderMath($('#revealBox'));
  $('#miniBtn').onclick = () => el.classList.toggle('mini');
  (s.correctRate >= 50 ? sfx.correct : sfx.encourage)();
  await new Promise(r => setTimeout(r, 2600));
  el.classList.add('mini');
  // hoạt cảnh chiến đấu
  if (s.mods?.sleep || s.mods?.frog) stage.popText(stage.enemyTarget().clone().setY(5), s.mods.frog ? 'Sát thương x2!' : 'Sát thương +50%!', 'dmg big');
  await stage.attackWave(s);
  stage.clearMods();
  if (s.transform) { await stage.bossTransform(); playMusic('boss'); }
  if (s.monsterDefeated) await stage.monsterDefeat();
  if (s.chest) { stage.banner('Rương thưởng!', `${s.chest.ids.length} anh hùng nhặt được +${s.chest.gold} vàng`, 'gold', 2200); sfx.chest(); }
  if (s.door != null) stage.doorProgress(s.door);
  if (s.bossAttack) await stage.bossAttack(s.bossAttack);
  renderBossHud(s.boss);
  const last = st && st.stage === 'cave' && p.qPos >= p.qTotal - 1; if (last) await stage.openDoor();
}
$('#qpanel').addEventListener('click', (e) => { if (e.target.closest('#miniBtn')) return; if ($('#qpanel').classList.contains('mini')) $('#qpanel').classList.remove('mini'); });

function showShopTimer(p) {
  const c = $('#center'); c.classList.remove('hidden'); c.style.top = '20%';
  c.innerHTML = `<h2>Cửa hàng đang mở</h2><p class="muted">Học sinh dùng vàng kiếm được để nâng cấp vũ khí, áo giáp, kỹ năng và mua vật phẩm.<br>Không dùng tiền thật.</p><div class="logo"><span class="l1" id="shopT">--</span></div><div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm ghost" id="shopMore">+30 giây</button><button class="btn sm blue" id="shopClose">Đóng cửa hàng</button></div>`;
  $('#shopMore').onclick = () => socket.emit('host:extendShop', 30); $('#shopClose').onclick = () => socket.emit('host:next');
  const tick = () => { if (ph?.phase !== 'shop') { clearInterval(timerInt); c.classList.add('hidden'); c.style.top = ''; return; } const r = Math.max(0, Math.ceil(((ph.shopUntil || 0) - (Date.now() + clockOffset)) / 1000)); $('#shopT') && ($('#shopT').textContent = `${r} giây`); };
  tick(); timerInt = setInterval(tick, 500);
}
function showBossFail(p) {
  const c = $('#center'); c.classList.remove('hidden');
  c.innerHTML = `<h1>Boss vẫn còn đứng vững!</h1><p>Cả lớp đạt <b>${p.accuracy}%</b> độ chính xác trong trận Boss (mục tiêu ${p.goal}%).</p><p class="muted">Thầy cô có thể giải thích lại các câu khó, sau đó cho cả lớp làm thử thách bổ sung để tung đòn quyết định.<br>Điểm kiến thức không thay đổi trong thử thách bổ sung.</p>
    <div class="row" style="justify-content:center">${p.canBonus ? '<button class="btn gold" id="bfBonus">Thử thách bổ sung</button>' : ''}<button class="btn ghost" id="bfEnd">Kết thúc & vinh danh</button></div>`;
  $('#bfBonus') && ($('#bfBonus').onclick = () => socket.emit('host:bonus'));
  $('#bfEnd').onclick = () => socket.emit('host:end');
  stage.boss?.roar(); sfx.roar();
}
function showVictory(p) {
  const c = $('#center'); c.classList.remove('hidden'); c.style.top = '30%';
  const lbOn = st?.leaderboardVisible !== false;
  const pod = (p.podium || []).slice(0, 3); const order = [pod[1], pod[0], pod[2]].filter(Boolean); const hts = { 1: 120, 2: 90, 3: 70 };
  c.innerHTML = `<h1>${p.defeated ? 'Lâu đài đã được giải cứu!' : 'Boss đã rút lui – hẹn ngày tái đấu!'}</h1>
    <p>Cả lớp: <b>${p.classStats.players}</b> anh hùng • độ chính xác <b>${p.classStats.accuracy}%</b> • tổng sát thương <b>${p.classStats.totalDamage.toLocaleString('vi-VN')}</b></p>
    ${lbOn && order.length ? `<div class="podium">${order.map(x => `<div class="pl">${portraits[x.hero] ? `<img src="${portraits[x.hero]}">` : ''}<div><b>${esc(x.name)}</b></div><div class="muted small">${x.knowledge} điểm</div><div class="blk" style="height:${hts[x.rank]}px">${x.rank}</div></div>`).join('')}</div>` : ''}
    ${p.teams ? `<h3 style="margin-top:12px">Đồng đội</h3>${p.teams.map((t, i) => `<div class="lb-row"><span class="r">${i + 1}</span><span class="nm">${esc(t.name)}</span><span class="sc">${t.avg} điểm TB</span></div>`).join('')}` : ''}
    <p class="muted small">Mỗi học sinh xem kết quả cá nhân trên thiết bị của mình.</p>`;
}
function showEnded() {
  const c = $('#center'); c.classList.remove('hidden'); c.style.top = '';
  c.innerHTML = `<h1>Phòng đã đóng</h1><p>Kết quả đã được lưu vào lịch sử.</p><div class="row" style="justify-content:center"><a class="btn gold" href="/giao-vien#bao-cao/${st?.sessionId}">Xem báo cáo</a><a class="btn ghost" href="/giao-vien">Về trang quản lý</a></div>`;
  stage.stopVictory();
}

// ---------- hiệu ứng thời gian thực ----------
function onFx(e) {
  const h = stage.heroes.get(e.id);
  switch (e.type) {
    case 'join': if (h) { h.play('wave'); stage.fx.burst(h.root.position.clone().setY(1), 0xffe28a, 20, 2); } break;
    case 'answered': if (h) { h.play('jump'); stage.fx.s.emit(h.root.position.clone().setY(2.4), { color: 0x8dffb8, spread: 0.6, life: 0.6, size: 0.6 }); } break;
    case 'skill': {
      if (!h) break; h.play('skill'); const ult = e.kind === 'ult';
      stage.fx.magicCircle(h.root.position, { mage: 'blue', healer: 'green', archer: 'green', dragon: 'red', guardian: 'blue' }[h.type] || 'gold', ult ? 4 : 2.6, 1.6);
      if (ult) stage.banner('TUYỆT KỸ!', `${esc(st?.players.find(x => x.id === e.id)?.name || '')} tung tuyệt kỹ`, 'combo', 1800);
      if (h.type === 'guardian') { sfx.shield(); (e.targets || []).forEach(id => { const t = stage.heroes.get(id); if (t) { t.setShield(true); stage.fx.burst(t.root.position.clone().setY(1), 0x7fd4ff, 12, 2); } }); }
      else if (h.type === 'healer') { sfx.heal(); (e.targets || []).forEach(id => { const t = stage.heroes.get(id); if (t) { stage.fx.heal(t.root.position); t.setExhausted(false); } }); }
      else if (h.type === 'dragon') { sfx.dragon(); stage.summonMiniDragon(h); }
      else if (h.type === 'mage') { sfx.magic(); stage.fx.pillar(h.root.position, 0xb27cff, 6, 1.2, 0.7); }
      else { sfx.sword(); stage.fx.pillar(h.root.position, h.type === 'archer' ? 0xb9ff8a : 0xffb3b3, 6, 1.2, 0.7); }
      break;
    }
    case 'upgrade': if (h) { h.play('levelup'); stage.fx.pillar(h.root.position, 0xffd36b, 7, 1.3, 0.8); sfx.upgrade(); } break;
    case 'buy': if (h) { stage.fx.burst(h.root.position.clone().setY(1.6), 0xffd36b, 16, 2); sfx.coin(); } break;
    case 'chest': if (h) { stage.fx.burst(h.root.position.clone().setY(1.6), 0xff9cf0, 40, 3); sfx.chest(); h.play('cheer'); } break;
    case 'item': if (h) { const c = { shield: 0x7fd4ff, potion: 0x8dffb8, thunder: 0xfff066, egg: 0xff8a2a }[e.item]; stage.fx.burst(h.root.position.clone().setY(1.2), c, 24, 2.5); if (e.item === 'shield') { h.setShield(true); sfx.shield(); } if (e.item === 'potion') { stage.fx.heal(h.root.position); sfx.heal(); h.setExhausted(false); } if (e.item === 'thunder') { sfx.thunder(); stage.fx.lightning(h.root.position.clone().setY(10), h.root.position.clone().setY(1)); } if (e.item === 'egg') { sfx.dragon(); stage.summonMiniDragon(h); } } break;
    case 'gift': { const a = stage.heroPos(e.id), b = stage.heroPos(e.to); if (a && b) { stage.fx.projectile(a, b, { color: 0xffd36b, size: 0.8, dur: 0.7, arc: 2, onHit: () => sfx.coin() }); } break; }
    case 'emote': if (h) h.play(e.emote === 'wave' ? 'wave' : e.emote === 'jump' ? 'jump' : 'cheer'); break;
    case 'door_open': break;
  }
}
