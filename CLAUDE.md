# 칭찬 일기 (compliment-diary)

## 인수인계 (2026-11-30 기준)
- **한 줄 소개**: 매일 나에게 칭찬 세 가지를 남기고, 초대 코드로 만든 친구 그룹에서 서로의 기록을 보고 하트로 응원하는 모바일 웹 다이어리(PWA). React(Vite) 클라이언트 + Express 서버 + Turso(libSQL) DB, 손글씨 사진 OCR 은 Gemini.
- **현재 상태**: 배포되어 실제 친구 그룹이 사용 중. 배포 https://compliment-diary.onrender.com (Render 무료, 15분 무요청 시 잠들어 첫 접속 30~60초 지연), 사용법 페이지 https://compliment-diary.onrender.com/guide. 최신 커밋 `b78a1ef`(2026-08-20), `main` = `origin/main`(push 안 된 커밋 0). 태그 없음. 미커밋은 `.DS_Store`(무시해도 됨)뿐. 2026-08-20 이후 작업 기록 없음.
- **결과물**:
  - GitHub `153brad/compliment-diary`
  - `README.md`(기능·화면 개요), `ARCHITECTURE.md`(데이터 모델: persons/groups/memberships/entries/reactions), `DEPLOYMENT.md`(Render·Turso 배포 절차), `render.yaml`(Render Blueprint)
  - `client/`(React + Vite, `src/components/GuidePage.jsx` = `/guide`), `server/`(Express `index.js`, `db.js`), `manual.md` + `manual-images/`(사용 매뉴얼, 이미지는 `client/public/manual-images/` 에도 복사됨)
  - DB 백업: 형제 폴더 `../compliment-diary-backups/turso-dump-20260819-201217.sql`
- **최근 한 일**:
  - 2026-07-29~30: 첫 프로토타입, Render 배포, PWA, 계정 복구 코드, 개인 정체성과 그룹 멤버십 분리, 항목별 수정·삭제
  - 2026-08-03: 피드 시간을 한국 시간(KST)으로, 피드에서 지난 날 보기, Render 의 오전/오후 표기 영어 문제 수정
  - 2026-08-19: 보관함에서 지난 달 넘겨보기, 스트릭 대신 누적 기록 일수, PWA 자동 업데이트. 그룹 “w” 의 중복 계정(기록 0일인 personId 10) 1개를 사용자 승인 후 삭제 — 삭제 전 전체 DB 덤프 백업(위 파일, `.dump` 가 빠뜨린 groups 테이블을 보충하고 복원 가능함을 확인)
  - 2026-08-19~20: Playwright 스크린샷으로 사용 매뉴얼(`manual.md`) 작성, 앱 안 `/guide` 페이지로 넣고 배포 확인
- **2026-12-30 검수·수정 (커밋·배포 전, 작업 폴더에만 있음)**: 전체 검수 뒤 "먼저 할 것" 묶음을 고침. DB 스키마·데이터 변경 없음.
  - 본인 확인: 모든 요청에 `X-Device-Key` 헤더. 지금은 1단계(맞지 않아도 처리하고 로그 `[auth] would refuse`만 남김, 복구 코드 조회만 즉시 거절). 배포 뒤 Render 로그에서 이 줄이 안 나오면 Render 환경변수 `REQUIRE_DEVICE_KEY=1`을 넣어 2단계(거절)로.
  - 저장: 바뀐 칸만 보내고 `base`(불러온 시각)로 충돌을 감지(409). 쓰기 화면은 오늘 기록을 불러오기 전까지 잠김. 날짜가 넘어가면 다시 불러옴.
  - 그 밖에: 서버 오류 처리, 글자 수 제한(새 글만), 사진 인식 횟수 제한, 친구 현황 "오늘"을 한국 시간으로, 초대 코드 소문자 허용, 아무 일도 안 하던 "저녁마다 알림받기" 스위치 제거, `cors` 제거, `npm audit fix`.
  - 확인한 것: `npm test --prefix server` 14개 통과(임시 로컬 DB), `npm run build --prefix client` 통과. 로컬 화면(localhost:5173, 로컬 DB)에서 눌러 본 것: 쓰기 화면 불러오기·저장, 한 칸만 고쳐 저장(바뀐 칸만 전송), 다른 기기에서 바뀐 뒤 저장(안내 뒤 쓴 글 유지), 보관함 지난 날 추가·수정, 프로필(알림 스위치 없음), 복구 코드(열쇠 없으면 401/403), 초대 코드 소문자→대문자. **안 본 것: 사진 인식, 그룹·피드·현황 화면, 날짜 넘어감, 느린 연결에서의 잠금 안내, 실제 휴대폰, 운영.**
  - 남은 것: 화면 확인 → 운영 DB 새 백업 → 커밋·푸시(=배포) → 로그 확인 후 2단계 켜기. Node 버전 고정은 운영에서 쓰는 버전을 몰라 하지 않음. `manual-images/08-profile.png`에는 없앤 알림 스위치가 아직 보임.
- **남은 할 일**: 위 2026-12-30 항목의 "남은 것" 참고.
  - [ ] (추정) 새 요청이 오면 그때 진행. 사용자는 매번 “기존 칭찬 일기 기록은 절대 삭제·유실되면 안 된다, 작업 전 스키마·데이터부터 확인”을 요구했다 — DB 를 건드리는 작업 전에는 반드시 덤프 백업부터
  - [ ] (추정) README 의 “스트릭” 설명은 2026-08-19 에 “누적 기록 일수”로 바뀐 동작과 다를 수 있으니 문서 갱신 검토
- **실행·배포 방법**:
  ```bash
  cd compliment-diary
  git pull
  npm install            # 루트(concurrently)
  npm run install:all    # client/server 의존성 (node_modules 는 새로 설치)
  cp server/.env.example server/.env   # 또는 기존 server/.env 를 옮겨 옴
  npm run dev            # client http://localhost:5173 + server 5175
  ```
  - Turso 변수를 비우면 로컬 `server/data/app.db`(SQLite, gitignore)를 쓴다 — 로컬 개발 데이터는 운영 DB 와 별개.
  - 배포: `main` 에 push 하면 Render 가 자동 재빌드·재배포. 배포 확인 시 단순 HTTP 200 은 옛 빌드의 SPA 폴백일 수 있으니 실제 바뀐 내용(content-type 등)으로 확인할 것.
  - 운영 DB 직접 조회: `turso db shell compliment-diary "SELECT ..."`(Turso CLI 로그인 필요). 삭제 순서는 reactions → entries → memberships → groups → persons.
- **주의사항**:
  - 필요한 계정: GitHub(153brad), Render, Turso(DB 이름 `compliment-diary`), Google AI Studio(Gemini)
  - 환경변수 이름(값은 기록 금지): `GEMINI_API_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, (선택) `PORT`/`SERVER_PORT`. 운영 값은 Render 대시보드에 있다.
  - **`server/.env` 는 git 에 없다(로컬엔 `GEMINI_API_KEY`, `SERVER_PORT` 만 있음) → OCR 을 로컬에서 쓰려면 새 Mac 으로 따로 옮기거나 새로 발급.** Turso 값은 로컬 파일에 없고 Render/Turso CLI 에서 얻는다.
  - `../compliment-diary-backups/` 의 덤프에는 실제 사용자 이름·일기 내용이 들어 있다 — git 에 올리지 말고 새 Mac 에 옮길 때 따로 챙길 것.
  - 로그인이 없고 브라우저에 저장된 deviceKey 로 사람을 구분한다. 기기를 바꾸면 프로필의 “계정 복구 코드”로 이어 써야 하며, 그렇지 않으면 중복 계정이 생긴다(08-19 사례).
  - 상위 폴더 `~/Desktop/claude` 의 git(shared-notes)과는 별개의 저장소다.
- **참고**: 다른 계정·다른 Mac에서 이어서 작업하는 Claude는 이 섹션부터 읽을 것.
