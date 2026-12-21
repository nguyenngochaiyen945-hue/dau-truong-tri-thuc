// Báo cáo kết quả học tập: thống kê, xuất Excel / CSV / PDF
'use strict';
const path = require('path');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');
const { db } = require('./db');
const Q = require('./questions');
const { TEAM_NAMES } = require('./game/room');

function buildReport(sessionId, teacherId) {
  const s = db.prepare('SELECT * FROM game_sessions WHERE id=? AND teacher_id=?').get(sessionId, teacherId);
  if (!s) return null;
  const settings = JSON.parse(s.settings);
  const questions = JSON.parse(s.questions_snapshot);
  const players = db.prepare('SELECT * FROM session_players WHERE session_id=? ORDER BY knowledge DESC, correct DESC, name').all(sessionId);
  const answers = db.prepare("SELECT * FROM answers WHERE session_id=? AND round='main'").all(sessionId);
  const qkey = (i) => `${s.code}:${s.id}:${i}`;

  const byPlayer = new Map(players.map(p => [p.id, []]));
  answers.forEach(a => byPlayer.get(a.player_id)?.push(a));

  const playerRows = players.map((p, i) => {
    const list = byPlayer.get(p.id) || [];
    const objective = list.filter(a => !a.needs_grading);
    const correct = objective.filter(a => a.is_correct).length;
    const knowledge = list.reduce((s2, a) => s2 + a.points + a.speed_bonus, 0);
    const avgTime = list.length ? list.reduce((s2, a) => s2 + a.time_ms, 0) / list.length / 1000 : 0;
    return {
      rank: i + 1, id: p.id, name: p.name, studentCode: p.student_code, hero: p.hero, team: p.team, teamName: p.team >= 0 ? TEAM_NAMES[p.team] : '',
      knowledge: Math.round(knowledge * 10) / 10, answered: list.length, correct, wrong: objective.length - correct,
      unanswered: questions.length - list.length, accuracy: objective.length ? Math.round(correct / objective.length * 100) : 0,
      avgTime: Math.round(avgTime * 10) / 10, xp: p.xp, gold: p.gold, level: p.level, power: p.power,
      pendingEssays: list.filter(a => a.needs_grading && !a.graded).length,
    };
  }).sort((a, b) => b.knowledge - a.knowledge || b.correct - a.correct).map((r, i) => ({ ...r, rank: i + 1 }));

  const qStats = questions.map((q, i) => {
    const list = answers.filter(a => a.q_index === i);
    const correct = list.filter(a => a.is_correct).length;
    const avgRatio = list.length ? list.reduce((s2, a) => s2 + a.ratio, 0) / list.length : 0;
    return {
      index: i, number: i + 1, type: q.type, typeName: Q.TYPES[q.type], level: q.level, levelName: Q.LEVELS[q.level], text: q.type === 'fill' ? String(q.data.text).replace(/\[([^\]]+)\]/g, (m, a) => `[${a.split('|')[0].trim()}]`) : q.data.text,
      answered: list.length, correct, wrong: list.length - correct, rate: list.length ? Math.round(correct / list.length * 100) : 0,
      avgScore: Math.round(avgRatio * 100), avgTime: list.length ? Math.round(list.reduce((s2, a) => s2 + a.time_ms, 0) / list.length / 100) / 10 : 0,
      answerText: Q.answerText(q), points: q.points,
    };
  });
  const levelStats = [1, 2, 3].map(l => {
    const idx = new Set(questions.map((q, i) => (q.level === l ? i : -1)).filter(i => i >= 0));
    const list = answers.filter(a => idx.has(a.q_index) && !a.needs_grading);
    const c = list.filter(a => a.is_correct).length;
    return { level: l, name: Q.LEVELS[l], questions: idx.size, answers: list.length, correct: c, rate: list.length ? Math.round(c / list.length * 100) : 0 };
  });
  const hardest = qStats.filter(q => q.answered > 0 && q.type !== 'essay').sort((a, b) => a.rate - b.rate).slice(0, 5).filter(q => q.rate < 70);
  let teams = null;
  if (settings.mode === 'team') {
    const map = new Map();
    playerRows.forEach(p => { if (p.team < 0) return; const t = map.get(p.team) || { team: p.team, name: TEAM_NAMES[p.team], members: 0, total: 0, correct: 0, answered: 0 }; t.members++; t.total += p.knowledge; t.correct += p.correct; t.answered += p.answered; map.set(p.team, t); });
    teams = [...map.values()].map(t => ({ ...t, avg: Math.round(t.total / t.members * 10) / 10, accuracy: t.answered ? Math.round(t.correct / t.answered * 100) : 0 })).sort((a, b) => b.avg - a.avg).map((t, i) => ({ ...t, rank: i + 1 }));
  }
  const essays = answers.filter(a => a.needs_grading).map(a => {
    const p = players.find(x => x.id === a.player_id); const q = questions[a.q_index];
    return { answerId: a.id, player: p?.name, qNumber: a.q_index + 1, question: q?.data.text, rubric: q?.data.rubric, answer: JSON.parse(a.answer || 'null'), maxPoints: q?.points, points: a.points, graded: !!a.graded, comment: a.teacher_comment };
  });
  const total = answers.filter(a => !a.needs_grading);
  const maxKnowledge = questions.reduce((s2, q) => s2 + q.points, 0);
  return {
    session: { id: s.id, code: s.code, title: s.set_title, mode: settings.mode, created_at: s.created_at, started_at: s.started_at, ended_at: s.ended_at, status: s.status, bossDefeated: !!s.boss_defeated },
    summary: {
      players: players.length, questions: questions.length, maxKnowledge,
      accuracy: total.length ? Math.round(total.filter(a => a.is_correct).length / total.length * 100) : 0,
      avgKnowledge: playerRows.length ? Math.round(playerRows.reduce((s2, p) => s2 + p.knowledge, 0) / playerRows.length) : 0,
      avgTime: answers.length ? Math.round(answers.reduce((s2, a) => s2 + a.time_ms, 0) / answers.length / 100) / 10 : 0,
    },
    players: playerRows, questions: qStats, levels: levelStats, hardest, teams, essays,
    detail: answers.map(a => ({ player: a.player_id, q: a.q_index, ratio: a.ratio, text: Q.describeAnswer(questions[a.q_index], qkey(a.q_index), JSON.parse(a.answer || 'null')) })),
  };
}

const MODE = { individual: 'Cá nhân', team: 'Đồng đội', classboss: 'Cả lớp đánh Boss' };
const fmtDate = (t) => t ? new Date(t).toLocaleString('vi-VN', { timeZone: process.env.TZ_DISPLAY || 'Asia/Ho_Chi_Minh' }) : '';

function playersTable(r) {
  return [['Hạng', 'Họ tên', 'Mã HS', 'Đội', 'Điểm kiến thức', 'Số câu trả lời', 'Đúng', 'Sai', 'Bỏ trống', 'Tỉ lệ chính xác (%)', 'TG trả lời TB (giây)', 'Cấp nhân vật', 'Tự luận chờ chấm'],
    ...r.players.map(p => [p.rank, p.name, p.studentCode, p.teamName, p.knowledge, p.answered, p.correct, p.wrong, p.unanswered, p.accuracy, p.avgTime, p.level, p.pendingEssays])];
}

function toXlsx(r) {
  const wb = XLSX.utils.book_new();
  const info = [['BÁO CÁO KẾT QUẢ – ĐẤU TRƯỜNG TRI THỨC'], [], ['Bộ câu hỏi', r.session.title], ['Mã phòng', r.session.code], ['Chế độ', MODE[r.session.mode]], ['Thời gian', fmtDate(r.session.started_at || r.session.created_at)],
    ['Số học sinh', r.summary.players], ['Số câu hỏi', r.summary.questions], ['Tỉ lệ chính xác cả lớp (%)', r.summary.accuracy], ['Điểm kiến thức TB', r.summary.avgKnowledge], ['Điểm tối đa', r.summary.maxKnowledge], ['Boss bị đánh bại', r.session.bossDefeated ? 'Có' : 'Chưa'],
    [], ['Theo mức độ', 'Số câu', 'Lượt trả lời', 'Đúng', 'Tỉ lệ (%)'], ...r.levels.map(l => [l.name, l.questions, l.answers, l.correct, l.rate])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Tổng quan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(playersTable(r)), 'Học sinh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Câu', 'Dạng', 'Mức độ', 'Nội dung', 'Đáp án đúng', 'Lượt trả lời', 'Đúng', 'Sai', 'Tỉ lệ đúng (%)', 'Điểm TB (%)', 'TG TB (giây)'],
    ...r.questions.map(q => [q.number, q.typeName, q.levelName, q.text, q.answerText, q.answered, q.correct, q.wrong, q.rate, q.avgScore, q.avgTime])]), 'Câu hỏi');
  if (r.teams) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Hạng', 'Đội', 'Số thành viên', 'Điểm TB / thành viên', 'Tỉ lệ chính xác (%)'], ...r.teams.map(t => [t.rank, t.name, t.members, t.avg, t.accuracy])]), 'Đồng đội');
  const pname = new Map(r.players.map(p => [p.id, p.name]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', 'Câu', 'Câu trả lời', 'Tỉ lệ điểm'], ...r.detail.map(d => [pname.get(d.player), d.q + 1, d.text, d.ratio])]), 'Chi tiết');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function toCsv(r) {
  const rows = playersTable(r);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

function toPdf(r, res) {
  const fonts = path.join(__dirname, '..', 'fonts');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Báo cáo Đấu Trường Tri Thức' } });
  doc.registerFont('R', path.join(fonts, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(fonts, 'DejaVuSans-Bold.ttf'));
  doc.pipe(res);
  const W = doc.page.width - 80;
  doc.font('B').fontSize(17).fillColor('#5b2a86').text('BÁO CÁO KẾT QUẢ – ĐẤU TRƯỜNG TRI THỨC', { align: 'center' });
  doc.moveDown(0.3).font('R').fontSize(10).fillColor('#333')
    .text(`Bộ câu hỏi: ${r.session.title}   •   Mã phòng: ${r.session.code}   •   Chế độ: ${MODE[r.session.mode]}`, { align: 'center' })
    .text(`Thời gian: ${fmtDate(r.session.started_at || r.session.created_at)}`, { align: 'center' });
  doc.moveDown(0.8);
  const box = (label, val, x, y) => { doc.roundedRect(x, y, 120, 46, 6).fillAndStroke('#f4eefc', '#c9b3ea'); doc.fillColor('#5b2a86').font('B').fontSize(16).text(val, x, y + 6, { width: 120, align: 'center' }); doc.font('R').fontSize(8).fillColor('#555').text(label, x, y + 29, { width: 120, align: 'center' }); };
  const y0 = doc.y;
  box('Học sinh', String(r.summary.players), 40, y0); box('Câu hỏi', String(r.summary.questions), 170, y0); box('Tỉ lệ chính xác', r.summary.accuracy + '%', 300, y0); box('Điểm TB / tối đa', `${r.summary.avgKnowledge}/${r.summary.maxKnowledge}`, 430, y0);
  doc.y = y0 + 60;
  // biểu đồ theo mức độ
  doc.font('B').fontSize(12).fillColor('#222').text('Kết quả theo mức độ nhận thức', 40);
  doc.moveDown(0.3);
  r.levels.forEach(l => {
    const y = doc.y; doc.font('R').fontSize(9).fillColor('#333').text(`${l.name} (${l.questions} câu)`, 40, y + 2, { width: 120 });
    doc.rect(165, y, 300, 12).fill('#eee'); doc.rect(165, y, 3 * l.rate, 12).fill(['#4caf50', '#2196f3', '#ff9800'][l.level - 1]);
    doc.fillColor('#333').text(`${l.rate}%`, 472, y + 2); doc.y = y + 18;
  });
  doc.moveDown(0.5);
  const table = (headers, widths, rows) => {
    const draw = (cells, bold, fill) => {
      const y = doc.y; const h = Math.max(16, ...cells.map((c, i) => doc.font(bold ? 'B' : 'R').fontSize(8).heightOfString(String(c), { width: widths[i] - 6 }) + 6));
      if (y + h > doc.page.height - 50) { doc.addPage(); return draw(cells, bold, fill); }
      if (fill) doc.rect(40, y, W, h).fill(fill);
      let x = 40; cells.forEach((c, i) => { doc.fillColor('#222').font(bold ? 'B' : 'R').fontSize(8).text(String(c), x + 3, y + 3, { width: widths[i] - 6 }); x += widths[i]; });
      doc.y = y + h; return null;
    };
    draw(headers, true, '#e6dcf5'); rows.forEach((r2, i) => draw(r2, false, i % 2 ? '#faf8fd' : null));
  };
  doc.font('B').fontSize(12).fillColor('#222').text('Kết quả từng học sinh', 40); doc.moveDown(0.3);
  table(['#', 'Họ tên', 'Mã HS', 'Điểm KT', 'Đúng', 'Sai', 'Chính xác', 'TG TB'], [26, 160, 70, 60, 45, 45, 55, 54],
    r.players.map(p => [p.rank, p.name + (p.teamName ? ` (${p.teamName})` : ''), p.studentCode, p.knowledge, p.correct, p.wrong, p.accuracy + '%', p.avgTime + 's']));
  if (r.teams) { doc.moveDown(0.8); doc.font('B').fontSize(12).text('Kết quả đồng đội (điểm trung bình theo thành viên)', 40); doc.moveDown(0.3); table(['Hạng', 'Đội', 'Thành viên', 'Điểm TB', 'Chính xác'], [40, 200, 80, 100, 95], r.teams.map(t => [t.rank, t.name, t.members, t.avg, t.accuracy + '%'])); }
  doc.moveDown(0.8); doc.font('B').fontSize(12).text('Thống kê theo câu hỏi', 40); doc.moveDown(0.3);
  table(['Câu', 'Nội dung', 'Mức độ', 'Đáp án đúng', 'Tỉ lệ đúng'], [30, 220, 65, 145, 55], r.questions.map(q => [q.number, q.text.slice(0, 200), q.levelName, q.answerText.slice(0, 150), q.rate + '%']));
  if (r.hardest.length) { doc.moveDown(0.8); doc.font('B').fontSize(12).text('Câu hỏi cần ôn tập lại (nhiều học sinh trả lời sai)', 40); doc.moveDown(0.3); r.hardest.forEach(q => doc.font('R').fontSize(9).text(`• Câu ${q.number} (${q.rate}% đúng): ${q.text.slice(0, 160)}`, 48)); }
  doc.end();
}

module.exports = { buildReport, toXlsx, toCsv, toPdf };
