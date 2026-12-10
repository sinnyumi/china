'use strict';
const crypto = require('crypto');
const { HttpError } = require('./http');
const { NAME_RE, ROLE } = require('./game');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function cleanName(name) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n || !NAME_RE.test(n)) throw new HttpError(400, '이름 형식이 올바르지 않습니다.');
  return n;
}

// 이름 + 토큰으로 학생 본인 확인
async function authenticate(db, rawName, token) {
  const name = cleanName(rawName);
  const [tokSnap, stuSnap] = await Promise.all([
    db.ref(`private/tokens/${name}`).once('value'),
    db.ref(`private/students/${name}`).once('value'),
  ]);
  if (!stuSnap.exists()) throw new HttpError(404, '등록되지 않은 이름입니다.');
  const saved = tokSnap.val();
  if (!saved || !token || !safeEqual(saved, token)) {
    throw new HttpError(401, '인증 정보가 올바르지 않습니다. 다시 로그인하세요.');
  }
  return stuSnap.val();
}

// 학생 본인에게만 보여줄 정보를 모아 반환 (다른 학생의 역할은 절대 포함하지 않음)
async function buildMe(db, student) {
  const name = student.name;
  const [roundSnap, pc, mk, ds] = await Promise.all([
    db.ref('round').once('value'),
    db.ref(`private/policeChecks/${name}`).once('value'),
    db.ref(`private/mafiaKills/${name}`).once('value'),
    db.ref(`private/doctorSaves/${name}`).once('value'),
  ]);
  const round = roundSnap.val() || 1;
  let teammates = [];
  if (student.role === ROLE.MAFIA) {
    const all = (await db.ref('private/students').once('value')).val() || {};
    teammates = Object.values(all)
      .filter((s) => s.role === ROLE.MAFIA && s.name !== name)
      .map((s) => s.name);
  }
  const police = pc.val();
  return {
    me: { name, role: student.role, isAlive: student.isAlive !== false, profile: student.profile },
    round,
    teammates,
    police: police && police.round === round ? police : null,
    mafiaKill: mk.val(),
    doctorSave: ds.val(),
  };
}

module.exports = { safeEqual, cleanName, authenticate, buildMe };
