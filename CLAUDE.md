# CLAUDE.md — 명탐정 코난 클래스 마피아

수업용 실시간 추리 게임. 교사가 역할을 배분하고, 학생은 폰으로 단서를 수집·투표한다.
**목표: 학생이 개발자 도구를 열어도 다른 사람의 역할을 알 수 없는 구조를 유지한다.**

## 기술 스택
- 프런트엔드: 순수 HTML/JS + Tailwind(CDN) — `public/student.html`, `public/teacher.html`
- 백엔드: Vercel Serverless Functions(Node 18+) — `api/*.js`, 공용 코드는 `lib/`
- DB: Firebase Realtime Database (서버는 firebase-admin, 브라우저는 "공개 노드 읽기"만)
- 배포: Vercel / 저장소: GitHub

## 폴더 규칙
- `lib/game.js` : 게임 규칙(순수 함수). DB·네트워크 코드를 넣지 않는다. 규칙을 바꾸면 `test/game.test.js`도 고친다.
- `lib/*.js` 나머지 : 인증·DB·공통 응답 처리.
- `api/*.js` : 요청 하나당 파일 하나. 로직은 얇게, 검증은 서버에서.
- `public/` : 정적 화면. 비밀 정보는 절대 여기서 계산하지 않는다.

## 데이터 구조(절대 지킬 것)
- **공개(클라이언트 읽기 가능)**: `round, timer, signal, courtStatus, courtVotes, cluesPool, publicStudents, gameResult`
- **비공개(서버 전용, `private/` 아래)**: `students(역할 포함), tokens, rawVotes, mafiaKills, doctorSaves, policeChecks, courtVoters, hints`
- `database.rules.json`: 기본 read/write 모두 false. 공개 노드만 read true. **write는 어디에도 열지 않는다.**
- 새 데이터를 추가할 때 "학생에게 보여도 되는가?"를 먼저 판단해 공개/비공개를 정한다.

## 보안 규칙
- API 키·서비스 계정·교사 비밀번호는 환경변수로만 사용 (`FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_DATABASE_URL`, `TEACHER_PASSWORD`). 코드·README에 실제 값을 쓰지 않는다.
- 학생 API는 `name + token` 검증 필수. 교사 API는 `TEACHER_PASSWORD` 검증 필수.
- 모든 입력(이름, 선택 대상, 투표 값)은 서버에서 다시 검증한다. 화면 검증만 믿지 않는다.
- 학생에게 내려가는 응답에 다른 학생의 `role`을 넣지 않는다. (`lib/student.js buildMe` 확인)
- HTML에 이름을 넣을 때 `innerHTML` 사용 시 이스케이프하거나, 이름 허용 문자를 `NAME_RE`로 제한한다.

## 작업 방식
1. 코드를 바꾸기 전에 관련 파일을 읽고, 바꾼 뒤 `npm test`를 실행한다.
2. 커밋 전 `npm run check`로 비밀키 노출을 검사한다. (훅이 자동 실행하지만 직접도 확인)
3. 커밋 메시지는 "무엇을 왜" 한 줄로 쓴다. (예: `feat: 의사 능력 라운드당 1회 제한을 서버에서 검증`)
4. AI가 만든 코드는 사람이 읽고 이해한 뒤 반영한다. 이해되지 않으면 설명을 요청한다.

## 게임 규칙 요약
- 역할: 마피아 / 경찰 / 의사 / 시민. 마피아 1명이라도 최종 생존 시 마피아 승리.
- 재판: 득표 상위 3명을 기소 → 학생 투표. 처형 ≥ 면죄 이면 처형(동점은 처형), 한 표도 없으면 면죄.
- 마피아 살해 지목은 재판 결과와 함께 처리. 의사가 보호한 대상은 살해만 막아주고 재판 처형은 못 막는다.
- 경찰·마피아·의사 능력은 라운드당 1회 (서버에서 트랜잭션으로 강제).
