# 카이위키 /dev 테스트 서버

현재 `dev` 브랜치의 프런트엔드에는 테스트 모드가 통합돼 있다. 일반 배포는 [자동 배포 안내](../../deploy/README.md)를 따른다. 아래 설치 스크립트와 수동 교체 절차는 초기 이전 과정을 재현할 때만 사용한다. 현재 프런트엔드에 다시 적용하지 않는다.

초기 회원용 테스트 사이트는 accounts 디렉터리의 구성을 사용했다. ~/kai-dev 아래에서 compose.yaml과 accounts.yaml을 함께 사용한다. share.yaml은 이전 단계의 공용 접속 실험용이므로 동시에 실행하지 않는다.

- 기존 MediaWiki와 공유하는 것은 도메인 및 HTTPS 프록시다. /dev 아래에서만 개발 게이트로 라우팅한다. 입장 비밀번호는 test-password에 보관한다.
- 회원가입은 입장 후 로그인 창에서 진행한다. 테스트 아이디는 소문자·숫자·밑줄 3~24자이고 비밀번호는 10자 이상 72바이트 이하이다. 운영 계정과 연결하지 않는다. 내부 이메일은 participant.invalid 도메인의 합성 식별자다.
- 회원 로그인은 테스트 인스턴스의 Wiki.js 인증을 사용한다. 게이트는 로그인 토큰을 입장 세션에 보관한다. 브라우저에는 /dev 범위의 HttpOnly 입장 쿠키만 설정한다. 로그아웃은 개인 세션을 해제하고 나가기는 입장 세션까지 종료한다. 입장 세션은 8시간 뒤 또는 게이트 재시작 시 사라진다.
- 회원에게 문서 작성·편집·이동·삭제와 토론·첨부 권한을 제공한다. 관리자 권한은 부여하지 않는다. 테스트 참여자 모두가 다른 참여자의 문서를 변경할 수 있다. 비공개 검토본을 볼 수 있으므로 입장 비밀번호는 검토자에게만 공유한다.
- memberdb의 participation DB와 memberdata 볼륨에 계정·판본·토론과 새 파일 원본(test_blobs)을 저장한다. 기존 첨부파일은 읽기 전용으로 마운트한다. 새 파일은 건당 10 MiB, 총 1 GiB까지다. 운영 전환에 이 DB를 사용하지 않는다.
- 이전 개발 관리자용 preview DB와 초기 sandbox는 별도 보존하며 변경사항을 동기화하지 않는다. 현행 회원용 렌더링은 kai-member-render.service가 처리한다.

## 상태 확인

서버에서 실행한다.

```sh
cd ~/kai-dev
docker compose -f compose.yaml -f accounts.yaml ps
systemctl --user is-active kai-member-render
docker compose -f compose.yaml -f accounts.yaml exec -T memberdb psql -U postgres -d participation -c 'select failed,count(*) from mw_pending group by failed'
```

## 빌드와 운영

accounts/prepare.sh와 accounts/init.sql은 신규 DB를 최초 구성할 때만 사용한다. accounts/render.sh는 변환 작업자를 설정한다. 수정 시 서버의 test-release/accounts 폴더에 구성 파일을 동기화한다. 상위 폴더의 blob.ts와 저장소의 wikijs/markdown-core.js도 test-release 바로 아래에 필요하다. accounts/install.py는 관리자 미리보기 적용을 마친 frontend의 별도 복사본에서 한 번 실행한다. 운영용 프런트엔드에 적용하지 않는다. Node 22와 프런트엔드 의존성, @types/pg가 필요하다.

```sh
cd ~/kai-dev/members-next
python3 ../test-release/accounts/install.py
node_modules/.bin/tsc --noEmit
node_modules/.bin/next build --webpack
```

성공한 빌드를 members 경로에 배치한 뒤 reader만 재생성한다. 게이트를 바꿀 때는 accounts/gate.mjs를 서버의 ~/kai-dev/gate.mjs에 배치하고 gate를 재생성한다. DB 볼륨은 유지한다.

```sh
cd ~/kai-dev
docker compose -f compose.yaml -f accounts.yaml up -d --no-deps --force-recreate reader
```

입장 비밀번호를 교체하고 모든 입장 세션을 종료하려면 다음을 실행한다.

```sh
cd ~/kai-dev
umask 077
openssl rand -hex 10 >test-password.new && mv test-password.new test-password
docker compose -f compose.yaml -f accounts.yaml up -d --no-deps --force-recreate gate
```

공유 중지는 같은 구성에서 stop gate reader로 처리한다. 운영 위키 컨테이너에는 영향을 주지 않는다.

## 중괄호 글자 유지

Wiki.js의 markdown-it-attrs가 문단 끝의 `{…}`와 `{{틀}}`을 속성으로 보고 지운다. `wikijs/markdown-core.js`는 그 플러그인만 뺀 렌더러이며 읽기 전용으로 마운트한다. `글 {.class}` 문법은 쓸 수 없게 된다. 저장 본문은 바뀌지 않는다.

1. 서버 버전을 확인한다. `2.5.317`이 아니면 적용하지 않는다. 서버 컨테이너에서 꺼낸 renderer.js로 파일을 다시 만들고 이미지 태그도 그 버전으로 바꾼다.

   ```sh
   cd ~/kai-dev
   dc() { docker compose -f compose.yaml -f accounts.yaml "$@"; }
   dc exec -T memberwiki node -p "require('./package.json').version"
   ```

2. 아래 검사를 적용 전과 후에 실행한다. 적용 전에는 `사라짐`이 나오고 적용 후에는 네 줄 모두 `유지`여야 한다.

   ```sh
   dc exec -T memberwiki node <<'JS'
   const r=require('/wiki/server/modules/rendering/markdown-core/renderer.js')
   const go=input=>r.render.call({config:{allowHTML:true,linkify:true,linebreaks:true,quotes:'English'},children:[],input})
   ;(async()=>{
     const cases=['{1차집행 : 40,000￦, 2차집행 : 44,000￦}','글\n{{틀}}','- 가\n\n{{틀}}','| 가 |\n|--|\n| 나 |\n\n{{틀}}']
     for(const s of cases){const h=await go(s);console.log(h.includes(s.split('\n').pop())?'유지':'사라짐',JSON.stringify(s))}
   })()
   JS
   ```

3. `accounts.yaml`을 백업하고 새 파일과 `markdown-core.js`를 `~/kai-dev`에 둔다. `chmod 644 markdown-core.js`를 실행한 뒤(컨테이너 사용자가 읽지 못하면 렌더링이 모두 실패한다) `dc up -d --no-deps --force-recreate memberwiki`를 실행한다. 재시작하는 동안 저장과 로그인이 안 된다.

4. 이미 글자가 사라진 채 렌더링된 문서를 찾는다. 옮긴 문서 중에는 104453뿐이므로, 그 문서와 옮긴 뒤 쓰거나 고친 문서만 본다. 목록을 승인받는다.

   ```sql
   SELECT p.id,p.title FROM pages p WHERE p.content ~ '\{[^{}\n]+\}'
    AND NOT EXISTS (SELECT FROM mw_draft_backup b WHERE b.id=p.id)
    AND (p.id=104453 OR NOT EXISTS (SELECT FROM mw_preview_page m WHERE m.target=p.id)
     OR EXISTS (SELECT FROM "pageHistory" h WHERE h."pageId"=p.id AND NOT EXISTS (SELECT FROM mw_preview_revision r WHERE r.target=h.id)))
    ORDER BY 1;
   ```

5. 승인받은 번호만 다시 렌더링한다. 본문과 `updatedAt`은 바뀌지 않는다. memberwiki를 허용하는 `migration/render-preview.cjs`(본문 보정과 함께 들어온다)가 필요하다. 렌더링이 끝날 때까지 해당 문서는 빈 화면으로 보인다.

   ```sh
   dc exec -T memberdb psql -X -U postgres -d participation -c "UPDATE pages SET render=NULL WHERE id IN (104453)"
   dc exec -T memberwiki node < migration/render-preview.cjs
   ```

`migration/README.md`의 본문 보정은 이 변경 다음에 한다. 그래야 보정이 다시 렌더링하는 문서도 `{…}` 글자를 지킨다. 104453은 보정 대상이기도 하므로 보정을 이어서 한다면 여기서는 목록에서 빼도 된다.

되돌릴 때는 백업한 `accounts.yaml`로 `memberwiki`를 다시 만든다. 이미 렌더링된 문서는 다시 렌더링해야 바뀐다.
