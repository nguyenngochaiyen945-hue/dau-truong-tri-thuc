// Thiết bị học sinh: tham gia không cần tài khoản, chọn nhân vật, trả lời, dùng kỹ năng, mua trang bị
import { io } from '/socket.io/socket.io.esm.min.js';
import { $, $$, esc, api, toast, icon, modal, rich, renderMath } from './common.js';
import { sfx, playMusic, ensureAudio, audioSettings, setMuted, setVolume, setCalm } from './audio.js';
import { renderAnswerUI, questionHeader } from './qrender.js';

const qs = new URLSearchParams(location.search);
let code = qs.get('code') || ''; let meta = null; let hero = localStorage.getItem('dt_hero') || 'warrior';
let me = null; let ph = null; let clockOffset = 0; let ui = null; let submitted = false; let lastResult = null; let stage = null; let portraits = {};
let curQKey = ''; let timerInt = null;
const SCENES = { village: 'village', forest: 'forest', cave: 'cave', boss: 'arena', shop: 'village', lobby: 'plaza', victory: 'victory' };
const ITEM_ICONS = { shield: 'shield', potion: 'potion', thunder: 'bolt', egg: 'egg', weapon: 'sword', armor: 'shield', skill: 'wand', boots: 'boots', chest: 'chest' };
const ENCOURAGE = ['Không sao cả! Mỗi lần sai là một lần học thêm điều mới.', 'Cố lên anh hùng! Câu sau em sẽ làm được.', 'Anh hùng nào cũng từng vấp ngã – cùng xem lời giải nhé!', 'Gần đúng rồi! Đọc kỹ giải thích để mạnh hơn.', 'Tri thức tích lũy từng chút một – tiếp tục chiến đấu!'];
const keyFor = (c) => `dt_key_${c}`;

api('/api/meta').then(m => { meta = m; renderHeroPick(); });
import('./game3d/stage.js').then(mod => { portraits = mod.heroPortraits(200); renderHeroPick(); window.__stageMod = mod; }).catch(e => console.warn('3D không khả dụng', e));

// thanh hành động cố định: đo chiều cao để nút "Gửi đáp án" không bị che trên điện thoại
new ResizeObserver(([e]) => document.documentElement.style.setProperty('--act-h', (e.target.offsetHeight || 0) + 'px')).observe($('#actions'));

// ---------- bước tham gia ----------
$('#inCode').value = code;
$('#btnCode').onclick = checkCode;
$('#inCode').addEventListener('keydown', e => { if (e.key === 'Enter') checkCode(); });
async function checkCode() {
  ensureAudio();
  code = $('#inCode').value.replace(/\D/g, '');
  if (code.length !== 6) return toast('Mã phòng gồm 6 chữ số', 'err');
  const r = await api(`/api/public/room/${code}`).catch(() => ({}));
  if (!r.exists) return toast('Không tìm thấy phòng. Kiểm tra lại mã.', 'err');
  history.replaceState(null, '', `/play?code=${code}`);
  if (localStorage.getItem(keyFor(code))) return connect({ key: localStorage.getItem(keyFor(code)) });
  if (r.locked) return toast('Phòng đã khóa. Nhờ giáo viên mở khóa nhé.', 'err');
  $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden');
  $('#roomTitle').textContent = r.title;
  if (r.requireStudentCode) { $('#codeLbl').textContent = 'Mã học sinh (bắt buộc)'; $('#inSid').placeholder = 'Nhập mã học sinh'; }
  $('#inName').value = localStorage.getItem('dt_name') || ''; $('#inName').focus();
}
function renderHeroPick() {
  if (!meta) return;
  const hp = $('#heroPick'); if (!hp) return;
  hp.innerHTML = Object.entries(meta.heroes).map(([k, h]) => `<div class="hero-card ${k === hero ? 'sel' : ''}" data-h="${k}">${portraits[k] ? `<img src="${portraits[k]}" alt="${esc(h.name)}">` : '<div style="aspect-ratio:1"></div>'}<div class="nm">${esc(h.name)}</div><div class="sk">${esc(h.skill)}: ${esc(h.skillDesc)}</div></div>`).join('');
  $$('#heroPick .hero-card').forEach(c => c.onclick = () => { hero = c.dataset.h; localStorage.setItem('dt_hero', hero); sfx.select(); renderHeroPick(); if (me && ph?.phase === 'lobby') socket?.emit('player:hero', hero); });
}
$('#btnJoin').onclick = () => {
  const name = $('#inName').value.trim(); if (!name) return toast('Nhập họ tên của em nhé', 'err');
  localStorage.setItem('dt_name', name);
  connect({ name, studentCode: $('#inSid').value.trim(), hero });
};
if (code.length === 6) checkCode();

// ---------- kết nối ----------
let socket = null; let joinData = null;
function connect(data) {
  joinData = data;
  if (!socket) {
    socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
    socket.on('connect', () => doJoin());
    socket.on('disconnect', () => { setTag('Mất kết nối – đang nối lại...'); });
    socket.on('phase', onPhase); socket.on('self', onSelf); socket.on('result', onResult); socket.on('event', onEvent); socket.on('final', onFinal);
    socket.on('kicked', (d) => { toast(d.reason, 'err'); localStorage.removeItem(keyFor(code)); setTimeout(() => location.reload(), 2500); });
  } else doJoin();
}
function doJoin() {
  const key = localStorage.getItem(keyFor(code));
  socket.emit('player:join', { code, ...(key ? { key } : joinData) }, (r) => {
    if (r?.error) {
      if (key) { localStorage.removeItem(keyFor(code)); toast('Phiên cũ không còn – hãy tham gia lại.', 'err'); $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden'); return; }
      return toast(r.error, 'err');
    }
    localStorage.setItem(keyFor(code), r.key);
    $('#joinView')?.remove(); $('#gameView').classList.remove('hidden');
    initStage();
  });
}
function initStage() {
  if (stage || !window.__stageMod) { if (!window.__stageMod) setTimeout(initStage, 300); return; }
  try { stage = new window.__stageMod.Stage($('#pView'), { quality: 'low', mode: 'player' }); stage.showLabels = false; stage.setScene(SCENES[ph?.stage] || 'plaza', { instant: true }); if (me) syncMe(); }
  catch (e) { console.warn(e); $('#pView').classList.add('hidden'); }
}
const setTag = (t) => { $('#phaseTag').textContent = t; };

// ---------- trạng thái nhân vật ----------
function onSelf(s) {
  const prevLv = me?.level; me = s;
  $('#hName').textContent = s.name; $('#hLevel').textContent = `Cấp ${s.level}`;
  $('#hKnow').textContent = s.knowledge; $('#hGold').textContent = s.gold; $('#hPow').textContent = s.power;
  $('#bHp').style.width = (s.hp / s.maxHp * 100) + '%'; $('#lHp').textContent = `Máu ${s.hp}/${s.maxHp}`;
  $('#bEn').style.width = s.energy + '%'; $('#lEn').textContent = `Năng lượng ${s.energy}`;
  const lvBase = (s.level - 1) * 250; $('#bXp').style.width = ((s.xp - lvBase) / 250 * 100) + '%'; $('#lXp').textContent = `KN ${s.xp}`;
  if (s.giftFrom) { toast(`${s.giftFrom.name} tặng em ${s.giftFrom.amount} vàng!`, 'ok'); sfx.coins(4); }
  if (s.buffFrom) { toast(`${s.buffFrom.name} đã hỗ trợ em!`, 'ok'); sfx.heal(); }
  if (prevLv && s.level > prevLv) { sfx.levelup(); }
  syncMe(); renderActions();
  if (ph?.phase === 'shop' || (ph?.secretShop && $('#shopBox'))) renderShop();
}
function syncMe() {
  if (!stage || !me) return;
  stage.syncHeroes([{ id: me.id, name: me.name, hero: me.hero, equip: me.equip, aura: me.aura, hp: me.hp, shielded: me.buffs?.shielded > 0, answered: me.answeredCurrent }]);
  stage.followHero = stage.heroes.get(me.id);
}
function renderActions() {
  if (!me) return; const a = $('#actions');
  const can = ph && !['lobby', 'intro', 'ended', 'victory'].includes(ph.phase);
  const it = (k, name) => `<button class="btn sm ghost item-btn" data-item="${k}" ${!can || !me.items[k] ? 'disabled' : ''} title="${name}">${icon(ITEM_ICONS[k])}<span class="cnt">${me.items[k]}</span></button>`;
  a.innerHTML = `
    <button class="btn sm blue" id="aSkill" ${!can || !me.skillUnlocked || me.energy < me.skillCost ? 'disabled' : ''} title="${esc(meta?.heroes[me.hero]?.skillDesc || '')}">${icon('wand')}${me.skillUnlocked ? `${esc(meta?.heroes[me.hero]?.skill || 'Kỹ năng')} (${me.skillCost})` : 'Kỹ năng (cấp 2)'}</button>
    <button class="btn sm gold" id="aUlt" ${!can || me.energy < 100 ? 'disabled' : ''}>${icon('star')}Tuyệt kỹ</button>
    ${it('shield', 'Khiên bất tử')}${it('potion', 'Bình hồi phục')}${it('thunder', 'Sấm sét')}${it('egg', 'Trứng rồng thần')}
    ${ph?.secretShop || ph?.phase === 'shop' ? `<button class="btn sm green" id="aShop">${icon('chest')}Cửa hàng</button>` : ''}
    ${me.team ? `<button class="btn sm ghost" id="aGift" ${!can ? 'disabled' : ''}>${icon('gift')}</button>` : ''}
    <button class="btn sm ghost" id="aCheer" title="Cổ vũ">${icon('flag')}</button>
    <button class="btn sm ghost" id="aSound" title="Âm thanh">${icon(audioSettings.muted ? 'mute' : 'sound')}</button>`;
  const on = (id, fn) => { const e = $('#' + id); if (e) e.onclick = fn; };
  on('aSkill', () => useSkill('skill')); on('aUlt', () => useSkill('ult'));
  $$('[data-item]').forEach(b => b.onclick = () => socket.emit('player:item', b.dataset.item, (r) => { if (r?.error) return toast(r.error, 'err'); itemFx(b.dataset.item); }));
  on('aShop', () => { const m = modal('<header><h2>Cửa hàng</h2><button class="btn sm ghost" data-close>Đóng</button></header><div id="shopBox"></div>'); renderShop(); });
  on('aGift', giftDialog);
  on('aCheer', () => { socket.emit('player:emote', 'cheer'); stage?.heroAnim(me.id, 'cheer'); sfx.cheer(); });
  on('aSound', soundDialog);
}
function useSkill(kind) {
  socket.emit('player:skill', kind, (r) => {
    if (r?.error) return toast(r.error, 'err');
    const h = stage?.heroes.get(me.id); if (h) { h.play('skill'); stage.fx.magicCircle(h.root.position, 'gold', kind === 'ult' ? 4 : 2.6); stage.fx.pillar(h.root.position, 0xffd36b, 6, 1.2, 0.7); }
    if (kind === 'ult') { sfx.drumroll(1); toast('Tuyệt kỹ đã sẵn sàng cho đòn tiếp theo!', 'ok'); } else { sfx.magic(); toast(`${meta.heroes[me.hero].skill}: ${meta.heroes[me.hero].skillDesc}`, 'ok'); }
  });
}
function itemFx(k) {
  const h = stage?.heroes.get(me.id); if (!h) return;
  ({ shield: () => { sfx.shield(); h.setShield(true); }, potion: () => { sfx.heal(); stage.fx.heal(h.root.position); }, thunder: () => { sfx.thunder(); stage.fx.lightning(h.root.position.clone().setY(9), h.root.position.clone().setY(1)); }, egg: () => { sfx.dragon(); stage.summonMiniDragon(h); } })[k]?.();
}
function giftDialog() {
  const m = modal(`<header><h2>Tặng vàng cho đồng đội</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <label class="f">Đồng đội</label><select class="input" id="gTo">${me.team.mates.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
    <label class="f" style="margin-top:8px">Số vàng (em đang có ${me.gold})</label><input class="input" id="gAmt" type="number" min="1" max="${me.gold}" value="${Math.min(50, me.gold)}">
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn gold" id="gOk">Tặng</button></div>`);
  $('#gOk', m.el).onclick = () => socket.emit('player:gift', { to: +$('#gTo', m.el).value, amount: +$('#gAmt', m.el).value }, (r) => { if (r?.error) return toast(r.error, 'err'); sfx.coins(3); toast('Đã tặng vàng!', 'ok'); m.close(); });
}
function soundDialog() {
  ensureAudio();
  const m = modal(`<header><h2>Âm thanh</h2><button class="btn sm ghost" data-close>Đóng</button></header><label class="check"><input type="checkbox" id="sM" ${audioSettings.muted ? 'checked' : ''}> Tắt âm thanh</label><label class="f" style="margin-top:10px">Nhạc nền</label><input type="range" id="sMu" min="0" max="1" step="0.05" value="${audioSettings.music}" style="width:100%"><label class="f">Hiệu ứng</label><input type="range" id="sFx" min="0" max="1" step="0.05" value="${audioSettings.sfx}" style="width:100%"><label class="check" style="margin-top:12px"><input type="checkbox" id="sCalm" ${audioSettings.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy, rung màn hình</label>`);
  $('#sM', m.el).onchange = (e) => { setMuted(e.target.checked); renderActions(); };
  $('#sMu', m.el).oninput = (e) => setVolume('music', +e.target.value);
  $('#sCalm', m.el).onchange = (e) => setCalm(e.target.checked);
  $('#sFx', m.el).oninput = (e) => { setVolume('sfx', +e.target.value); sfx.coin(); };
}

// ---------- cửa hàng ----------
function renderShop() {
  const box = $('#shopBox') || (ph?.phase === 'shop' ? $('#main') : null); if (!box || !meta || !me) return;
  const disc = ph?.secretShop ? 0.6 : 1;
  box.innerHTML = `${ph?.phase === 'shop' ? `<div class="panel center" style="margin-bottom:10px"><h2>Cửa hàng làng</h2><div class="muted">Em có <b style="color:var(--gold)">${me.gold}</b> vàng • Còn <b id="shopLeft">--</b> giây</div></div>` : `<div class="muted center" style="margin-bottom:8px">Em có <b style="color:var(--gold)">${me.gold}</b> vàng${disc < 1 ? ' • Giảm giá 40%!' : ''}</div>`}
    <div class="shop-grid">${Object.entries(meta.shop).map(([k, it]) => {
      const lv = it.kind === 'upgrade' ? me.equip[k] : null; const maxed = lv != null && lv >= it.max;
      const price = Math.round((it.kind === 'upgrade' ? it.prices[Math.min(lv, it.max - 1)] : it.price) * disc);
      return `<div class="shop-item">${icon(ITEM_ICONS[k], 'ic')}<div class="nm">${esc(it.name)}</div>${lv != null ? `<div class="lv">${[...Array(it.max)].map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>` : `<div class="small muted">Đang có: ${me.items[k] ?? 0}</div>`}<div class="ds">${esc(it.desc)}</div><button class="btn sm ${maxed ? 'ghost' : 'gold'}" data-buy="${k}" ${maxed || me.gold < price ? 'disabled' : ''}>${maxed ? 'Tối đa' : `${icon('coin')} ${price}`}</button></div>`;
    }).join('')}</div><p class="muted small center">Vàng chỉ dùng trong trò chơi. Không có mua bán bằng tiền thật.</p>`;
  $$('[data-buy]', box).forEach(b => b.onclick = () => socket.emit('player:buy', b.dataset.buy, (r) => {
    if (r?.error) return toast(r.error, 'err');
    const it = meta.shop[b.dataset.buy];
    if (it.kind === 'upgrade') { sfx.upgrade(); const h = stage?.heroes.get(me.id); if (h) { h.play('levelup'); stage.fx.pillar(h.root.position, 0xffd36b, 6, 1.3, 0.8); } toast(`Đã nâng cấp: ${it.name}`, 'ok'); }
    else if (b.dataset.buy === 'chest') { sfx.chest(); toast(r.got === 'aura' ? 'Rương mở ra: Hào quang huyền thoại!' : `Rương mở ra: ${meta.shop[r.got]?.name}`, 'ok'); }
    else { sfx.coin(); toast(`Đã mua: ${it.name}`, 'ok'); }
  }));
}

// ---------- giai đoạn ----------
function onPhase(p) {
  const prev = ph; ph = p; clockOffset = p.serverNow - Date.now();
  if (stage) {
    stage.setScene(SCENES[p.stage] || (p.phase === 'victory' ? 'victory' : 'plaza'));
    if (p.stage === 'boss' && p.boss && !['victory', 'ended'].includes(p.phase)) stage.setBoss(p.boss.form); else if (p.monster && ['village', 'forest', 'cave'].includes(p.stage) && ['question', 'reveal'].includes(p.phase)) stage.setMonsters(p.monster.kind, 1); else if (!['question', 'reveal'].includes(p.phase)) stage.clearEnemies();
  }
  const music = { lobby: 'lobby', intro: 'lobby', victory: 'victory', ended: 'victory' }[p.phase] || { village: 'village', forest: 'forest', cave: 'cave', boss: 'boss', shop: 'village' }[p.stage];
  if (music) playMusic(music);
  clearInterval(timerInt);
  const main = $('#main');
  setTag(p.paused ? 'Tạm dừng' : (p.stageName || ''));
  if (p.paused) { main.insertAdjacentHTML('afterbegin', '<div class="panel center" id="pauseNote">Giáo viên đang tạm dừng trò chơi...</div>'); return; }
  $('#pauseNote')?.remove();
  if (prev?.paused && p.phase === 'question' && curQKey === `${p.qIndex}:${p.round}`) { startTimer(); return; }
  renderActions();
  switch (p.phase) {
    case 'lobby': main.innerHTML = `<div class="panel wait-card"><h2>Đã vào phòng!</h2><p>Chờ giáo viên bắt đầu cuộc phiêu lưu</p><div class="dots"><span></span><span></span><span></span></div><p class="muted small">Em có thể đổi anh hùng:</p><div class="hero-pick" id="heroPick"></div></div>`; renderHeroPick(); break;
    case 'intro': main.innerHTML = `<div class="panel wait-card"><h2>Vương quốc gặp nguy!</h2><p>Chúa Tể Grumbor đã chiếm lâu đài và phong ấn tri thức. Hãy nhìn lên màn hình lớn!</p></div>`; break;
    case 'stage_intro': main.innerHTML = `<div class="panel wait-card"><h2>${esc(p.bonus ? 'Thử thách bổ sung' : p.stageName)}</h2><p class="muted">${p.stage === 'boss' ? 'Trùm cuối xuất hiện! Mỗi câu đúng là một đòn tấn công.' : p.stage === 'cave' ? 'Mỗi câu đúng mở khóa một phần cánh cửa bí mật.' : 'Trả lời đúng để nhận vàng, kinh nghiệm và năng lượng.'}</p><div class="dots"><span></span><span></span><span></span></div></div>`; break;
    case 'question': showQuestion(p); break;
    case 'reveal': if (!lastResult || lastResult.qIndex !== p.qIndex) { ui?.lock(); if (ui && p.summary?.reveal) ui.reveal(p.summary.reveal); } break;
    case 'shop': main.innerHTML = '<div id="shopArea"></div>'; $('#main').id = 'main'; renderShop(); shopTick(); break;
    case 'boss_fail': main.innerHTML = `<div class="panel wait-card"><h2>Boss vẫn đứng vững!</h2><p>Cả lớp đạt ${p.accuracy}% (mục tiêu ${p.goal}%). Hãy lắng nghe giáo viên giải thích – thử thách bổ sung sắp tới!</p></div>`; break;
    case 'unity': main.innerHTML = `<div class="panel wait-card"><h2>SỨC MẠNH ĐOÀN KẾT!</h2><p>Cả lớp đã đạt mục tiêu tri thức. Nhìn lên màn hình lớn!</p></div>`; sfx.drumroll(2); stage?.heroAnim(me?.id, 'skill'); break;
    case 'victory': stage?.heroAnim(me?.id, 'celebrate'); sfx.fanfare(); break;
    case 'ended': if (!$('#finalCard')) main.innerHTML = '<div class="panel wait-card"><h2>Trò chơi đã kết thúc</h2><p>Cảm ơn em đã tham gia!</p></div>'; localStorage.removeItem(keyFor(code)); break;
  }
}
function shopTick() { const t = () => { if (ph?.phase !== 'shop') return clearInterval(timerInt); const r = Math.max(0, Math.ceil((ph.shopUntil - Date.now() - clockOffset) / 1000)); const el = $('#shopLeft'); if (el) el.textContent = r; }; t(); timerInt = setInterval(t, 500); }

function showQuestion(p) {
  const key = `${p.qIndex}:${p.round}`; const main = $('#main');
  if (curQKey === key && $('#qbox')) { startTimer(); return; }
  curQKey = key; submitted = false; lastResult = null;
  const q = p.question;
  main.innerHTML = `<div class="panel"><div class="row between small"><span class="badge l${q.level}">${['', 'Nhận biết', 'Thông hiểu', 'Vận dụng'][q.level]}</span><span class="muted">Câu ${p.qNumber}/${p.qGrand}${p.round === 'bonus' ? ' • Bổ sung' : ''}</span><b id="tLeft"></b></div>
    <div class="timer-bar"><i id="tBar" style="width:100%"></i></div>
    <div id="qhead"></div><div id="qbox"></div>
    <div class="submit-bar"><button class="btn gold lg" id="btnSubmit" disabled>${icon('check')} Gửi đáp án</button></div></div>`;
  $('#qhead').innerHTML = q.type === 'hotspot' ? `<div class="q-text rich">${rich(q.text)}</div>` : questionHeader(q); renderMath($('#qhead'));
  ui = renderAnswerUI($('#qbox'), q, { onChange: (ok) => { $('#btnSubmit').disabled = !ok || submitted; } });
  $('#btnSubmit').onclick = submit;
  if (me?.answeredCurrent) markSubmitted();
  startTimer();
  stage?.homeCamera?.(0);
}
function startTimer() {
  clearInterval(timerInt);
  const total = ph.question.time_limit * 1000;
  const tick = () => {
    const remain = ph.paused ? ph.remaining : Math.max(0, ph.deadline - Date.now() - clockOffset);
    const bar = $('#tBar'); if (!bar) return clearInterval(timerInt);
    bar.style.width = (remain / total * 100) + '%'; $('#tLeft').textContent = `${Math.ceil(remain / 1000)} giây`;
    if (remain <= 0 && !submitted) { ui?.lock(); $('#btnSubmit').disabled = true; $('#btnSubmit').textContent = 'Hết giờ'; clearInterval(timerInt); }
  };
  tick(); timerInt = setInterval(tick, 250);
}
function submit() {
  if (submitted || !ui) return;
  submitted = true; $('#btnSubmit').disabled = true; sfx.submit();
  socket.emit('player:answer', { qIndex: ph.qIndex, answer: ui.getAnswer() }, (r) => {
    if (r?.error) { toast(r.error, 'err'); if (!/đã gửi/.test(r.error)) { submitted = false; $('#btnSubmit').disabled = false; } else markSubmitted(); return; }
    markSubmitted();
  });
}
function markSubmitted() {
  submitted = true; ui?.lock();
  const b = $('#btnSubmit'); if (b) { b.disabled = true; b.innerHTML = `${icon('check')} Đã gửi – chờ công bố`; }
  const h = stage?.heroes.get(me?.id); if (h) { h.setReady(true); h.play('jump'); }
}

// ---------- kết quả ----------
function onResult(r) {
  lastResult = { ...r, qIndex: ph?.qIndex };
  ui?.lock(); if (ui && r.reveal) ui.reveal(r.reveal);
  stage?.heroes.get(me?.id)?.setReady(false);
  const main = $('#main'); const card = document.createElement('div'); card.className = 'panel';
  if (!r.answered) card.innerHTML = `<div class="feedback try"><div class="big">Câu hỏi đã kết thúc</div><p>Em chưa kịp gửi đáp án – không sao cả! Xem giải thích rồi sẵn sàng cho câu tiếp theo nhé.</p></div>`;
  else if (r.pending) card.innerHTML = `<div class="feedback good"><div class="big">Đã nộp bài!</div><p>Giáo viên sẽ chấm bài tự luận của em.</p>${rewards(r)}</div>`;
  else if (r.correct || r.ratio > 0) {
    card.innerHTML = `<div class="feedback good"><div class="big">${r.correct ? 'Chính xác!' : `Đúng ${Math.round(r.ratio * 100)}%!`}</div>${r.ult ? '<p><b>Tuyệt kỹ liên hoàn được kích hoạt!</b></p>' : ''}${rewards(r)}${r.damage ? `<p>Em gây <b>${r.damage}</b> sát thương${r.crit ? ' (chí mạng!)' : ''}</p>` : ''}${r.levelUp ? '<p><b>Lên cấp!</b></p>' : ''}</div>`;
    sfx.correct(); setTimeout(() => sfx.coins(3), 400);
    if (stage && me && r.damage) stage.attackWave({ results: [{ id: me.id, damage: r.damage, crit: r.crit, ult: r.ult, levelUp: r.levelUp, skillHit: r.skillHit, dragon: r.dragon }] });
  } else {
    card.innerHTML = `<div class="feedback try"><div class="big">Cố lên!</div><p>${ENCOURAGE[Math.floor(Math.random() * ENCOURAGE.length)]}</p>${rewards(r)}</div>`;
    sfx.encourage(); stage?.heroAnim(me?.id, 'cheer');
  }
  if (r.explanation) card.insertAdjacentHTML('beforeend', `<div class="explain rich"><b>Giải thích:</b> ${rich(r.explanation)}</div>`);
  if (r.combo) card.insertAdjacentHTML('beforeend', '<p class="center"><span class="badge gold">Kỹ năng liên hoàn của cả lớp!</span></p>');
  if (r.unity) card.insertAdjacentHTML('beforeend', '<p class="center"><span class="badge gold">Sức mạnh đoàn kết!</span></p>');
  main.prepend(card); renderMath(card); window.scrollTo({ top: 0, behavior: 'smooth' });
}
const rewards = (r) => `<div class="reward-row">${r.knowledge ? `<span class="reward" style="color:#8dffb8">${icon('book')} +${Math.round(r.knowledge)} điểm kiến thức</span>` : ''}${r.xp ? `<span class="reward" style="color:#ffe28a;animation-delay:.1s">${icon('star')} +${r.xp} KN</span>` : ''}${r.gold ? `<span class="reward" style="color:#ffd36b;animation-delay:.2s">${icon('coin')} +${r.gold} vàng</span>` : ''}${r.energy ? `<span class="reward" style="color:#8fdcff;animation-delay:.3s">${icon('energy')} +${r.energy} năng lượng</span>` : ''}</div>`;

function onEvent(ev) {
  const icons = { gold_rain: 'coin', dragon_ally: 'dragon', secret_shop: 'chest', legendary_chest: 'chest', monster_sleep: 'star', frog: 'wand', glow_up: 'star', mystery_box: 'gift', team_combo: 'bolt', boss_roar: 'shield', boss_transform: 'bolt' };
  const d = document.createElement('div'); d.className = 'event-flash';
  let extra = ''; if (ev.gifts && me && ev.gifts[me.id]) extra = `<p>Em nhận được: <b>${esc(meta?.shop[ev.gifts[me.id]]?.name || '')}</b></p>`;
  d.innerHTML = `<div class="card">${icon(icons[ev.type] || 'star')}<h3>${esc(ev.name)}</h3><p>${esc(ev.desc)}</p>${extra}</div>`;
  document.body.appendChild(d); setTimeout(() => d.remove(), 3200);
  sfx.event();
  if (stage) {
    if (ev.type === 'gold_rain') { stage.fx.coins(stage.heroes.get(me?.id)?.root.position || { x: 0, z: 0 }, 25, 3, () => sfx.coin()); }
    else if (['legendary_chest', 'mystery_box'].includes(ev.type)) { sfx.chest(); stage.heroAnim(me?.id, 'celebrate'); }
    else if (ev.type === 'glow_up') { stage.heroes.get(me?.id)?.setAura(1); sfx.upgrade(); }
    else if (ev.type === 'dragon_ally') { sfx.dragon(); const h = stage.heroes.get(me?.id); if (h) stage.summonMiniDragon(h); }
    else if (ev.type === 'frog') { sfx.frog(); stage.boss?.setFrog(true); stage.monsters.forEach(m => m.setFrog(true)); }
    else if (ev.type === 'monster_sleep') { sfx.snore(); stage.boss?.setSleep(true); stage.monsters.forEach(m => m.setSleep(true)); }
    else if (ev.type === 'boss_roar') { sfx.roar(); stage.boss?.roar(); }
  }
  if (ev.type === 'secret_shop') renderActions();
}
function onFinal(f) {
  const main = $('#main'); localStorage.removeItem(keyFor(code));
  main.innerHTML = `<div class="panel fancy center" id="finalCard"><h1>${f.defeated ? 'Chiến thắng!' : 'Hoàn thành hành trình!'}</h1>
    ${f.rank ? `<p class="badge gold" style="font-size:1.1rem">Hạng ${f.rank} của lớp</p>` : '<p>Em đã chiến đấu rất dũng cảm!</p>'}
    <div class="grid2" style="margin-top:12px">
      <div class="panel"><div class="muted small">Điểm kiến thức</div><div class="logo"><span class="l1" style="font-size:2.4rem">${f.knowledge}</span></div></div>
      <div class="panel"><div class="muted small">Số câu đúng</div><div class="logo"><span class="l1" style="font-size:2.4rem">${f.correct}/${f.answered}</span></div></div>
      <div class="panel"><div class="muted small">Chuỗi đúng dài nhất</div><b style="font-size:1.6rem">${f.bestStreak}</b></div>
      <div class="panel"><div class="muted small">Cấp nhân vật • Sát thương</div><b style="font-size:1.6rem">${f.level} • ${f.damage}</b></div>
    </div>
    ${f.teams && f.team >= 0 ? `<p style="margin-top:10px">Đội của em: <b>${esc(f.teams.find(t => t.team === f.team)?.name || '')}</b> – hạng ${f.teams.findIndex(t => t.team === f.team) + 1}</p>` : ''}
    <p class="muted small">Hãy xem lại các câu chưa đúng cùng giáo viên để mạnh hơn ở trận sau!</p></div>`;
  sfx.applause(3);
}
