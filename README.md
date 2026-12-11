# 🕵️‍♂️ 명탐정 코난: 클래스 마피아

수업 시간에 교사와 학생이 함께 하는 **실시간 추리(마피아) 게임 웹앱**입니다.
교사가 역할과 단서를 배분하면, 학생은 폰으로 자기 정체를 확인하고 친구들과 질문·대답(알리바이 추리)을 하며 마피아를 찾아 투표합니다.

- **배포 URL**: https://(여기에 Vercel 주소를 적으세요).vercel.app
  - 학생: `/student` · 교사: `/teacher`
- **GitHub**: https://github.com/sinnyumi/china

## 해결하려는 문제
수업에서 마피아 게임을 하면 종이 역할카드를 나눠야 하고, 능력(경찰·의사·마피아)과 투표 집계를 교사가 일일이 손으로 처리해야 합니다.
이 앱은 역할 배분·능력 사용·투표 집계·승패 판정을 자동화하고, **학생 폰에서 다른 사람의 역할을 볼 수 없게** 서버가 비밀 정보를 보호합니다.

## 핵심 기능
1. **역할/단서 자동 배분**: 마피아·경찰·의사·시민과 취미·능력·장래희망 단서를 무작위 배정하고, 마피아 단서를 섞은 힌트 문장을 자동 생성
2. **학생 수사 수첩**: 지문 스캔 로그인 → 역할 확인 → 추리 메모 → 마피아 지목 제출, 역할별 능력(경찰 조사/마피아 지목/의사 보호, 라운드당 1회)
3. **교사 통제 센터**: 실시간 득표 TOP3, 재판 투표 집계, 결과 처리(처형·살해·의사 보호), 승패 발표

## 구조
```
브라우저(학생/교사)  ──fetch──▶  Vercel API(api/*.js)  ──firebase-admin──▶  Firebase Realtime DB
        ▲                                                                       │
        └──────── 공개 노드(round, timer, publicStudents ...)만 읽기 ◀────────┘
```
| 구분 | 기술 |
|---|---|
| 프런트엔드 | HTML/JS, Tailwind CSS(CDN), Firebase JS SDK(공개 데이터 읽기 전용) |
| 백엔드 | Vercel Serverless Functions (Node.js) — `api/` , `lib/` |
| 데이터베이스 | Firebase Realtime Database (`database.rules.json`으로 접근 제한) |
| 배포 | Vercel |

### 주요 API
| 경로 | 하는 일 |
|---|---|
| `POST /api/login` | 학생 이름 확인, 기기 토큰 발급(한 이름은 한 기기만), 내 역할 반환 |
| `POST /api/submit` | 수사 기록(마피아 지목) 제출 — 타이머 종료·자기 지목·탈락자 지목 검증 |
| `POST /api/ability` | 경찰/마피아/의사 능력 사용 — 역할·생존·1회 제한을 서버에서 검증 |
| `POST /api/court-vote` | 재판 투표 — 용의자당 학생 1표 |
| `POST /api/teacher` | 교사 전용(비밀번호): 배분, 타이머, 재판, 라운드, 결과, 초기화 |

### 데이터베이스
- **공개 노드**(학생도 읽기 가능): `round`, `timer`, `signal`, `courtStatus`, `courtVotes`, `cluesPool`, `publicStudents`(이름·생존 여부만), `gameResult`
- **비공개 노드**(서버 전용, `private/`): `students`(역할·단서), `tokens`, `rawVotes`, `mafiaKills`, `doctorSaves`, `policeChecks`, `courtVoters`, `hints`
- 규칙: 모든 `.write`는 `false`(서버의 firebase-admin만 쓰기 가능), 공개 노드만 `.read: true`

## 실행 / 배포 방법
### 1) Firebase 준비
1. [Firebase 콘솔](https://console.firebase.google.com)에서 **새 프로젝트** 생성 → Realtime Database 만들기
2. Realtime Database > **규칙** 탭에 `database.rules.json` 내용을 붙여넣고 게시
3. 프로젝트 설정 > 서비스 계정 > **새 비공개 키 생성** (JSON 다운로드, 저장소에 넣지 마세요)
4. `public/config.js`의 `firebaseDatabaseURL`을 내 Realtime Database 주소로 수정

### 2) 로컬 실행 (선택)
```bash
npm install
cp .env.example .env     # 값 채우기
npx vercel dev           # http://localhost:3000
npm test                 # 단위/통합 테스트
```

### 3) Vercel 배포
1. GitHub에 push → Vercel에서 저장소 Import (Framework: Other)
2. Settings > Environment Variables 에 3개 등록 (Production)
   - `FIREBASE_SERVICE_ACCOUNT` : 서비스 계정 JSON 전체(한 줄)
   - `FIREBASE_DATABASE_URL` : `https://...firebaseio.com`
   - `TEACHER_PASSWORD` : 교사 로그인 비밀번호
3. Deploy → `/teacher`에서 비밀번호 입력 후 사용

## 테스트
`npm test` — 게임 규칙(역할 배정, 힌트, 재판·의사·승패)과, 메모리 DB로 API 전체 흐름(로그인 토큰, 능력 1회 제한, 재판 1인 1표, 권한 검증)을 검증합니다. (21개)

---

# 🤖 AI 활용 기록

사용 도구: Claude(웹 채팅 / Claude Code). 선택한 기능: **CLAUDE.md, 서브에이전트, 스킬, 훅** (4가지)

## 선택한 기능과 이유
| 기능 | 파일 | 왜 골랐나 / 어떤 도움이 됐나 |
|---|---|---|
| CLAUDE.md | `CLAUDE.md` | 이 프로젝트의 핵심은 "학생에게 역할이 새지 않게 하는 것"이다. 공개/비공개 데이터 구분, 키 관리, 폴더 규칙을 적어 두면 AI가 코드를 추가할 때도 같은 원칙을 따른다. |
| 서브에이전트 | `.claude/agents/security-reviewer.md` | 코드를 쓰는 AI와 점검하는 AI를 분리하고, 도구를 Read/Grep/Glob(읽기 전용)으로 제한해 "고치지 않고 지적만" 하게 했다. 정보 노출·인증 누락을 놓치지 않기 위해 필요했다. |
| 스킬 | `.claude/skills/deploy-check/SKILL.md` | 배포·제출 전 점검(테스트, 비밀키, 환경변수, 시크릿 창 시연)을 매번 같은 순서로 하기 위해 만들었다. 기한 직전에 빠뜨리는 항목을 줄인다. |
| 훅 | `.claude/settings.json`, `scripts/check-secrets.js` | 파일을 수정/저장할 때마다 비밀키 노출을 자동 검사한다. 키가 한 번이라도 커밋되면 -5점이고 재발급까지 해야 하므로 자동화가 가치 있다. |

**선택하지 않은 기능**
- 플러그인: 기능이 하나의 작은 앱이라 묶어서 배포할 대상이 없음
- 멀티에이전트: 두 번째 에이전트(리뷰어)만으로 충분했고, 역할 분담 흐름을 만들 만큼 큰 작업이 아님

## 효과가 있었던 사례
- **무엇을 시켰나**: "기존 교사/학생 HTML을 제출 기준(백엔드·DB 접근 제한)에 맞게 점검해 줘."
- **결과**: 두 파일이 브라우저에서 DB를 직접 읽고 써서 백엔드가 없고, 모든 학생이 개발자 도구로 `role`을 볼 수 있다는 구조적 문제를 찾아냈다. 이를 서버 API + 공개/비공개 DB 구조로 바꾸는 계획을 세웠고, 역할 정보를 서버에만 두는 형태로 재작성했다.
- **효과**: 보안 문제 해결과 동시에 "백엔드 분리, 입력 검증, 접근 제한" 평가 항목을 충족했다.

## 기대와 달랐던 사례
- **프롬프트/결과**: 처음 작성된 테스트 실행 스크립트(`node --test test/`)가 Node 22에서 `MODULE_NOT_FOUND`로 실패했다.
- **수정 과정**: 오류 메시지를 읽고 `node --test test/*.test.js` 형태로 직접 바꿔 21개 테스트가 모두 통과하도록 고쳤다. AI가 만든 명령도 실행해 보기 전에는 믿으면 안 된다는 점을 배웠다.

## 사람이 직접 검토하고 고친 사례
- (직접 적으세요) 예: 재판에서 한 표도 없을 때 원래 코드는 `0 >= 0`으로 처형되던 것을 "무투표는 면죄"로 바꾸기로 판단하고 테스트로 고정했다.
- (직접 적으세요) 예: 의사 보호가 법정 처형까지 막는지 규칙을 확인하고, "살해만 막는다"로 테스트에 명시했다.

## 느낀 점 / 다음에 달리 할 점
- (직접 적으세요, 5줄 내외) 예: AI에게 "고쳐 줘"보다 "제출 기준에 맞는지 점검해 줘"를 먼저 시키니 구조적 문제를 빨리 찾았다. 다음에는 첫날부터 CLAUDE.md와 테스트를 만들어 두고, 작은 단위로 자주 커밋/푸시하겠다.
