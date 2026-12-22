# 플라 (PLAT) — 한국 음식 지도

대한민국의 음식을 지도 위에서 찾고, 음식을 누르면 관련 음식으로 이동하는 웹 프로젝트입니다. 첫 버전의 데이터는 한국 음식으로만 제한합니다.

## 구성

- `web/`: TypeScript + Vite + Google Maps JavaScript API. 지도 위 음식 카드와 상세 레이어.
- `api/`: Python + FastAPI + SQLite. 음식·재료·지역·음식 관계 API.

## 로컬 실행

Python 3.12+와 Node.js가 필요합니다.

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r api/requirements.txt
uvicorn api.main:app --reload
```

다른 터미널에서:

```bash
cd web
cp .env.example .env.local
# .env.local에 본인의 Google Maps JavaScript API 키와 지도 ID 설정
npm install
npm run dev
```

`http://localhost:5173`에서 웹 화면을 엽니다. API는 `http://localhost:8000/docs`에서 확인할 수 있습니다. 지도 키가 없어도 API와 음식 데이터는 로컬에서 실행됩니다. 키와 `.env.local`, 데이터베이스 파일은 Git에 올라가지 않습니다.

구글 지도 사용에는 프로젝트 결제 설정 및 제한된 API 키가 필요합니다. 개발용 `DEMO_MAP_ID`는 실제 서비스용 지도 ID가 아닙니다. 남색 배경과 흰 땅 스타일은 Google Cloud의 Map Styles에서 설정해 발급받은 지도 ID를 `VITE_GOOGLE_MAP_ID`에 넣습니다.

## 데이터 원칙

`place`의 좌표는 지도의 **표시 위치**입니다. 음식의 원산지나 특정 도시의 독점적 전통이라는 주장이 아닙니다. 처음 넣은 음식 및 관계는 화면 동작을 위한 예시 자료이며, 공개 전에 음식별 출처·사진 사용 권한·지역 표현을 확인해야 합니다. 사진 파일은 아직 포함하지 않았습니다. 음식 사진을 추가할 때는 작은 썸네일을 쓰고 현재 보이는 음식만 전송합니다.

## 다음 단계

한국 음식 데이터와 출처 확인 → 사용 허가된 음식 사진 → 카드/연결선 레이아웃 → 레시피 데이터와 레이어 → 배포 비용 확인.
