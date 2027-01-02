# 경전 앱 배포 전 WebKit 자동 검사

기존 `tests/*.test.cjs`를 그대로 실행한 뒤 **실제 Playwright WebKit 엔진**으로 시험합니다. Linux WebKit의 화면 크기/터치 설정 모의 검사이며 iOS Safari 또는 홈 화면 PWA 실기기 검사와는 다릅니다.

## 반복 실행

저장소 루트에서 Node 24.24.0, Playwright 1.62.1 사용:

```sh
npm ci --prefix tests/browser --ignore-scripts --no-audit --no-fund
# GitHub-hosted Ubuntu: 아래 명령으로 브라우저와 필요한 OS 라이브러리 설치
tests/browser/node_modules/.bin/playwright install --with-deps webkit
node --test tests/*.test.cjs
BASE_DIR=$(mktemp -d)
git archive <previous-release-commit> docs | tar -x -C "$BASE_DIR"
node tests/browser/offline.cjs "$BASE_DIR/docs" "$PWD/docs"
rm -rf "$BASE_DIR"
```

`<previous-release-commit>`은 실제 이전 배포 커밋 또는 검토하는 PR의 base SHA로 바꿉니다. V110→V111 검토에 사용한 SHA: V110 `3218309c4589a53ba200d137c10cce3aadf84468`, V111 `ba20988d5abab756bbebd9d7bf21b48b2a8b4edf`. 같은 버전/캐시의 CI 전용 변경은 docs 모든 파일이 동일할 때만 허용합니다.

각 화면 크기(390×844, 430×932, 820×1180, 1024×1366 CSS px)와 세로/좌우 모드마다 독립적인 임시 영구 브라우저 프로필을 만듭니다. 같은 origin `/upto/`에서 이전 배포본을 로드하고 앱에서 `업데이트 준비 완료 · 적용`을 눌러 후보본을 적용합니다. 앱 표시 버전, 활성 제어 서비스 워커의 `STATUS` 응답, 전체 경전 데이터 일치를 확인합니다. 테스트용 개인 경전·폴더·즐겨찾기·글자 크기·테마·독서 기록·메모·형광펜·읽기 계획을 생성하고 실제 앱 UI에서 진도와 책갈피를 저장합니다. 업데이트 후 논리 앵커와 화면의 해당 글자 위치, 책갈피 표시, 전체 개인 데이터 보존을 확인합니다.

업데이트 확인 후 테스트용 HTTP 서버의 리스닝 소켓을 닫고 접속 실패를 별도로 확인합니다. 같은 프로필로 브라우저 프로세스를 완전히 종료·재실행하면서 두 번 연속 후보본, 캐시, 원문, 독서 진도와 개인 경전을 확인합니다. 네트워크 요청에 성공할 수 없는 상태이며 캐시/서비스 워커를 가짜로 대체하거나 storageState를 복사해 복원하지 않습니다. Playwright WebKit Linux 26.5에서 `setOffline(true)` 직후 cold navigation이 내부 오류를 내는 현상을 관찰해 **실제 앱 origin 종료를 통한 오프라인 모의 검사**를 택했습니다. OS 비행기 모드나 `navigator.onLine=false` 자체는 검증하지 않습니다. 실제 iOS에서는 비행기 모드와 홈 화면 PWA를 별도로 확인하세요.

## GitHub 적용 절차 (승인 후)

1. main에서 CI 파일만 추가하는 별도 PR을 생성. `docs/`, 경전 증보 PR #48 및 기존 테스트는 변경하지 않음.
2. CI PR 자신에서 `Release check (Node + WebKit)` 통과를 확인. 저장소 Settings → Pages → Build and deployment → Source를 **GitHub Actions**로 전환. 기존 branch 배포를 남겨두면 검사 실패 배포 차단이 보장되지 않음.
3. main 브랜치에 PR 필수 및 `Release check (Node + WebKit)` 필수 상태 검사(최신 main과 동기화 요구), 직접 push 및 관리자 우회 금지 설정을 활성화. `github-pages` 환경은 main 브랜치만 허용. 해당 관리자 권한 및 설정은 승인 후 별개로 확인해야 함.
4. CI PR 병합 후 V110의 동일 docs를 검증하여 Pages 배포 경로 정상 확인. PR #48에는 기존 경전 편집분을 건드리지 않고 최신 main과 동기화하여 V111 검사 실행. 실패 시 병합·배포 보류. 성공 후 V111 병합/검증된 artifact 배포는 별도 승인 범위에 따라 수행.
5. `pull_request` 및 main `push`마다 전체 검사, 매일 19:17 KST와 수동 실행은 점검 전용(배포 없음). main push는 성공한 이전 push 배포의 SHA를 우선 사용하므로 실패했던 배포가 다음 업데이트의 유일한 기준이 되는 일을 피함. 초기에는 확인된 V110 main SHA를 기준으로 함. 작업 시각은 GitHub 스케줄러 지연 가능. 기존 08:00/16:00 증보 자동화는 그대로이며 이후 PR 검사를 기다리게 운영해야 함.

배포 job은 성공한 검사 job에만 의존하며 정확한 동일 workflow의 `docs/` artifact를 배포합니다. 검사/설치 실패, 취소 또는 타임아웃 시 배포 job은 실행하지 않습니다. 모의 검사 기록과 커밋 식별자를 14일간 보존합니다. GitHub Actions 설정/권한, 실제 실행 결과는 저장소 반영 후 확인해야 합니다. 실제 iPhone/iPad의 오프라인 캐시 정책, iOS 저장 공간 압박 및 PWA 운영체제 강제 종료 동작은 별도 실기기 검사 대상입니다.
