'use strict';
// 게임 규칙(순수 함수) - DB/네트워크와 무관하게 테스트할 수 있도록 분리

const CLUES = {
  hobby: ['요리', '노래', '영상촬영', '영화감상'],
  skill: ['축구', '탁구', '농구', '태극권'],
  job: ['운동선수', '의사', '인플루언서', '작가'],
};
const CATEGORIES = ['hobby', 'skill', 'job'];
const ROLE = { MAFIA: '마피아', POLICE: '경찰', DOCTOR: '의사', CITIZEN: '시민' };
const CATEGORY_LABEL = { hobby: '취미', skill: '능력', job: '장래희망' };
// Firebase 키/HTML 속성에서 문제가 되는 문자를 이름에 쓰지 못하게 막는다
const NAME_RE = /^[^\s.#$\[\]\/'"<>&\\,]+$/;

function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function parseNames(raw) {
  const seen = new Set();
  return String(raw || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((n) => !seen.has(n) && seen.add(n));
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

// 입력 검증: 오류 메시지 배열을 반환 (빈 배열이면 통과)
function validateSetup({ names, mafia, police, doctor, counts }) {
  const errors = [];
  if (!Array.isArray(names) || names.length < 3) errors.push('최소 3명 이상의 학생을 입력하세요.');
  const badNames = (names || []).filter((n) => !NAME_RE.test(n));
  if (badNames.length) errors.push(`이름에 쓸 수 없는 문자가 있습니다: ${badNames.join(', ')}`);
  if (!(mafia >= 1)) errors.push('마피아는 1명 이상이어야 합니다.');
  if (police < 0 || doctor < 0) errors.push('경찰/의사 인원은 0 이상이어야 합니다.');
  if (names && names.length < mafia + police + doctor) {
    errors.push('학생 수가 마피아+경찰+의사 수보다 적습니다.');
  }
  CATEGORIES.forEach((cat) => {
    const arr = counts && counts[cat];
    if (!Array.isArray(arr) || arr.length !== CLUES[cat].length || arr.some((n) => !Number.isInteger(n) || n < 0)) {
      errors.push(`${CATEGORY_LABEL[cat]} 인원수 형식이 올바르지 않습니다.`);
      return;
    }
    const sum = arr.reduce((a, b) => a + b, 0);
    if (names && sum !== names.length) {
      errors.push(`${CATEGORY_LABEL[cat]}별 합계 ${sum}명이 학생 수 ${names.length}명과 다릅니다.`);
    }
  });
  return errors;
}

// 역할과 단서(취미/능력/장래희망)를 무작위로 배정
function assignRoles({ names, mafia, police, doctor, counts }, rnd = Math.random) {
  const pools = {};
  CATEGORIES.forEach((cat) => {
    const pool = [];
    CLUES[cat].forEach((value, i) => {
      for (let k = 0; k < counts[cat][i]; k++) pool.push(value);
    });
    pools[cat] = shuffle(pool, rnd);
  });
  const order = shuffle(names, rnd);
  const students = {};
  order.forEach((name, idx) => {
    let role = ROLE.CITIZEN;
    if (idx < mafia) role = ROLE.MAFIA;
    else if (idx < mafia + police) role = ROLE.POLICE;
    else if (idx < mafia + police + doctor) role = ROLE.DOCTOR;
    students[name] = {
      name,
      role,
      isAlive: true,
      profile: { hobby: pools.hobby[idx], skill: pools.skill[idx], job: pools.job[idx] },
    };
  });
  return students;
}

// 한글 받침 유무에 따른 조사 선택
function koreanParticle(word, withBatchim, withoutBatchim) {
  if (!word) return withoutBatchim;
  const code = word[word.length - 1].codePointAt(0) - 0xac00;
  if (code < 0 || code > 11171) return withoutBatchim;
  return code % 28 !== 0 ? withBatchim : withoutBatchim;
}

// 마피아 1명의 단서 3개 중 무작위 2개를 섞어 한 문장의 힌트를 만든다
function buildMixedHint(profile, rnd = Math.random) {
  const first = (cat, v) => {
    if (cat === 'job') return `마피아 중 한 명의 장래희망은 ${v}이며`;
    if (cat === 'hobby') return `마피아 중 한 명은 ${v}${koreanParticle(v, '을', '를')} 좋아하며`;
    return `마피아 중 한 명은 ${v}${koreanParticle(v, '을', '를')} 할 수 있으며`;
  };
  const second = (cat, v) => {
    if (cat === 'job') return `장래희망은 ${v}이다`;
    if (cat === 'hobby') return `${v}${koreanParticle(v, '을', '를')} 좋아한다`;
    return `${v}${koreanParticle(v, '을', '를')} 할 수 있다`;
  };
  const [a, b] = shuffle(CATEGORIES, rnd).slice(0, 2);
  return `${first(a, profile[a])}, ${second(b, profile[b])}.`;
}

function generateHints(students, rnd = Math.random) {
  const mafias = Object.values(students).filter((s) => s.role === ROLE.MAFIA);
  if (mafias.length === 0) return { r1: '마피아가 없습니다.', r2: '마피아가 없습니다.' };
  return {
    r1: buildMixedHint(mafias[0].profile, rnd),
    r2: buildMixedHint(mafias[mafias.length > 1 ? 1 : 0].profile, rnd),
  };
}

// 득표 집계: { 이름: 표수 }
function countVotes(rawVotes) {
  const counts = {};
  Object.values(rawVotes || {}).forEach((votes) => {
    (Array.isArray(votes) ? votes : Object.values(votes || {})).forEach((n) => {
      counts[n] = (counts[n] || 0) + 1;
    });
  });
  return counts;
}

// 생존자 중 득표 상위 N명
function topSuspects(students, rawVotes, limit = 3) {
  const counts = countVotes(rawVotes);
  return Object.values(students)
    .filter((s) => s.isAlive !== false && counts[s.name] > 0)
    .sort((a, b) => counts[b.name] - counts[a.name])
    .slice(0, limit)
    .map((s) => s.name);
}

// 재판 결과 처리. 동점이면 처형, 한 표도 없으면 면죄.
// 마피아 살해 지목은 의사가 보호한 대상이면 무효. (법정 처형은 의사가 막을 수 없음)
function resolveCourt({ suspects, courtVotes, students, mafiaKills, doctorSaves }) {
  const next = JSON.parse(JSON.stringify(students));
  const killed = [];
  const saved = [];
  const mafiaKilled = [];
  const doctorSaved = [];

  suspects.forEach((name) => {
    const v = (courtVotes && courtVotes[name]) || {};
    const execute = v.execute || 0;
    const save = v.save || 0;
    if (next[name] && execute > 0 && execute >= save) {
      next[name].isAlive = false;
      killed.push(name);
    } else {
      saved.push(name);
    }
  });

  const protectedSet = new Set(Object.values(doctorSaves || {}));
  [...new Set(Object.values(mafiaKills || {}))].forEach((name) => {
    if (!next[name] || next[name].isAlive === false) return;
    if (protectedSet.has(name)) {
      doctorSaved.push(name);
      return;
    }
    next[name].isAlive = false;
    mafiaKilled.push(name);
  });

  return { students: next, killed, saved, mafiaKilled, doctorSaved };
}

// 마피아가 1명이라도 살아 있으면 마피아 승리
function checkWinner(students) {
  const mafiaList = Object.values(students).filter((s) => s.role === ROLE.MAFIA);
  const alive = mafiaList.filter((s) => s.isAlive !== false);
  return {
    mafiaWon: alive.length > 0,
    mafiaList: mafiaList.map((m) => ({ name: m.name, alive: m.isAlive !== false })),
  };
}

module.exports = {
  CLUES, CATEGORIES, ROLE, NAME_RE,
  shuffle, parseNames, toInt, validateSetup, assignRoles,
  koreanParticle, buildMixedHint, generateHints,
  countVotes, topSuspects, resolveCourt, checkWinner,
};
