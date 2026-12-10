'use strict';
// POST /api/court-vote  { name, token, suspect, choice:'execute'|'save' } → 재판 투표 (학생당 용의자 1회)
const { handler, HttpError } = require('../lib/http');
const { getDb } = require('../lib/db');
const { authenticate } = require('../lib/student');

module.exports = handler(async (body) => {
  const db = getDb();
  const me = await authenticate(db, body.name, body.token);
  if (me.isAlive === false) throw new HttpError(403, '탈락한 학생은 투표할 수 없습니다.');
  if (body.choice !== 'execute' && body.choice !== 'save') throw new HttpError(400, '투표 값이 올바르지 않습니다.');

  const court = (await db.ref('courtStatus').once('value')).val();
  const suspects = (court && court.suspects) || [];
  if (!court || !court.active || !suspects.includes(body.suspect)) {
    throw new HttpError(400, '진행 중인 재판의 용의자가 아닙니다.');
  }

  const voted = await db.ref(`private/courtVoters/${body.suspect}/${me.name}`)
    .transaction((cur) => (cur === null ? body.choice : undefined));
  if (!voted.committed) throw new HttpError(409, '이미 이 용의자에게 투표했습니다.');

  await db.ref(`courtVotes/${body.suspect}/${body.choice}`).transaction((n) => (n || 0) + 1);
  return { ok: true };
});
