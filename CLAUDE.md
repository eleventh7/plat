# PLAT 공동 개발 가이드

레시피 작업을 시작할 때 [초보자용 레시피 작성 기준과 Claude 작업 지시서](RECIPE.md)를 먼저 읽으세요. 요리가 처음인 사람이 다른 레시피를 검색하지 않고 완성할 수 있도록 손질부터 양념과 익힘 확인까지 작성하고 언어별 본문을 검증하세요.

음식을 추가하거나 수정하기 전에 [재료 분류와 연결 규칙](INGREDIENTS.md)을 읽고 필수성 또는 특징성을 충족하는 재료를 주재료로 지정합니다. 빵과 피자의 밀가루는 반죽 재료로 지정합니다.

## 운영 DB 권한 없이 작업하기

- 먼저 최신 main 브랜치와 작업 트리 상태를 확인합니다. 별도 브랜치에서 작업하고 PR에 변경 목적, 대상 행, 테스트 결과를 남깁니다.
- 운영 D1은 `plat-db`, PC는 `api/foods.sqlite3`입니다. 둘은 별도 DB입니다. 운영 토큰, 사용자 DB 파일, .env 파일을 커밋하지 마세요.
- 데이터 변경은 `api/updates.sql` 끝에만 추가합니다. Worker의 버전 번호나 SQL 문장 수를 수정할 필요가 없습니다. 배포된 버전을 편집하면 기존 DB와 새 DB의 결과가 달라집니다.
- 버전 1은 초기 데이터입니다. 마지막 `-- version N`의 다음 정수를 사용하고 병합 직전에 main과 버전 및 음식 ID 충돌을 확인합니다. 버전 표시는 줄 맨 앞에 단독으로 쓰고 각 SQL 문장은 세미콜론으로 끝냅니다. UTF-8을 사용합니다.
- 아래 예시는 마지막 버전이 7일 때의 형식입니다. 실제 요청에 맞게 번호와 내용을 바꾸세요.

```sql
-- version 8
UPDATE food SET map_priority = 88 WHERE id = 3 AND name = '감자옹심이';
```

## SQL 검토

1. 기존 DB에도 필요한 스키마 변경은 새 버전으로 작성합니다. 초기 schema.sql과 seed.sql만 바꾸면 기존 DB에는 반영되지 않습니다.
2. D1이 버전별로 트랜잭션을 처리합니다. BEGIN, COMMIT, 트리거나 catalog_version 직접 변경은 사용하지 않습니다. SQL 한 문장이 실패하면 그 버전이 취소되고 후속 버전은 중단됩니다. 이미 적용한 이전 버전은 유지됩니다.
3. 운영에서 콘솔로 편집한 데이터가 있을 수 있습니다. UPDATE와 DELETE는 대상 조건을 검토하고 새 ID와 부모 키를 확인하세요. 테이블 초기화나 무조건 덮어쓰기를 피하세요.
4. 새 음식은 도시, 재료, 음식, food_category, food_ingredient 관계와 이미지 경로를 확인합니다. 사진은 web/public/images와 배포용 web/dist/images 양쪽에 포함합니다. 주재료만 기본 연결하며 빵·피자의 밀가루는 반죽 재료입니다.

## 테스트 및 배포

저장소 루트에서 Node.js 24로 실행합니다. 운영 DB 인증은 필요 없습니다.

```sh
node worker/migrations.test.mjs
node web/tests/interest.mjs
```

첫 테스트는 메모리 SQLite에 전체 이력을 적용하고 중복 요청과 실패 복구를 검증합니다. 실제 변경된 음식과 검색 결과도 로컬에서 확인합니다. Python 서버는 시작 시 로컬 DB에 미적용 버전을 반영하므로 개인 데이터가 있으면 복사본에서 테스트하세요. 웹 소스를 변경한 경우 web에서 npm ci와 npm run build를 실행하고 web/dist를 함께 커밋합니다.

main 배포 후 운영 사이트의 첫 음식 또는 순위 API 조회가 D1 업데이트를 실행합니다. PR 미리보기 URL은 자동 적용 대상에서 제외됩니다. 운영 API 주소에서 응답 헤더를 확인합니다.

```sh
curl -i https://plat.eleventhlucky.workers.dev/api/ranking
```

`X-Plat-Storage: d1`과 `X-Plat-Catalog-Version`의 예상 번호를 확인하고 실제 데이터도 조회하세요. failed이면 Worker 로그와 적용 이력을 확인하세요. 이미 적용한 SQL을 콘솔에서 다시 실행하지 마세요. 사이트 주소를 바꿀 때는 wrangler.jsonc의 PRODUCTION_HOST도 변경합니다.

다운로드용 python-web-download 브랜치의 plat-python-complete.zip은 별도 배포물입니다. 갱신할 때는 병합된 main에서 git archive로 만들고 최상위 폴더 plat-complete/를 유지합니다.
