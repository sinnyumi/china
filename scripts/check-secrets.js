#!/usr/bin/env node
'use strict';
// 저장소에 비밀키가 들어갔는지 검사한다. (Claude Code 훅 / 푸시 전 수동 실행)
// 문제를 발견하면 종료 코드 2로 끝나며, 메시지는 stderr로 출력된다.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.vercel']);
const PATTERNS = [
  [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, 'PRIVATE KEY 블록'],
  [/"private_key"\s*:\s*"-----BEGIN/, '서비스 계정 JSON(private_key)'],
  [/AIza[0-9A-Za-z_\-]{35}/, 'Google API 키 형태'],
  [/^\s*TEACHER_PASSWORD=(?!change-me)\S+/m, 'TEACHER_PASSWORD 실제 값'],
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const problems = [];
for (const file of walk(ROOT)) {
  const rel = path.relative(ROOT, file);
  if (rel === path.join('scripts', 'check-secrets.js')) continue;
  if (/^\.env($|\.)/.test(path.basename(file)) && path.basename(file) !== '.env.example') {
    problems.push(`${rel}: .env 계열 파일이 저장소 폴더에 있습니다 (.gitignore 확인)`);
    continue;
  }
  if (!/\.(js|json|html|md|txt|env|example)$/.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const [re, label] of PATTERNS) {
    if (re.test(text)) problems.push(`${rel}: ${label} 발견`);
  }
}

if (problems.length) {
  console.error('🚨 비밀키 노출 의심:\n- ' + problems.join('\n- '));
  process.exit(2);
}
console.log('✅ 비밀키 노출 없음');
