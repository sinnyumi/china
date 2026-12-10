'use strict';
// POST /api/ability  { name, token, type:'police'|'mafia'|'doctor', target } → 역할 능력 사용(라운드당 1회)
const { handler, HttpError } = require('../lib/http');
const { getDb } = require('../lib/db');
const { authenticate, buildMe, cleanName } = require('../lib/student');
const { ROLE } = require('../lib/game');

const ABILITY = {
  police: { role: ROLE.POLICE, node: 'policeChecks' },
  mafia: { role: ROLE.MAFIA, node: 'mafiaKills' },
  doctor: { role: ROLE.DOCTOR, node: 'doctorSaves' },
};

module.exports = handler(async (body) => {
  const db = getDb();
  const me = await authenticate(db, body.name, body.token);
  const spec = ABILITY[body.type];
  if (!spec) throw new HttpError(400, '알 수 없는 능력입니다.');
  if (me.role !== spec.role) throw new HttpError(403, '이 능력을 사용할 수 있는 역할이 아닙니다.');
  if (me.isAlive === false) throw new HttpError(403, '탈락한 학생은 능력을 사용할 수 없습니다.');

  const targetName = cleanName(body.target);
  const tSnap = await db.ref(`private/students/${targetName}`).once('value');
  const target = tSnap.val();
  if (!target || target.name !== targetName) throw new HttpError(400, '대상을 찾을 수 없습니다.');
  if (target.isAlive === false) throw new HttpError(400, '이미 탈락한 대상입니다.');
  if (target.name === me.name) throw new HttpError(400, '자기 자신은 대상으로 선택할 수 없습니다.');
  if (body.type === 'mafia' && target.role === ROLE.MAFIA) throw new HttpError(400, '동료 마피아는 지목할 수 없습니다.');

  const round = (await db.ref('round').once('value')).val() || 1;
  const value = body.type === 'police'
    ? { round, targetName, isMafiaResult: target.role === ROLE.MAFIA }
    : targetName;

  // 라운드당 1회: 이미 기록이 있으면 거부 (동시 요청에도 안전하도록 트랜잭션 사용)
  const tx = await db.ref(`private/${spec.node}/${me.name}`).transaction((cur) => {
    const used = body.type === 'police' ? cur && cur.round === round : cur !== null;
    return used ? undefined : value;
  });
  if (!tx.committed) throw new HttpError(409, '이번 라운드에는 이미 능력을 사용했습니다.');
  return buildMe(db, me);
});
