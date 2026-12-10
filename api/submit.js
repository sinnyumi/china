'use strict';
// POST /api/submit  { name, token, votes:[이름,...] } → 수사 기록(마피아 지목) 제출
const { handler, HttpError } = require('../lib/http');
const { getDb } = require('../lib/db');
const { authenticate } = require('../lib/student');

module.exports = handler(async (body) => {
  const db = getDb();
  const me = await authenticate(db, body.name, body.token);
  if (me.isAlive === false) throw new HttpError(403, '탈락한 학생은 제출할 수 없습니다.');

  const timer = (await db.ref('timer').once('value')).val();
  if (!timer || !timer.endsAt || Date.now() < timer.endsAt - 1500) {
    throw new HttpError(400, '조사 시간이 끝난 후에 제출할 수 있습니다.');
  }

  const votes = Array.isArray(body.votes) ? [...new Set(body.votes.map(String))] : [];
  if (votes.length < 1 || votes.length > 3) throw new HttpError(400, '용의자는 1~3명을 선택해야 합니다.');
  const pub = (await db.ref('publicStudents').once('value')).val() || {};
  for (const v of votes) {
    if (v === me.name) throw new HttpError(400, '자기 자신은 지목할 수 없습니다.');
    if (!pub[v] || pub[v].isAlive === false) throw new HttpError(400, `지목할 수 없는 대상입니다: ${v}`);
  }
  await db.ref(`private/rawVotes/${me.name}`).set(votes);
  return { ok: true };
});
