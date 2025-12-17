# goorm (home-todo-memo)

홈서버에서 셀프호스팅해서 쓰는 **Todo + Memo** 웹앱입니다(데스크탑 웹 중심).

- 백엔드: FastAPI + SQLite (`./data/app.db`)
- 프론트: React (프로덕션은 백엔드 컨테이너에 빌드되어 함께 제공)
- 삭제 정책: 휴지통(soft delete) 기본 + 영구삭제만 2-step 확인 토큰
- 고정/보관함(Archive) 지원
- 파일 업로드: `./data/uploads`에 저장 → `/uploads/...`로 접근

## 요구사항

- Docker + Docker Compose v2 (`docker compose version` 확인)
- (권장) 내부망에서만 사용, 외부 공개 시 리버스 프록시 + 인증

## 빠른 시작 (프로덕션/셀프호스팅)

```bash
git clone <this-repo-url>
cd home-todo-memo
cp .env.example .env

# (권장) .env에서 APP_API_KEY 설정
docker compose up -d --build
```

- UI: `http://<server-ip>:${APP_PORT:-8088}/`
- API docs(Swagger): `http://<server-ip>:${APP_PORT:-8088}/docs`
- OpenAPI JSON: `http://<server-ip>:${APP_PORT:-8088}/openapi.json`

## 데이터 위치 / 백업

- DB: `./data/app.db`
- 업로드: `./data/uploads/`

백업은 보통 `./data/` 폴더만 복사하면 됩니다.

```bash
docker compose down
tar -czf goorm-backup.tgz data/
docker compose up -d
```

## 설정(.env)

- `APP_PORT`: 서비스 포트(기본 `8088`)
- `APP_API_KEY`: API Key(권장)
- `TRASH_RETENTION_DAYS`: 휴지통 자동 영구삭제(기본 `15`)
- `APP_TIMEZONE` / `TZ`: 통계(/api/stats) 기준 타임존(기본 `Asia/Seoul`)
  - `GOORM_UI_SET_API_KEY_COOKIE`: `APP_API_KEY`가 있을 때 UI 접속 시 쿠키로 자동 설정(기본 `true`)

## 업데이트

```bash
git pull
docker compose up -d --build
```

## 개발 실행 (Vite + Hot Reload)

```bash
docker compose -f docker-compose.dev.yml up -d --build
```

- UI(dev): `http://<server-ip>:3000/`
- API docs(Swagger): `http://<server-ip>:${APP_PORT:-8088}/docs`

## GPT/Claude 연동 (MCP)

MCP 서버는 “커넥터 URL”로 붙는 **API 엔드포인트**입니다. 브라우저로 열어도 화면이 뜨지 않는 게 정상입니다.

### Docker로 MCP 서버 띄우기(권장)

`.env`에서 필요 시 아래를 설정하세요.

- `MCP_BIND` (기본 `127.0.0.1`): 외부 공개하려면 `0.0.0.0`
- `MCP_PORT` (기본 `8090`)
- `GOORM_MCP_BEARER_TOKEN` (권장): MCP 엔드포인트 보호용 Bearer 토큰
- `GOORM_MCP_PUBLIC_URL` (권장): 외부 공개 시 `https://<domain>` (auth metadata에 사용)

```bash
docker compose -f docker-compose.yml -f docker-compose.mcp.yml up -d --build
```

커넥터에 입력할 MCP URL:

- `http://<server-ip>:${MCP_PORT:-8090}/mcp`

> ChatGPT “클라우드” 커넥터는 보통 `localhost`/내부망 IP에 접근할 수 없습니다. 외부에서 쓰려면 **공개 HTTPS URL**이 필요합니다(리버스 프록시/터널).

### MCP로 가능한 작업(요약)

- Todo/Memo: `list_*`, `get_*`, `create_*`, `update_*`, `trash_*`, `restore_*`
- 영구삭제(2-step): `request_delete_*` → `confirm_delete_*` (휴지통에 있는 항목만)
- 폴더: `list_folders`, `create_folder`, `update_folder`, `delete_folder`
- 태그: `list_tags`, `list_tag_configs`, `set_tag_color`, `delete_tag` (태그는 아이템에 할당하면 자동 생성)
- 검색: `list_feed(q=...)` 또는 `list_todos(q=...)` / `list_memos(q=...)`

## 문제 해결

### WSL 2 (Docker Desktop)

WSL에서 `docker compose` 관련 에러가 나면, Docker Desktop의 WSL 통합이 꺼져있거나 compose/buildx 플러그인이 없는 경우가 많습니다.

1) Docker Desktop → Settings → Resources → WSL Integration 활성화  
2) `wsl --shutdown` 후 재시도  
3) 필요 시(Ubuntu): `sudo apt update && sudo apt install docker-compose-v2 docker-buildx`

### API가 401(Unauthorized)로 실패할 때

`APP_API_KEY`를 설정한 경우, 기본적으로 UI 접속 시 쿠키로 자동 설정되어 401이 나지 않아야 합니다.

- 만약 401이 계속 뜬다면:
  - 브라우저에서 `goorm_api_key` 쿠키가 차단되었는지 확인(사파리/강한 프라이버시 설정 등)
  - 또는 UI 우측 상단 `설정(⚙)` → `API Key` 입력 → `저장`
