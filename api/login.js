'use strict';
// POST /api/login  { name, token? } → 이름 확인, 기기 토큰 발급, 내 정보 반환
const crypto = require('crypto');
const { handler, HttpError } = require('../lib/http');
const { getDb } = require('../lib/db');
const { cleanName, safeEqual, buildMe } = require('../lib/student');

module.exports = handler(async (body) => {
  const db = getDb();
  const name = cleanName(body.name);
  const stuSnap = await db.ref(`private/students/${name}`).once('value');
  if (!stuSnap.exists()) throw new HttpError(404, '등록되지 않은 이름입니다. 교사가 게임을 시작했는지 확인하세요.');

  // 먼저 접속한 기기가 이름을 차지한다 (같은 기기는 저장된 토큰으로 재접속 가능)
  const newToken = crypto.randomBytes(16).toString('hex');
  const tx = await db.ref(`private/tokens/${name}`).transaction((cur) => (cur === null ? newToken : undefined));
  let token = newToken;
  if (!tx.committed) {
    const saved = tx.snapshot.val();
    if (!body.token || !safeEqual(saved, body.token)) {
      throw new HttpError(403, '이미 다른 기기에서 접속한 이름입니다. 교사에게 문의하세요.');
    }
    token = body.token;
  }
  return { token, ...(await buildMe(db, stuSnap.val())) };
});
