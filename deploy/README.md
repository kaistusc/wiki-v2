# 카이위키 테스트 자동 배포

기능 브랜치에서 `dev` 대상으로 PR을 만든다. 병합하면 서버가 약 75초마다 공식 저장소의 dev HEAD를 확인한다. 배포 완료 후 https://student.kaist.ac.kr/dev/build 에서 배포된 SHA를 확인할 수 있다. main과 PR 브랜치는 서버의 자동 배포 대상에서 제외한다.

서버는 공개 저장소를 읽기만 한다. GitHub에 서버 키나 배포 비밀번호를 등록하지 않는다. GitHub Actions 없이도 서버의 테스트와 빌드는 항상 수행된다. GitHub 호스팅 러너 사용이 가능하면 저장소 변수 KAI_ACTIONS_ENABLED를 true로 설정해 PR 빌드와 배포 결과 확인을 추가할 수 있다. 병합 전 검사를 강제하려면 그때 dev 보호 규칙의 필수 검사에 verify를 추가한다.

서버는 설치된 Dockerfile로 같은 커밋을 빌드하고 독립 컨테이너에서 커밋 ID, 대문, 전체 문서와 세션을 확인한다. 새 커밋이 도착하면 이전 결과를 폐기한다. 테스트 frontend(reader)만 교체하며 잠시 접속이 끊길 수 있다. 시작과 게이트 응답을 확인한 뒤 /dev/build에 성공한 커밋 ID를 기록한다. 전환 도중 실패하면 기존 버전을 다시 시작한다. 운영 위키와 테스트 DB, 파일, 게이트, Wiki.js는 재생성하지 않는다.

## 서버 관리

이 구성은 기존 ~/kai-dev 하위 compose.yaml, accounts.yaml과 테스트 DB 및 게이트를 전제로 한다. deploy 폴더의 운영 스크립트는 서버의 delivery 폴더에 관리자가 별도 설치한다. dev 머지로 서버 제어 파일을 덮어쓰지 않는다. 게이트의 /release 읽기 전용 마운트는 gate.yaml에 있다. 애플리케이션 변경은 frontend 아래에서 진행한다. DB 스키마 변경과 게이트 정책 변경은 별도 검토 및 적용이 필요하다.

```sh
cd ~/kai-dev
systemctl --user status kai-delivery.timer
journalctl --user -u kai-delivery.service -n 50
cat delivery/status/current delivery/status/previous
```

같은 커밋은 실패 시 최대 세 번 시도한다. 원인을 해결한 뒤 새 커밋을 병합하거나 delivery/failed를 지우고 kai-delivery.service를 다시 시작한다. 이미 전환한 버전을 직전 상태로 되돌리려면 아래 명령을 사용한다. 롤백은 자동 배포를 일시 중지한다. 재개하면 현재 dev HEAD를 다시 배포한다.

```sh
cd ~/kai-dev
bash delivery/release.sh rollback
# 재개할 때만 실행
unlink delivery/paused
```

로컬에서는 기존 pnpm 개발 설정을 유지한다. 격리된 참여자 DB에 연결된 환경에서만 NEXT_PUBLIC_KAI_DEV=1로 빌드한다. 테스트 인스턴스에서 사용하는 직접 조회와 회원가입은 외부 인증 게이트 뒤에서만 사용하며 게이트를 거치지 않는 포트를 공개하지 않는다.
