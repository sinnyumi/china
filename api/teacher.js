'use strict';
// POST /api/teacher  { password, action, ... } → 교사 전용 동작 (비밀번호 필수)
// action: state | generate | startTimer | startCourt | closeCourt | nextRound | endGame | revealHint | releaseName | reset
const { handler, HttpError } = require('../lib/http');
const { getDb } = require('../lib/db');
const { actions, requireTeacher } = require('../lib/teacher-actions');

module.exports = handler(async (body) => {
  requireTeacher(body.password);
  const fn = Object.prototype.hasOwnProperty.call(actions, body.action) ? actions[body.action] : null;
  if (!fn) throw new HttpError(400, '알 수 없는 동작입니다.');
  return fn(getDb(), body);
});
