# 플라 (PLAT) — 한국 음식 지도

남색 평면 지도 위에서 한국 음식을 찾고, 음식 카드를 누르면 연결된 음식과 재료를 보는 로컬 웹 프로젝트입니다. 현재 첫 버전은 한국 음식 8개를 예시로 제공합니다.

## 구성

- `web/`: TypeScript + Vite + D3. GeoJSON을 직접 그리는 지도와 음식 카드, 관계선.
- `web/public/data/`: 무료 Natural Earth 세계 지도(1:110m)와 한국 상세 윤곽(1:10m). API 키나 지도 서버가 필요하지 않습니다.
- `api/`: Python + FastAPI + SQLite. 음식·재료·지역·음식 관계 API.

## IntelliJ IDEA에서 로컬 실행

Python 3.12 이상과 Node.js 20 이상을 설치하고 저장소를 IntelliJ IDEA에서 엽니다. 아래 명령은 **프로젝트 최상위 폴더**의 Terminal에서 실행합니다. 터미널을 두 개 열어 각각 계속 켜 두세요.

**터미널 1 — 음식 API (Windows PowerShell)**

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r api/requirements.txt
.venv\Scripts\python -m uvicorn api.main:app --reload
```

macOS/Linux라면 `python3 -m venv .venv`, `.venv/bin/python -m pip install -r api/requirements.txt`, `.venv/bin/python -m uvicorn api.main:app --reload`을 사용합니다.

**터미널 2 — 웹 화면**

```bash
cd web
npm ci
npm run dev
```

브라우저에서 **http://localhost:5173**을 여세요. API 동작은 http://localhost:8000/docs 에서 확인할 수 있습니다. API 서버를 먼저 켜야 음식이 보입니다. 처음 실행하면 `api/foods.sqlite3`가 생성되고 예시 데이터가 들어갑니다. IntelliJ의 Python 플러그인이 없어도 Terminal에서 실행할 수 있습니다. 무료 지도에는 Google Cloud 계정이나 키가 필요하지 않습니다.

## 데이터 및 사진

지도 좌표는 **화면 표시 위치**이며 음식의 독점적 원산지라는 뜻은 아닙니다. 현재 음식 정보와 연결 관계는 화면 동작을 위한 예시입니다. `web/public/images/food-1.webp`부터 `food-8.webp`까지는 이 프로젝트를 위해 생성한 음식 이미지입니다. 기존 로컬 DB에도 실행 시 이 이미지 주소가 자동으로 연결됩니다. 실제 음식 사진이 필요한 경우 사용 권한을 확인한 뒤 DB의 `image_url`을 바꾸면 됩니다. 작은 WebP 이미지 8개의 합계는 약 165KB입니다.

지도 데이터: [Natural Earth](https://www.naturalearthdata.com/) 공개 도메인 자료. 세계 윤곽과 한국 윤곽은 [natural-earth-vector](https://github.com/nvkelso/natural-earth-vector)의 GeoJSON에서 필요한 속성과 좌표 정밀도만 줄인 것입니다.
