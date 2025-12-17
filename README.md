# home-todo-memo

내부망에서 돌리는 간단한 `todo-list + memo` 서비스입니다.

- API: FastAPI (자동 OpenAPI 제공)
- DB: SQLite (`./data/app.db` 볼륨)
- 삭제: 휴지통 기본 + 영구삭제만 2-step 확인(LLM 자동 영구삭제 방지)
- Todo/메모: 고정/보관함(Archive) 지원
- 파일 업로드: `/data/uploads`에 저장 후 `/uploads/...`로 제공
- TickTick: 동기화 워커 스캐폴드(설정 없으면 비활성)

## 실행

```bash
cd home-todo-memo
cp .env.example .env
# 프로덕션(셀프호스팅)
docker compose up -d --build
```

- UI: `http://<server-ip>:${APP_PORT:-8088}/`
- API docs(Swagger): `http://<server-ip>:${APP_PORT:-8088}/docs`
- OpenAPI JSON: `http://<server-ip>:${APP_PORT:-8088}/openapi.json`

## 개발 실행 (Vite + Hot Reload)

```bash
docker compose -f docker-compose.dev.yml up -d --build
```

- UI(dev): `http://<server-ip>:3000/`
- API docs(Swagger): `http://<server-ip>:${APP_PORT:-8088}/docs`

## TickTick 워커(선택)

기본은 비활성(프로파일)입니다.

```bash
docker compose --profile worker up -d --build
```

개발 compose를 쓴다면:

```bash
docker compose -f docker-compose.dev.yml --profile worker up -d --build
```

## WSL 2 (Docker Desktop) 참고

WSL에서 `docker-compose`가 없다는 메시지가 뜨면, 보통 Docker Desktop의 WSL 통합이 꺼져있는 상태입니다.

1) Windows의 Docker Desktop → Settings → Resources → WSL Integration  
2) 사용 중인 distro(예: Ubuntu) 활성화 → Apply/Restart  
3) WSL에서 `docker version`으로 연결 확인 후 `docker compose ...` 사용

`docker compose up -d`에서 `unknown shorthand flag: 'd' in -d` 또는 `docker: unknown command: docker compose`가 뜨면
WSL 쪽 Docker CLI에 compose 플러그인이 없는 상태입니다. 아래 둘 중 하나로 해결합니다.

- Docker Desktop 경유: Docker Desktop 재시작 + `wsl --shutdown` 후 다시 시도
- WSL에 직접 설치(Ubuntu apt): `sudo apt update && sudo apt install docker-compose-v2 docker-buildx`

`docker compose up --build`에서 `fork/exec ... docker-buildx: no such file or directory`가 뜨면 Buildx 플러그인이 없는 상태라서,
위처럼 `docker-buildx`까지 함께 설치해야 합니다.

추가로 `docker-credential-desktop.exe: exec format error`가 뜨면(WSL/리눅스에서 Windows credsStore가 잡힌 상태),
`~/.docker/config.json`에서 `"credsStore": "desktop.exe"`를 제거(또는 Linux용 credsStore로 변경) 후 다시 시도합니다.

## API Key(선택)

내부망이라도 LLM/자동화 연동 시 실수 방지를 위해 `APP_API_KEY` 설정을 권장합니다.

- 요청 헤더: `X-API-Key: <APP_API_KEY>`

## 휴지통 자동 삭제(선택)

휴지통으로 이동한 항목은 기본 `15일` 뒤 자동으로 영구 삭제됩니다.

- 설정: `.env`의 `TRASH_RETENTION_DAYS` (기본 `15`)

## 타임존(선택)

오늘/일주일/지난 할 일 카운트(`/api/stats`)는 서버 타임존 기준입니다.

- 설정: `.env`의 `APP_TIMEZONE` 또는 `TZ` (기본 `Asia/Seoul`)

## TickTick 동기화(스캐폴드)

현재 워커는 `TICKTICK_ENABLED=true` + CalDAV 설정이 있어야 동작하도록 되어 있고,
구체적인 CalDAV/VTODO 매핑은 환경에 맞춰 추가 구현이 필요합니다.

## LLM 연결(요약)

- GPT: `/openapi.json`을 기반으로 Actions/커넥터(OpenAPI) 구성
- Claude: 이 API를 호출하는 MCP 서버로 툴 제공(영구삭제만 2-step)

### MCP 서버(Claude 등) 예시

이 repo에 `home-todo-memo/mcp_server.py`를 포함했습니다.

```bash
export HOME_TODO_MEMO_BASE_URL="http://<server-ip>:${APP_PORT:-8088}"
export HOME_TODO_MEMO_API_KEY="<APP_API_KEY>" # 설정했다면
python3 mcp_server.py --transport stdio
```

삭제는 휴지통(복구 가능)과 영구삭제(2-step)로 나뉩니다.

- 휴지통 이동: `trash_todo(todo_id)` / `trash_memo(memo_id)`
- 복구: `restore_todo(todo_id)` / `restore_memo(memo_id)`
- 영구삭제(2-step, 휴지통에 있는 항목만 가능):
  1) `request_delete_todo` → `confirm_token` 발급  
  2) `confirm_delete_todo(todo_id, confirm_token)` 실행

### 주의(내부망 전용)

ChatGPT/Claude “클라우드”에서 바로 호출하는 커넥터(Actions)는 내부망 주소에 접근할 수 없습니다.
내부망 전용으로 유지하려면 로컬/자가호스팅 에이전트(MCP/툴러너)가 중간에서 API를 호출하는 형태가 필요합니다.
