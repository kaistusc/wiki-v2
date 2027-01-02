# 카이위키 로컬 이전 리허설

2026-12-22 백업 전용이다. 네트워크를 차단한 Docker 컨테이너에서 실행한다.
원본은 `kaiwiki-source-20261222`의 MariaDB wiki DB이며 대상은
`kaiwiki-rehearsal`의 PostgreSQL rehearsal DB다. 대상에는 wiki-v2에서 사용 중인
PostgreSQL 스키마만 복제한다. 기존 사용자나 문서가 있는 DB에는 적용하지 않는다.

## 실행 순서

백업 폴더에서 SHA256SUMS를 확인하고 원본 MariaDB에 wiki.sql.gz를 복원한 다음
audit-mediawiki.sql로 통계를 대조한다. 프로젝트 루트에서 다음 명령을 실행한다.
Python 3.11 이상과 Pandoc이 필요하다. PANDOC 환경 변수로 실행 경로를 지정할 수 있다.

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

새 환경에서는 live-init.sh로 live.php, country.php, tags.php를 함께 복사한 다음,
작업자가 실행 중일 때 아래 쿼리로 남은 틀을 등록한다.

```bash
docker exec -i kai-preview-db psql -X -v ON_ERROR_STOP=1 -U postgres -d preview < migration/refresh-templates.sql
```

나라자료는 원문 매개변수에서 기본 정보와 국기 변형을 읽는다. 파일명은 위키미디어 공용
주소로 연결하며 해당 파일의 존재 여부는 검증하지 않는다. 인자가 없어서 단독으로 렌더링할
수 없는 틀은 매개변수 목록을 보여준다.

templatedata, mapframe, maplink, math, syntaxhighlight, imagemap 태그는 확장기능 없이 tags.php가 표, 지도 링크,
글자로 바꾼다. imagemap은 표시하지 않고 inputbox는 글자로 남긴다. 이미 렌더링된 문서는 해당하는 것만 다시
처리한다. 테스트 서버에서는 DB를 pg_dump로 백업한 뒤 `~/kai-dev`에서 실행한다. apply=0은 대상 목록만 보여준다.

```bash
docker cp migration/tags.php kai-format:/tmp/kai/tags.php
docker cp migration/live.php kai-format:/tmp/kai/live.php
systemctl --user restart kai-member-render
db() { docker compose -f compose.yaml -f accounts.yaml exec -T memberdb psql -X -v ON_ERROR_STOP=1 -U postgres -d participation "$@"; }
db -v apply=0 < migration/refresh-tags.sql
db -v apply=1 < migration/refresh-tags.sql
db -c 'SELECT failed,count(*) FROM mw_pending GROUP BY failed'
```

대기열이 비면 apply=0을 다시 실행한다. nowiki로 태그를 설명하는 문서만 남아야 한다. format-html.cjs를 바꾼 경우에도
서버의 migration 폴더에 복사하고 작업자를 다시 시작한 뒤 같은 방법으로 처리한다. 되돌릴 때는 이전 파일을 복사하고
작업자를 다시 시작한 다음 아래 쿼리를 실행한다. 현재 본문으로 다시 렌더링하므로 편집 내용은 유지된다.

```sql
INSERT INTO mw_pending(id) SELECT id FROM mw_tag_refresh JOIN mw_live USING(id)
ON CONFLICT(id) DO UPDATE SET failed=false,version=mw_pending.version+1;
NOTIFY kai_format, 'ready';
```

파일 문서의 기본 읽기 URL은 파일명이 일치하는 이전 파일이 하나일 때 /files/<id>로 연결한다.
설명이 있는 파일은 상세 화면에서 원래 설명 문서를 볼 수 있으며 문서 역사와 편집 경로도 유지한다.

## 편집 권한과 보호 이전

운영 전환에만 사용한다. 테스트 서버에는 적용하지 않는다. protection.py는 기존 위키의 공개 API에서
관리자 전용으로 보호된 문서 번호를 읽는다. **기존 위키를 닫기 전에** 실행해야 한다. 파일 문서와
'테스트' 문서 때문에 보호된 문서는 제외한다. 12월 30일 기준 direct 135건, cascade 450건, 합계 585건이다.
수가 다르면 기존 위키의 보호가 바뀐 것이므로 차이를 확인한다. protection.tsv는 커밋하지 않는다.

DB를 pg_dump로 백업하고 apply=0의 결과를 승인받은 뒤 apply=1로 실행한다.
member_group은 기존 회원 그룹의 이름, admin_id는 보호 기록에 표시할 관리자의 번호다.

```bash
python3 migration/protection.py > protection.tsv
db() { docker exec -i "$DB_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$DB_NAME" "$@"; }
rights() { db -v apply="$1" -v member_group="$MEMBER_GROUP" -v admin_id="$ADMIN_ID" -v list="$(cat protection.tsv)" < migration/permissions.sql; }
rights 0
rights 1
```

회원은 일반 문서와 틀만 편집하고 이동과 삭제는 할 수 없다. Officer 그룹은 없으면 만들며 학부총학생회 문서의
편집과 이동만 허용한다. 두 그룹에 있던 다른 규칙은 유지하되 이동과 삭제 허용은 뺀다.
보호 기록이 하나라도 있는 문서는 건너뛰므로 다시 실행해도 중복되지 않고 관리자가 푼 보호도 되살아나지 않는다.
대응하는 새 문서가 없는 번호가 있으면 그 번호를 표시하고 멈춘다.

apply=0 결과에서 회원 그룹에 write:pages를 허용하는 다른 규칙이 없는지 확인한다. 경로가 더 긴 허용 규칙은 새 거부 규칙을
이긴다. 제한한 이름공간으로 시작하는 START와 EXACT 규칙이 있으면 그 규칙을 표시하고 멈추지만, END, REGEX, TAG 규칙과
회원이 함께 속한 다른 그룹의 규칙은 직접 확인해야 한다.

적용 후 Wiki.js를 다시 시작한다. 그룹 규칙을 메모리에 두기 때문이다. Officer 구성원은 확인된 명단으로
관리 화면에서 추가하며 기존 회원 그룹에도 그대로 둔다. 회원 계정으로 학생회칙을 편집할 수 없고
Officer 계정으로 보호되지 않은 회의록을 편집할 수 있는지, 문서 정보에 이전한 보호가 표시되는지 확인한다.
문서 보호는 Next.js에서만 검사하므로 Wiki.js GraphQL을 외부에 공개하지 않는다.

되돌릴 때는 `db -v admin_id="$ADMIN_ID"`로 아래 쿼리를 실행하고 Wiki.js를 다시 시작한다. 새로 만든 Officer 그룹은
권한 없이 남는다. 적용한 뒤 관리자가 고친 두 그룹의 권한과 규칙도 적용 전으로 돌아간다. 기록은 지우지 않으므로 이후 permissions.sql을 다시 실행해도 보호는 추가되지 않는다.

```sql
BEGIN;
UPDATE groups g SET permissions=b.permissions,"pageRules"=b."pageRules","updatedAt"=now() FROM mw_group_backup b WHERE b.id=g.id;
INSERT INTO wiki_protection_log(page_id,author_id,enabled,reason)
SELECT page_id,:admin_id,false,'보호 이전 취소' FROM (
  SELECT DISTINCT ON (page_id) * FROM wiki_protection_log ORDER BY page_id,id DESC
) last WHERE enabled AND reason='기존 위키에서 이전한 보호';
DROP TABLE mw_group_backup;
COMMIT;
```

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

## 옮긴 문서의 본문 보정

`migration/dev/README.md`의 '중괄호 글자 유지'를 먼저 적용하고 이 보정을 나중에 한다. 순서를 바꾸면 여기서 다시 렌더링한 문서의 `{…}` 글자가 사라진다.

첫 변환에서 제목이 풀리거나 `\`가 남은 414건과 본문이 빠진 5140을 다시 변환해 넣는다.
묶음 변환 때 다른 문서로 옮겨 간 각주도 되돌린다.
옮긴 뒤 편집된 문서와 위키텍스트로 관리되는 문서는 건드리지 않는다. `updatedAt`, 역사, 작성자도 그대로다.
`repair.py`는 DB에 접속하지 않는다. DB 명령은 서버 관리자가 실행한다. 문서 번호는 새 번호(기존 번호+100000)다.

준비물 `pages.json`은 기존 위키 공개 API(`generator=allpages`, `prop=revisions`, `rvprop=ids|content`)로 받은
전체 문서의 현재 원문이며 `[{id, ns, title, model, text}]` 형식이다. 문서 경로를 계산하므로 일부만 넣으면 안 된다.

1. 저장본을 내려받는다(읽기 전용). 마지막 값이 0이 아니면 멈추고 먼저 확인한다.

   ```sh
   python3 migration/repair.py check
   python3 migration/repair.py export-sql > export.sql
   # 서버
   cd ~/kai-dev && umask 077
   dc() { docker compose -f compose.yaml -f accounts.yaml "$@"; }
   dc exec -T memberdb psql -XqAt -U postgres -d participation < export.sql > stored.jsonl
   dc exec -T memberdb psql -XAt -U postgres -d participation -c "SELECT count(*) FROM pages WHERE render IS NULL"
   ```

2. 전·후를 비교한다. `review.html`과 `skipped.tsv`를 보고 승인을 받은 뒤 `apply.sql`을 서버로 옮긴다.
   '살펴볼 것'은 저장본이 다시 만든 값과 다르지만 글자와 숫자는 같은 문서다. 시범 5건을 먼저 한다.
   '각주'는 각주를 되살리거나 남의 각주를 지우는 문서이며 `review.html` 맨 위에 따로 모아 보여 준다.
   각주 말고 다른 글자가 다르거나 지울 각주를 본문이 참조하면 바꾸지 않고 `skipped.tsv`에 적는다.

   ```sh
   python3 migration/repair.py review pages.json stored.jsonl pilot --only 105140,105464,103607,103677,103793
   python3 migration/repair.py review pages.json stored.jsonl all
   ```

3. 백업하고 적용한 뒤 렌더링한다. 렌더링이 끝날 때까지 해당 문서는 빈 화면으로 보인다.
   출력된 `skipped` 번호는 검토 뒤에 누가 고쳤거나 이미 적용된 문서다. 전체 적용은 `batch=text-all`로 같은 순서를 따른다.

   ```sh
   dc exec -T memberdb pg_dump -U postgres -Fc participation > before-repair.dump
   dc exec -T memberdb psql -X -v batch=text-pilot -U postgres -d participation < pilot/apply.sql
   dc exec -T memberwiki node < migration/render-preview.cjs
   ```

4. 5140의 상위 안건지 5099를 다시 렌더링한다. 변환용 위키에 5140이 없기 때문이며 한 번만 한다.

   ```sh
   python3 -c "import json;print(next(p['text'] for p in json.load(open('pages.json')) if p['id']==5140))" > 5140.wiki
   # 서버
   docker exec -i kai-format php maintenance/run.php edit --user Importer '학부총학생회:2022 제8차 중앙운영위원회/안건지/심의안건8' < 5140.wiki
   dc exec -T memberdb psql -X -v ON_ERROR_STOP=1 -v raw="$(cat 5140.wiki)" -U postgres -d participation <<'SQL'
   BEGIN;
   INSERT INTO mw_repair_backup SELECT 'text-parent',id,content,render,toc FROM pages WHERE id=105099;
   INSERT INTO mw_live SELECT id,:'raw',md5(content) FROM pages WHERE id=105140 AND content<>'비공개 판본';
   INSERT INTO mw_uses VALUES (105099,105140);
   INSERT INTO mw_pending(id) VALUES (105099) ON CONFLICT(id) DO UPDATE SET version=mw_pending.version+1,failed=false;
   NOTIFY kai_format,'ready';
   COMMIT;
   SQL
   ```

5. 확인한다. 먼저 백업된 문서 수가 `apply.sql`이 출력한 `applied`와 같은지 본다. 다르거나 테이블이 없다는
   오류가 나면 파일이 중간에 잘려 전체가 취소된 것이다. `apply.sql`을 다시 옮겨 실행한다.

   ```sql
   SELECT count(*) FROM mw_repair_backup WHERE batch='text-pilot';
   ```

   아래는 모두 0이어야 한다.

   ```sql
   SELECT count(*) FROM pages WHERE render IS NULL;
   SELECT count(*) FROM pages p JOIN mw_repair_backup b USING(id) WHERE b.batch LIKE 'text-%' AND p.render ~ '(<p>|<br>\n?)={2,6}[^=<]';
   SELECT count(*) FROM pages p JOIN mw_repair_backup b USING(id) WHERE b.batch LIKE 'text-%' AND p.render ~ '\\</p>';
   SELECT count(*) FROM pages p JOIN mw_repair_backup b USING(id) JOIN mw_live l USING(id) WHERE b.batch LIKE 'text-%' AND l.baseline<>md5(p.content);
   SELECT count(*) FROM mw_pending;
   ```

   보정한 값과 지금 본문이 다른 문서를 찾는다. 적용 전에 편집창을 연 사람이 나중에 저장하면 보정이 조용히 사라진다.
   적용 직후와 하루 뒤에 실행한다. 나온 문서는 역사에서 확인하고, 보정이 사라졌으면 사람이 다시 고친다.

   ```sql
   SELECT p.id,p.title FROM mw_repair_backup b JOIN pages p USING(id) WHERE b.batch='text-pilot' AND b.applied<>md5(p.content) ORDER BY 1;
   ```

되돌릴 때는 적용한 것과 같은 `batch`로 `rollback.sql`을 실행한다. 예전 표시 결과까지 되돌리므로 다시 렌더링하지 않는다.
적용 뒤에 고친 문서는 되돌리지 않고 번호를 출력한다. 되돌린 뒤 다시 적용하려면 새 `batch` 이름을 쓴다.
5099는 `mw_repair_backup`의 `text-parent`에 있는 `render`, `toc`로 되돌린다.
`before-repair.dump` 복원은 그 뒤에 쓴 글까지 지우므로 마지막 수단이다.

## 2027년 1월 베타 검증본

아래 도구는 2026년 12월 22일 백업과 해당 백업에서 만든 preview, participation 전용이다. 구디비는 읽기만 한다.
생성한 SQL, TSV, JSON과 첨부파일은 저장소 밖에 보관한다. 변환 전 DB 덤프, 파서 SQLite와 설정을 백업한다.
검증할 때는 네트워크가 차단된 복제본에서 먼저 실행하고 출력된 건수와 실제 화면을 비교한다.
생성 SQL은 psql에 `-X -v ON_ERROR_STOP=1 -v apply=0`을 지정하면 롤백하며 `apply=1`로 저장한다.
기존 repair.py는 별도 절차를 따르며 실행 시 바로 저장된다.

- `python3 migration/old_files.py "$backup/images.tar.gz" "$work/archive"`로 삭제되지 않은 과거 파일 147개를 검증한다.
  archive/mw의 UUID 파일을 기존 파일을 덮어쓰지 않고 uploads/mw에 추가한 후 files.sql을 적용한다.
  현재 파일 98개에 이전 버전이 연결되어야 한다. live-worker.cjs의 파일 이름 조회 변경도 member-worker.cjs에 반영한다.
  서버용 변환 작업자는 포트, DB, 자문 잠금 번호와 파서 컨테이너 이름을 해당 환경에 맞게 유지한다.
- `python3 migration/flow_archive.py > "$work/flow.sql"`로 Flow 토론을 분리한다. 검토한 게시판 3456, 4181의 공개 본문만 표시한다.
  확인한 글과 댓글, 기존 표시값은 mw_flow_archive에 보관한다. 테스트 주제와 내부용 주제 문서는 미발행으로 둔다.
  게시판이나 댓글 수와 공개 상태가 달라졌다면 재검토한다.
- history-source.sh로 기존 과거 판의 위키텍스트를 복원한 후 `python3 migration/december_delta.py > "$work/delta.sql"`을 실행한다.
  17580~17608의 공개 판과 부모 번호, 작성자 매핑을 검증한다. 권한 제한 판과 편집 충돌이 있으면 중단한다.
  해당 6개 문서에 mw_pending 실패가 없는지와 최신판 시행일을 확인한다.
- `python3 migration/history_notes.py export`가 출력한 SQL을 대상 DB에서 psql -XqAt로 실행해 notes.jsonl로 저장한다.
  `python3 migration/history_notes.py "$work/notes.jsonl" "$work/pages.json" > "$work/notes.sql"`은 각주를 문서별로 재변환한다.
  PANDOC 환경 변수와 로컬 kaiwiki-rehearsal이 필요하다. 본문 글자와 각주 수가 유지되는지 확인하고 기존 내용은 mw_note_backup으로 보관한다.
- `python3 migration/history_preview.py "$work/render.sql"`로 격리된 kai-format에서 과거 판을 변환한다. 다른 작업과 동시에 파서 파일을 바꾸지 않는다.
  `python3 migration/history_preview.py "$work/extra.sql" --supplement`로 오프라인 파서에서 실패한 3개 판과 개정 과정에서 과거 판이 된 29개를 추가한다.
  두 SQL 적용 후 mw_revision_render에는 10,732건이 있다. 기사와 판 번호가 모두 일치할 때만 사용한다.
  당시의 틀과 파일이 모두 보존된 시점별 스냅샷은 아니며 재구성할 수 없는 판은 기존 원문 보기로 돌아간다.
