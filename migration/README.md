# 카이위키 로컬 이전 리허설

2026-12-22 백업 전용이다. 네트워크를 차단한 Docker 컨테이너에서 실행한다.
원본은 `kaiwiki-source-20261222`의 MariaDB wiki DB이며 대상은
`kaiwiki-rehearsal`의 PostgreSQL rehearsal DB다. 대상에는 wiki-v2에서 사용 중인
PostgreSQL 스키마만 복제한다. 기존 사용자나 문서가 있는 DB에는 적용하지 않는다.

## 실행 순서

백업 폴더에서 SHA256SUMS를 확인하고 원본 MariaDB에 wiki.sql.gz를 복원한 다음
audit-mediawiki.sql로 통계를 대조한다. 프로젝트 루트에서 다음 명령을 실행한다.
Python 3과 Pandoc이 필요하다. PANDOC 환경 변수로 실행 경로를 지정할 수 있다.

```bash
backup="$HOME/wiki-migration-data/migration-20261222T004451Z-n3eCYN"
python3 migration/rehearse.py "$backup" files
python3 migration/rehearse.py "$backup"
docker exec -i kaiwiki-rehearsal psql -U postgres -d rehearsal < migration/rehearse.sql
PANDOC="${PANDOC:-pandoc}" python3 migration/rehearse.py "$backup" retry
docker exec -i kaiwiki-rehearsal psql -U postgres -d rehearsal < migration/verify-rehearsal.sql
```

각 적재 단계는 빈 테이블에서 한 번만 실행한다. 재실행에는 별도 빈 스키마가 필요하다.
files 단계는 출력한 비공개 임시 경로에 현재 파일을 저장한다. 검증 후 해당 폴더를
비공개 테스트 루트의 uploads/mw로 이동한다. 운영 public 폴더에 복사하지 않는다.

## 공개 전 확인 사항

- mw_account에는 개인 정보가 있다. 테스트 계정에는 예약 이메일과 비활성 상태를 적용했다.
  원본 이메일 확인, 그룹, 차단, 2단계 인증 재등록 및 사용자별 권한 검토가 필요하다.
- mw_page와 mw_version은 원본 ID 대응표다. mw_rev에는 제한된 판본의 본문과 요약을 넣지 않는다.
  삭제된 판본, 과거 파일, 삭제 파일 및 Flow 전용 데이터는 원본 백업에 남아 있다.
- 변환 본문은 검토용 초안이다. 틀, Lua, 분류, 넘겨주기, 링크, 파일 삽입과 토론은 별도 검증한다.
  검증 SQL은 저장된 변환본의 재구성 여부를 검사한다. 화면 렌더링이나 의미 보존은 검사하지 않는다.
- 게시 및 인증을 끈 상태다. 실제 Wiki.js 인스턴스 연결, 페이지 트리와 검색 색인 재생성,
  렌더링 및 편집 테스트를 마친 후 최종 동기화 절차를 별도로 수행한다.

## 로컬 화면 검증

초기 설정을 완료한 별도 Wiki.js 컨테이너 kai-preview-wiki와 kai-preview-db의
preview DB를 사용한다. frontend/prisma/schema.sql을 적용한 뒤 preview.py를 한 번 실행한다.
학생회칙과 논의록 두 건만 게시하며 기여자명은 가명으로 바꾼다.
preview-check.py의 prepare 모드는 로컬 테스트 관리자 비밀번호 파일 경로를 첫 인자로,
prepare를 두 번째 인자로 받아 트리와 렌더링을 재생성한다.
read 모드는 127.0.0.1:3210에서 두 문서의 응답 본문을 검사한다.
테스트 서버는 127.0.0.1:3211, 테스트 DB는 127.0.0.1:55439로 제한한다.
로컬 전용 관리자 세션과 임시 프런트엔드는 운영에 사용하지 않는다.

## 전체 로컬 미리보기

두 문서를 테스트한 DB를 확장한다. 이 단계는 운영 배포에 사용하지 않는다.

1. 별도 프런트엔드 복사본에 `python3 migration/install-preview.py /private/tmp/.../site`를 실행한다.
   site의 상위 폴더는 현재 사용자만 읽을 수 있어야 한다. admin 파일에는 로컬 테스트 계정의 비밀번호가 필요하다.
   인증되지 않은 요청은 로그인 화면(HTTP 401)으로 처리한다. 각 요청에 대해 Wiki.js 사용자 ID 1인지 확인한다.
2. kai-preview-db의 preview DB에서 Guests 그룹의 권한과 페이지 규칙을 빈 배열로 설정하고
   kai-preview-wiki를 재시작한다. 3210과 3211은 모두 루프백 전용이다.
3. `python3 migration/preview-all.py`를 한 번 실행한다. 추가 문서는 미게시 상태다.
   mw_preview_page와 mw_preview_revision이 원본 ID와 새 ID를 연결한다.
   기존 테스트 문서는 별도로 남긴다.
4. `docker exec -i kai-preview-wiki node < migration/render-preview.cjs`로 렌더링한다.
   render가 NULL인 추가 문서만 처리하므로 중단된 경우 다시 실행할 수 있다.
   prepare로 트리를 재구성한다. 전체 미리보기의 read 검사는 관리자 세션이 필요하다.
5. 로그인 후 /docs/allpages, /files, 한글 경로 넘겨주기, /recent를 확인한다.
   파일은 ~/wiki-migration-data/rehearsal-20261222/uploads/mw에 보관한다.
   공개 폴더로 복사하지 않는다.

원본 판본과 검토용 현재 본문은 넘겨주기 변환 등으로 차이가 있을 수 있다.
절 앵커가 있는 넘겨주기는 mw_preview_redirect.fragment에만 보존한다.
운영 전에는 이름공간별 권한, 틀과 모듈, 파일 이력 및 누락된 대상 검증이 필요하다.

## 기존 틀 및 표의 표시 결과 복원

이 변환은 원본 최신 Wikitext를 한 번 렌더링한다. 원본 계정과 숨김 판본은 파서에 보내지 않는다.
로컬 전용 kai-format 컨테이너는 mediawiki:1.43, 네트워크 없음, 별도 SQLite를 사용한다.
빈 한국어 위키 설치 후 호환되는 Lua 5.1을 /tmp/kai/usr/bin/lua5.1에 배치한다.
format-settings.php를 컨테이너에 복사하고 LocalSettings.php에서 한 번만 include한 뒤
maintenance/run.php update --quick을 실행한다. 프로젝트 루트에서 다음 순서로 변환한다.

```bash
set -o pipefail
python3 migration/format-source.py xml | docker exec -i kai-format php maintenance/run.php importDump --no-updates
python3 migration/format-source.py batch | docker exec -i kai-format sh -c 'cat > /tmp/kai/source.jsonl'
docker cp migration/format.php kai-format:/tmp/kai/format.php
echo 'require "/tmp/kai/format.php";' | docker exec -i kai-format php -d memory_limit=768M maintenance/run.php eval
node migration/format-test.cjs
bash migration/apply-format.sh
```

install-preview.py를 다시 적용하면 전용 CSS와 분류 목록 처리가 반영된다.
기존 render와 toc는 mw_format_backup에 남는다. 본문이 원본 변환본과 다른 경우 적용하지 않는다.
편집이나 Wiki.js 재렌더링 시 이 표시 결과가 Markdown 기반 결과로 바뀔 수 있다.
미리보기 문서의 원문이나 이력을 덮어쓰지 않으며 틀 변경 사항이 자동 전파되지 않는다.
좌표 관련 파서 오류가 있는 문서는 이전 결과를 유지한다. 동영상은 외부 링크로 표시한다.

## 위키텍스트 편집과 자동 갱신

아래 절차는 위의 정적 서식 적용 이후 로컬 미리보기 전용으로 실행한다. 기존 단계에서
보류한 좌표 관련 4건도 이 단계에서 처리한다. 새 버전의 Coordinates에는 이전 패치를
그대로 적용하지 않는다. 좌표값은 원문 값을 사용하며, 외부 Wikibase 조회와 GeoData
색인 생성은 하지 않는다.

```bash
set -euo pipefail
docker exec kaiwiki-rehearsal psql -XqAt -U postgres -d rehearsal \
  -c "SELECT raw FROM mw_page p JOIN mw_rev r ON r.rid=p.latest WHERE title='모듈:Coordinates'" |
  python3 migration/coordinates.py |
  docker exec -i kai-format php maintenance/run.php edit --user Importer --nocreate '모듈:Coordinates'
bash migration/live-init.sh
docker exec -i kai-preview-db psql -X -v ON_ERROR_STOP=1 -U postgres -d preview < migration/activate-source.sql
bash migration/sync-preview.sh "$PREVIEW_DIR/site"
node migration/live-worker.cjs "$PREVIEW_DIR/db"
```

PREVIEW_DIR은 관리자 및 로컬 DB 비밀번호 파일을 보관한 비공개 임시 디렉터리다.
live-init.sh가 원본 본문과 의존관계를 준비한다. activate-source.sql은 편집되지 않은
변환본을 mw_draft_backup에 보관한 뒤 대상 문서의 현재 본문에 위키텍스트를 사용한다.
앞선 단계에서 제외된 네 문서는 최초 실행에서 작업자가 처리한다.
이후 apply-format.sh로 정적 스냅샷을 재적용하지 않는다.

작업자는 웹 서버와 별도 프로세스다. 작업자만 격리된 변환 컨테이너를 호출한다.
페이지 내용을 수정하거나 Wiki.js가 렌더를 다시 쓰면 PostgreSQL이 mw_pending에
작업을 기록한다. 틀 본문 변경 시 mw_uses를 따라 연결된 문서도 갱신한다.
작업자 재시작 시 미완료 대기열을 처리한다. 파서 오류가 난 문서는 자동 재시도하지
않으며 원문 수정으로 다시 처리할 수 있다. 상태 확인 쿼리는 아래와 같다.

```sql
SELECT id,queued,failed FROM mw_pending ORDER BY queued;
```

일반 프런트엔드에서는 WIKI_MEDIAWIKI_COMPAT 기본값이 꺼져 있다. 전용 테이블과
작업자를 설치한 인스턴스에서만 1로 설정한다. 미리보기 전용 관리자 인증, 임시 DB
접속 설정과 Docker 명령은 운영 서버에 그대로 배포하지 않는다.

## 과거 판을 원래 위키 문법으로

위키텍스트로 바꾼 문서도 과거 판은 Pandoc이 만든 Markdown으로 남아 있어 되돌리면 문서가 깨진다. 이 단계는
리허설 DB의 원문을 과거 판에 넣는다. mw_draft_backup에 있는 문서에서 저장된 글이 옮길 때와 같은 판만 바꾼다.
숨김 판(`비공개 판본`), 옮긴 뒤 새로 쓴 판, Markdown으로 남은 문서, 날짜·작성자·요약은 그대로다.

Wiki.js의 역사 행은 그 편집 **직전**의 본문을 담는다. 판이 1, 2, 3이면 행 1은 빈 글, 행 2는 판 1, 행 3은 판 2이고
판 3은 pages에 있다. 그래서 편집마다 바로 앞 판의 원문을 넣는다. export는 리허설 DB의 모든 행에서 이 관계를
확인하고 하나라도 다르면 멈춘다.

activate-source.sql을 실행한 DB에만 적용한다. 과거 판을 원문으로 보여 주고 깨지는 되돌리기를 막는 프런트엔드를 먼저
배포한다. 순서가 바뀌면 과거 판이 깨진 모양으로 보인다.

두 파일은 비공개 폴더에 두고 커밋하지 않는다. history-source.tsv에 숨김 판은 없지만 before-history.dump에는 회원
비밀번호 해시까지 들어 있다. 확인과 되돌리기 기간이 끝나면 둘 다 지운다.

```bash
set -o pipefail
umask 077
bash migration/history-source.sh export > history-source.tsv
# 서버의 ~/kai-dev에서
db() { docker compose -f compose.yaml -f accounts.yaml exec -T memberdb psql -X -U postgres -d participation "$@"; }
docker compose -f compose.yaml -f accounts.yaml exec -T memberdb pg_dump -U postgres -Fc participation > before-history.dump && ls -l before-history.dump
bash migration/history-source.sh apply history-source.tsv | db -v apply=0
```

apply=0은 문서별로 바꿀 판 수와 합계만 보여 준다. 백업이 오류 없이 끝났는지 보고 목록을 승인받은 뒤 적용한다.

```bash
bash migration/history-source.sh apply history-source.tsv | db -v apply=1
```

합계의 뜻은 다음과 같다.

- `changed`: 바꿀 판. 원문과 Markdown이 같은 판도 센다(위키 문법임을 mw_history_backup에 적어야 되돌리기가 열린다)
- `already_done`: 이미 바꾼 판. 다시 실행하면 모두 여기로 오고 `changed`는 0이다
- `markdown_pages`: 현재 본문이 Markdown인 문서의 판이라 그대로 둔다
- `different_text`: 저장된 글이 옮길 때와 달라 그대로 둔다. 0이 아니면 적용하기 전에 이유를 확인한다
- `missing`: 대응하는 역사 행이 없는 판. 0이 아니면 다른 DB이거나 대응표가 빈 것이므로 적용하지 않는다

한 트랜잭션이라 중간에 끊기면 아무것도 바뀌지 않는다. 파일이 잘렸으면 `Source file is incomplete`로 멈춘다.
적용 뒤 apply=0을 다시 실행해 `changed`가 0인지 확인한다. 예전 값은 mw_history_backup에 남는다.

기존 위키의 `?action=raw&oldid=번호`와 비교할 때는 아래 쿼리로 같은 판의 본문을 꺼낸다(`db -At -v oldid=번호`).

```sql
SELECT body FROM (
  SELECT m.original,lead(h.content,1,p.content) OVER (PARTITION BY p.id ORDER BY h.id) AS body
  FROM "pageHistory" h JOIN pages p ON p.id=h."pageId" LEFT JOIN mw_preview_revision m ON m.target=h.id
) v WHERE original=:oldid;
```

되돌릴 때는 같은 파일로 undo를 실행한다. 우리가 넣은 글이 그대로인 판만 예전 값으로 돌리고(`restored`) 나머지는
백업과 함께 둔다(`kept`). apply=0으로 먼저 수를 볼 수 있고, 되돌린 뒤 다시 적용할 수 있다.
undo를 실행하는 동안은 문서 편집을 멈춘다.

```bash
bash migration/history-source.sh undo history-source.tsv | db -v apply=1
```

로컬에서 비슷한 양(17,000판, 원문 178 MB)으로 재니 export 4초, 적용 6초였고 DB가 약 150 MB 늘었다. 절반은
mw_history_backup, 절반은 지난 값이 차지한 자리로 이후 autovacuum이 다시 쓰게 한다. 서버에서는 더 걸릴 수 있다.
바꾸는 동안 문서 읽기와 저장은 막히지 않는다. 고친 뒤에는 `bash migration/history-source-test.sh`로 확인한다.
Docker와 로컬 이미지 postgres:16-alpine, ghcr.io/requarks/wiki:2가 필요하다.

## 틀 보기 및 파일 링크

새 환경에서는 live-init.sh로 live.php와 country.php를 함께 복사한 다음,
작업자가 실행 중일 때 아래 쿼리로 남은 틀을 등록한다.

```bash
docker exec -i kai-preview-db psql -X -v ON_ERROR_STOP=1 -U postgres -d preview < migration/refresh-templates.sql
```

나라자료는 원문 매개변수에서 기본 정보와 국기 변형을 읽는다. 파일명은 위키미디어 공용
주소로 연결하며 해당 파일의 존재 여부는 검증하지 않는다. 인자가 없어서 단독으로 렌더링할
수 없는 틀은 매개변수 목록을 보여준다.

파일 문서의 기본 읽기 URL은 파일명이 일치하는 이전 파일이 하나일 때 /files/<id>로 연결한다.
설명이 있는 파일은 상세 화면에서 원래 설명 문서를 볼 수 있으며 문서 역사와 편집 경로도 유지한다.

## 전체 미리보기 재검증

로컬 복원본과 미리보기 컨테이너가 실행 중이고 렌더링이 끝난 뒤 프로젝트 루트에서 실행한다.

```bash
python3 migration/check-preview.py "$HOME/wiki-migration-data/rehearsal-20261222/uploads/mw"
```

문서 및 판본 원본 ID, 렌더 결과 존재 여부, 넘겨주기 대상과 절, 렌더 대기열,
파일의 원래 이름·크기·SHA-1을 읽기 전용으로 검사한다. 불일치 시 실패로 종료한다.
12월 22일 복원본 기준 문서 6,115건, 판본 17,082건, 넘겨주기 435건, 파일 980건이다.
넘겨주기 중 42건은 원본에서 이미 대상이 없었다. 임의로 다른 문서에 연결하지 않는다.
본문과 작성자 정보는 verify-rehearsal.sql로 별도 검사한다.

이 검사는 운영 원본의 변경 여부나 공개 권한을 검증하지 않는다. 운영 전환 시에는
기존 위키 쓰기를 중지하고 최종 백업을 대조한 후 차이를 반영한다. 기존 서비스는
롤백할 수 있도록 유지한다. 새 서비스에서 비로그인·일반·관리자별 접근 범위,
기존 /wiki/ 주소와 첨부파일 경로, 검색, 편집 및 이력을 확인한 뒤 쓰기를 허용한다.
새 서비스에서 쓰기가 시작된 뒤에는 새 변경분을 보존하고 복구 대상을 대조한 후 롤백한다.
