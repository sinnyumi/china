'use strict';
const crypto = require('crypto');
const { HttpError } = require('./http');
const game = require('./game');

const signal = (type) => ({ type, ts: Date.now() });
const emptyTimer = { running: false, endsAt: 0 };

function requireTeacher(password) {
  const expected = process.env.TEACHER_PASSWORD;
  if (!expected) throw new HttpError(500, '서버에 TEACHER_PASSWORD 환경변수가 설정되지 않았습니다.');
  const a = Buffer.from(String(password || ''));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(401, '교사 비밀번호가 올바르지 않습니다.');
  }
}

async function readAll(db) {
  return (await db.ref('/').once('value')).val() || {};
}

const actions = {
  // 교사 화면에 필요한 모든 정보(역할, 투표, 능력 지목 포함)
  async state(db) {
    const v = await readAll(db);
    const p = v.private || {};
    return {
      serverNow: Date.now(),
      round: v.round || 1,
      timer: v.timer || emptyTimer,
      courtStatus: { active: !!(v.courtStatus && v.courtStatus.active), suspects: (v.courtStatus && v.courtStatus.suspects) || [] },
      courtVotes: v.courtVotes || {},
      gameResult: v.gameResult || null,
      students: p.students || {},
      rawVotes: p.rawVotes || {},
      mafiaKills: p.mafiaKills || {},
      doctorSaves: p.doctorSaves || {},
      hints: p.hints || {},
      claimed: Object.keys(p.tokens || {}),
    };
  },

  // 사건 유포 및 역할 배분
  async generate(db, body) {
    const names = game.parseNames(body.names);
    const input = {
      names,
      mafia: game.toInt(body.mafia),
      police: game.toInt(body.police),
      doctor: game.toInt(body.doctor),
      counts: body.counts,
    };
    const errors = game.validateSetup(input);
    if (errors.length) throw new HttpError(400, errors.join('\n'));

    const students = game.assignRoles(input);
    const hints = game.generateHints(students);
    const pub = {};
    Object.values(students).forEach((s) => { pub[s.name] = { name: s.name, isAlive: true }; });

    await db.ref('/').set({
      private: {
        students,
        hints: { r1: { text: hints.r1, revealed: false }, r2: { text: hints.r2, revealed: false } },
      },
      publicStudents: pub,
      cluesPool: game.CLUES,
      round: 1,
      timer: emptyTimer,
      courtStatus: { active: false },
      signal: signal('INIT'),
    });
    return {
      mafia: Object.values(students).filter((s) => s.role === game.ROLE.MAFIA).map((s) => `${s.name}(${s.profile.hobby})`),
      hints,
    };
  },

  async startTimer(db, body) {
    const seconds = Math.min(1800, Math.max(10, game.toInt(body.seconds) || 300));
    await db.ref('/').update({ timer: { running: true, endsAt: Date.now() + seconds * 1000 }, signal: signal('START_TIMER') });
    return { ok: true };
  },

  async startCourt(db) {
    const v = await readAll(db);
    const p = v.private || {};
    const suspects = game.topSuspects(p.students || {}, p.rawVotes || {}, 3);
    if (suspects.length === 0) throw new HttpError(400, '제출된 수사기록이 없습니다.');
    const initVotes = {};
    suspects.forEach((n) => { initVotes[n] = { execute: 0, save: 0 }; });
    await db.ref('/').update({
      courtVotes: initVotes,
      'private/courtVoters': null,
      courtStatus: { active: true, suspects },
      signal: signal('START_COURT'),
    });
    return { suspects };
  },

  // 재판 결과 + 마피아 살해/의사 보호를 한 번에 처리 (하나의 update로 원자적으로 반영)
  async closeCourt(db) {
    const v = await readAll(db);
    const p = v.private || {};
    const court = v.courtStatus;
    if (!court || !court.active) throw new HttpError(400, '진행 중인 재판이 없습니다.');
    const result = game.resolveCourt({
      suspects: court.suspects || [],
      courtVotes: v.courtVotes || {},
      students: p.students || {},
      mafiaKills: p.mafiaKills || {},
      doctorSaves: p.doctorSaves || {},
    });
    const updates = {
      'private/students': result.students,
      'private/rawVotes': null,
      'private/mafiaKills': null,
      'private/doctorSaves': null,
      'private/policeChecks': null,
      'private/courtVoters': null,
      courtVotes: null,
      courtStatus: { active: false },
      signal: signal('RESET_ROUND'),
    };
    Object.values(result.students).forEach((s) => { updates[`publicStudents/${s.name}/isAlive`] = s.isAlive !== false; });
    await db.ref('/').update(updates);
    return {
      killed: result.killed.map((n) => ({ name: n, isMafia: result.students[n].role === game.ROLE.MAFIA })),
      saved: result.saved,
      mafiaKilled: result.mafiaKilled,
      doctorSaved: result.doctorSaved,
    };
  },

  async nextRound(db) {
    const round = (await db.ref('round').once('value')).val() || 1;
    if (round >= 2) throw new HttpError(400, '이미 2라운드입니다. 결과 발표를 사용하세요.');
    await db.ref('/').update({ round: 2, 'private/rawVotes': null, timer: emptyTimer, signal: signal('START_ROUND2') });
    return { ok: true };
  },

  async endGame(db) {
    const students = (await db.ref('private/students').once('value')).val() || {};
    const result = game.checkWinner(students);
    await db.ref('/').update({ gameResult: result, signal: signal('GAME_OVER') });
    return result;
  },

  async revealHint(db, body) {
    const r = body.round === 2 ? 'r2' : 'r1';
    await db.ref(`private/hints/${r}/revealed`).set(true);
    return { ok: true };
  },

  // 다른 기기가 차지한 이름을 풀어준다 (학생이 폰을 바꿔야 할 때)
  async releaseName(db, body) {
    const name = String(body.name || '');
    if (!game.NAME_RE.test(name)) throw new HttpError(400, '이름 형식이 올바르지 않습니다.');
    await db.ref(`private/tokens/${name}`).remove();
    return { ok: true };
  },

  async reset(db) {
    await db.ref('/').set({
      round: 1,
      timer: emptyTimer,
      courtStatus: { active: false },
      signal: signal('RESET_ALL'),
    });
    return { ok: true };
  },
};

module.exports = { actions, requireTeacher };
