'use strict';
const test = require('node:test');
const assert = require('node:assert');
const g = require('../lib/game');

const names = ['가','나','다','라','마','바','사','아','자','차','카','타'];
const base = {
  names, mafia: 3, police: 2, doctor: 1,
  counts: { hobby: [3, 3, 3, 3], skill: [3, 3, 3, 3], job: [3, 3, 3, 3] },
};

test('parseNames: 공백/쉼표 분리, 중복 제거', () => {
  assert.deepStrictEqual(g.parseNames('가, 나  다,가'), ['가', '나', '다']);
});

test('validateSetup: 정상 입력은 오류 없음', () => {
  assert.deepStrictEqual(g.validateSetup(base), []);
});

test('validateSetup: 단서 합계가 학생 수와 다르면 오류', () => {
  const bad = { ...base, counts: { ...base.counts, hobby: [4, 4, 4, 4] } };
  const errs = g.validateSetup(bad);
  assert.ok(errs.some((e) => e.includes('취미')));
});

test('validateSetup: 위험한 이름 문자 차단', () => {
  const errs = g.validateSetup({ ...base, names: ["a'b", 'c', 'd'], counts: { hobby: [1, 1, 1, 0], skill: [1, 1, 1, 0], job: [1, 1, 1, 0] }, mafia: 1, police: 0, doctor: 0 });
  assert.ok(errs.some((e) => e.includes('쓸 수 없는')));
});

test('assignRoles: 역할 수와 단서 분포가 설정과 일치', () => {
  const s = g.assignRoles(base);
  const vals = Object.values(s);
  assert.strictEqual(vals.length, 12);
  assert.strictEqual(vals.filter((x) => x.role === '마피아').length, 3);
  assert.strictEqual(vals.filter((x) => x.role === '경찰').length, 2);
  assert.strictEqual(vals.filter((x) => x.role === '의사').length, 1);
  assert.strictEqual(vals.filter((x) => x.profile.hobby === '요리').length, 3);
  assert.strictEqual(vals.filter((x) => x.profile.job === '작가').length, 3);
});

test('koreanParticle: 받침에 따라 을/를', () => {
  assert.strictEqual(g.koreanParticle('농구', '을', '를'), '를');
  assert.strictEqual(g.koreanParticle('영화감상', '을', '를'), '을');
});

test('buildMixedHint: 마피아 단서 2개만 사용한 한 문장', () => {
  const hint = g.buildMixedHint({ hobby: '요리', skill: '농구', job: '작가' }, () => 0);
  assert.ok(hint.startsWith('마피아 중 한 명'));
  assert.ok(hint.endsWith('.'));
});

test('topSuspects: 득표순 상위 3명, 탈락자 제외', () => {
  const st = { a: { name: 'a', isAlive: true }, b: { name: 'b', isAlive: true }, c: { name: 'c', isAlive: false }, d: { name: 'd', isAlive: true }, e: { name: 'e', isAlive: true } };
  const votes = { x: ['a', 'b', 'c'], y: ['a', 'd'], z: ['a', 'b', 'e'] };
  assert.strictEqual(g.topSuspects(st, votes, 3)[0], 'a');
  assert.ok(!g.topSuspects(st, votes, 3).includes('c'));
});

function mk() {
  return {
    m: { name: 'm', role: '마피아', isAlive: true },
    c1: { name: 'c1', role: '시민', isAlive: true },
    c2: { name: 'c2', role: '시민', isAlive: true },
    d: { name: 'd', role: '의사', isAlive: true },
  };
}

test('resolveCourt: 과반 처형, 동점 처형, 무투표 면죄', () => {
  const r = g.resolveCourt({
    suspects: ['m', 'c1', 'c2'],
    courtVotes: { m: { execute: 3, save: 1 }, c1: { execute: 2, save: 2 }, c2: { execute: 0, save: 0 } },
    students: mk(), mafiaKills: {}, doctorSaves: {},
  });
  assert.deepStrictEqual(r.killed, ['m', 'c1']);
  assert.deepStrictEqual(r.saved, ['c2']);
});

test('resolveCourt: 의사가 보호하면 마피아 살해 무효, 아니면 사망', () => {
  const r = g.resolveCourt({
    suspects: [], courtVotes: {}, students: mk(),
    mafiaKills: { m: 'c1', m2: 'c2' }, doctorSaves: { d: 'c1' },
  });
  assert.deepStrictEqual(r.doctorSaved, ['c1']);
  assert.deepStrictEqual(r.mafiaKilled, ['c2']);
  assert.strictEqual(r.students.c1.isAlive, true);
  assert.strictEqual(r.students.c2.isAlive, false);
});

test('resolveCourt: 의사 보호는 법정 처형을 막지 못한다', () => {
  const r = g.resolveCourt({
    suspects: ['c1'], courtVotes: { c1: { execute: 2, save: 0 } },
    students: mk(), mafiaKills: {}, doctorSaves: { d: 'c1' },
  });
  assert.deepStrictEqual(r.killed, ['c1']);
});

test('checkWinner: 마피아 전원 탈락이면 시민 승리', () => {
  const st = mk();
  assert.strictEqual(g.checkWinner(st).mafiaWon, true);
  st.m.isAlive = false;
  assert.strictEqual(g.checkWinner(st).mafiaWon, false);
});
