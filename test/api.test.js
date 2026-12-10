'use strict';
// 가짜(메모리) DB로 API 전체 흐름을 검증한다. 실제 Firebase 없이 실행된다.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

// ---- 메모리 DB ----
function createFakeDb() {
  let root = {};
  const clone = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
  const parts = (p) => String(p).split('/').filter(Boolean);
  const get = (p) => { let n = root; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : n; };
  const set = (p, v) => {
    const ks = parts(p);
    if (ks.length === 0) { root = v == null ? {} : clone(v); return; }
    let n = root;
    for (let i = 0; i < ks.length - 1; i++) { if (n[ks[i]] == null || typeof n[ks[i]] !== 'object') n[ks[i]] = {}; n = n[ks[i]]; }
    if (v == null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = clone(v);
  };
  const snap = (v) => ({ val: () => clone(v), exists: () => v != null });
  return {
    ref: (p = '/') => ({
      once: async () => snap(get(p)),
      set: async (v) => set(p, v),
      remove: async () => set(p, null),
      update: async (obj) => { for (const [k, v] of Object.entries(obj)) set(parts(p).concat(parts(k)).join('/'), v); },
      transaction: async (fn) => {
        const cur = get(p);
        const next = fn(cur);
        if (next === undefined) return { committed: false, snapshot: snap(cur) };
        set(p, next);
        return { committed: true, snapshot: snap(next) };
      },
    }),
    _root: () => root,
  };
}

const fake = createFakeDb();
const dbPath = require.resolve('../lib/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getDb: () => fake } };
process.env.TEACHER_PASSWORD = 'pw-test';

const teacherApi = require('../api/teacher');
const loginApi = require('../api/login');
const meApi = require('../api/me');
const submitApi = require('../api/submit');
const abilityApi = require('../api/ability');
const courtVoteApi = require('../api/court-vote');

async function call(handler, body, method = 'POST') {
  const res = { headers: {}, statusCode: 0, body: null,
    setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; } };
  await handler({ method, body }, res);
  return res;
}
const T = (action, extra = {}) => call(teacherApi, { password: 'pw-test', action, ...extra });

const names = ['가','나','다','라','마','바'];
const setup = { names: names.join(','), mafia: 2, police: 1, doctor: 1,
  counts: { hobby: [2,2,1,1], skill: [2,2,1,1], job: [2,2,1,1] } };
const tokens = {};
let roles = {};

test('교사 API: 비밀번호 없으면 401, GET은 405', async () => {
  assert.strictEqual((await call(teacherApi, { action: 'state' })).statusCode, 401);
  assert.strictEqual((await call(teacherApi, {}, 'GET')).statusCode, 405);
});

test('교사 API: 단서 합계가 틀리면 400 + 한국어 메시지', async () => {
  const bad = { ...setup, counts: { ...setup.counts, hobby: [3,3,3,3] } };
  const r = await T('generate', bad);
  assert.strictEqual(r.statusCode, 400);
  assert.ok(r.body.error.includes('취미'));
});

test('역할 배분 후 학생 공개 노드에는 역할이 없다', async () => {
  const r = await T('generate', setup);
  assert.strictEqual(r.statusCode, 200);
  const root = fake._root();
  assert.ok(root.private.students['가'].role);
  assert.ok(!('role' in root.publicStudents['가']));
  roles = Object.fromEntries(Object.values(root.private.students).map((s) => [s.name, s.role]));
});

test('로그인: 첫 기기는 토큰 발급, 다른 기기는 403, 같은 토큰은 재접속 허용', async () => {
  for (const n of names) {
    const r = await call(loginApi, { name: n });
    assert.strictEqual(r.statusCode, 200);
    tokens[n] = r.body.token;
    assert.strictEqual(r.body.me.role, roles[n]);
  }
  assert.strictEqual((await call(loginApi, { name: '가' })).statusCode, 403);
  assert.strictEqual((await call(loginApi, { name: '가', token: tokens['가'] })).statusCode, 200);
  assert.strictEqual((await call(loginApi, { name: '없는사람' })).statusCode, 404);
});

test('me: 토큰이 틀리면 401, 마피아에게만 동료 명단', async () => {
  assert.strictEqual((await call(meApi, { name: '가', token: 'x' })).statusCode, 401);
  const mafias = names.filter((n) => roles[n] === '마피아');
  const r = await call(meApi, { name: mafias[0], token: tokens[mafias[0]] });
  assert.deepStrictEqual(r.body.teammates, [mafias[1]]);
  const citizen = names.find((n) => roles[n] === '시민');
  assert.deepStrictEqual((await call(meApi, { name: citizen, token: tokens[citizen] })).body.teammates, []);
});

test('제출: 타이머 종료 전에는 400, 종료 후에는 성공, 자기 자신/3명 초과는 거부', async () => {
  const a = names[0], b = names[1], c = names[2], d = names[3];
  const auth = { name: a, token: tokens[a] };
  assert.strictEqual((await call(submitApi, { ...auth, votes: [b] })).statusCode, 400);
  await T('startTimer', { seconds: 10 });
  assert.strictEqual((await call(submitApi, { ...auth, votes: [b] })).statusCode, 400); // 아직 진행 중
  await fake.ref('timer').set({ running: true, endsAt: Date.now() - 1000 });            // 시간 종료로 만들기
  assert.strictEqual((await call(submitApi, { ...auth, votes: [a] })).statusCode, 400);
  assert.strictEqual((await call(submitApi, { ...auth, votes: [b, c, d, names[4]] })).statusCode, 400);
  assert.strictEqual((await call(submitApi, { ...auth, votes: [b, c] })).statusCode, 200);
});

test('능력: 역할 불일치 403, 1회 제한 409, 마피아는 동료 지목 불가', async () => {
  const mafia = names.filter((n) => roles[n] === '마피아');
  const citizen = names.find((n) => roles[n] === '시민');
  const police = names.find((n) => roles[n] === '경찰');
  const doctor = names.find((n) => roles[n] === '의사');

  assert.strictEqual((await call(abilityApi, { name: citizen, token: tokens[citizen], type: 'mafia', target: police })).statusCode, 403);
  assert.strictEqual((await call(abilityApi, { name: mafia[0], token: tokens[mafia[0]], type: 'mafia', target: mafia[1] })).statusCode, 400);

  const k = await call(abilityApi, { name: mafia[0], token: tokens[mafia[0]], type: 'mafia', target: citizen });
  assert.strictEqual(k.statusCode, 200);
  assert.strictEqual(k.body.mafiaKill, citizen);
  assert.strictEqual((await call(abilityApi, { name: mafia[0], token: tokens[mafia[0]], type: 'mafia', target: police })).statusCode, 409);

  const pc = await call(abilityApi, { name: police, token: tokens[police], type: 'police', target: mafia[1] });
  assert.strictEqual(pc.body.police.isMafiaResult, true);
  assert.strictEqual((await call(abilityApi, { name: doctor, token: tokens[doctor], type: 'doctor', target: doctor })).statusCode, 400);
  // 의사가 시민을 보호 → 마피아 살해 무효가 될 예정
  assert.strictEqual((await call(abilityApi, { name: doctor, token: tokens[doctor], type: 'doctor', target: citizen })).statusCode, 200);
});

test('재판: 투표는 학생당 1회, closeCourt가 의사 보호/처형을 반영', async () => {
  const st = await T('startCourt');
  assert.strictEqual(st.statusCode, 200);
  const suspect = st.body.suspects[0];

  const voter = names.find((n) => n !== suspect);
  const ok = await call(courtVoteApi, { name: voter, token: tokens[voter], suspect, choice: 'execute' });
  assert.strictEqual(ok.statusCode, 200);
  assert.strictEqual((await call(courtVoteApi, { name: voter, token: tokens[voter], suspect, choice: 'execute' })).statusCode, 409);
  assert.strictEqual((await call(courtVoteApi, { name: voter, token: tokens[voter], suspect: '없음', choice: 'save' })).statusCode, 400);

  const res = await T('closeCourt');
  assert.strictEqual(res.statusCode, 200);
  assert.deepStrictEqual(res.body.killed.map((k) => k.name), [suspect]);
  assert.strictEqual(fake._root().publicStudents[suspect].isAlive, false);
  // 의사가 보호한 시민은 마피아 살해에서 살아남는다 (단, 용의자로 처형된 경우는 제외)
  const citizen = names.find((n) => roles[n] === '시민');
  if (citizen !== suspect) {
    assert.ok(res.body.doctorSaved.includes(citizen));
    assert.strictEqual(fake._root().publicStudents[citizen].isAlive, true);
  }
  assert.strictEqual((await T('closeCourt')).statusCode, 400); // 중복 집행 방지
});

test('라운드 진행과 결과 발표', async () => {
  assert.strictEqual((await T('nextRound')).statusCode, 200);
  assert.strictEqual(fake._root().round, 2);
  assert.strictEqual((await T('nextRound')).statusCode, 400);
  const end = await T('endGame');
  assert.strictEqual(end.statusCode, 200);
  assert.strictEqual(typeof end.body.mafiaWon, 'boolean');
});
