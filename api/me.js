'use strict';
// POST /api/me  { name, token } → 내 역할/단서/능력 사용 현황
const { handler } = require('../lib/http');
const { getDb } = require('../lib/db');
const { authenticate, buildMe } = require('../lib/student');

module.exports = handler(async (body) => {
  const db = getDb();
  const student = await authenticate(db, body.name, body.token);
  return buildMe(db, student);
});
