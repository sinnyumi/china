---
name: deploy-check
description: 배포·제출 직전 점검 스킬. 테스트 실행, 비밀키 검사, Vercel 환경변수·Firebase 규칙 확인, 시크릿 창 동작 확인 체크리스트를 순서대로 수행한다. 사용자가 "배포 전 점검", "제출 전 확인", "deploy check"를 요청할 때 사용.
---

# 배포 전 점검 (deploy-check)

아래를 **순서대로** 실행하고, 각 단계의 결과를 ✅/❌로 요약해 보고한다. ❌가 있으면 원인과 수정 방법을 함께 제시한다.

## 1. 자동 점검
1. `npm test` 실행 → 모든 테스트 통과 확인
2. `npm run check` 실행 → "비밀키 노출 없음" 확인
3. `git status`로 `.env`, 서비스 계정 JSON이 추적되지 않는지 확인
4. `git log --oneline`으로 서로 다른 시점의 커밋/푸시가 3회 이상인지, 메시지가 "update"만 반복되지 않는지 확인

## 2. 설정 점검 (사용자에게 확인 요청)
- Vercel 환경변수 3개가 **Production**에 등록되어 있는가: `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_DATABASE_URL`, `TEACHER_PASSWORD`
- Firebase Realtime Database 규칙에 `database.rules.json` 내용이 게시되어 있는가
- `public/config.js`의 `firebaseDatabaseURL`이 실제 프로젝트 주소로 바뀌어 있는가

## 3. 시연 점검 (시크릿 창)
1. `/teacher` → 비밀번호 입력 → 학생 이름 입력 후 "사건 유포 및 역할 배분"
2. `/student` (다른 브라우저/시크릿 창) → 이름 입력 → 지문 스캔 → 역할 확인
3. 수사 시작 → 타이머 종료 후 제출 → 특별 재판 → 결과 선포 → 결과 발표
4. 브라우저 개발자 도구 Network/Console에서 다른 학생의 `role`이 보이지 않는지 확인

## 4. README 확인
- 주제, 실행 방법, 배포 URL, AI 활용 기록이 들어 있는지 확인
