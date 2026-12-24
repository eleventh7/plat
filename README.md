# 플라 (PLAT) — 한국 음식 지도

남색 평면 지도 위에서 한국 음식을 찾고, 음식 카드를 누르면 연결된 음식과 재료를 보는 로컬 웹 프로젝트입니다. 현재 첫 버전은 한국 음식 8개를 예시로 제공합니다.

## 구성

- `web/`: TypeScript + Vite + D3. GeoJSON을 직접 그리는 지도와 음식 카드, 관계선.
- `web/public/data/`: 무료 Natural Earth 세계 지도(1:110m)와 한국 상세 윤곽(1:10m). API 키나 지도 서버가 필요하지 않습니다.
- `api/`: Python + FastAPI + SQLite. 음식·재료·지역·음식 관계 API.

## Python만으로 로컬 실행 (Windows / IntelliJ IDEA)

이 프로젝트는 빌드된 웹 화면과 지도 데이터가 `web/dist/`에 포함되어 있습니다.
Python 3.12 이상을 준비하면 Node.js나 npm 패키지 다운로드 없이 실행할 수 있습니다.

1. 압축을 풀고 `api`, `web`, `README.md`가 보이는 프로젝트 폴더를 IntelliJ에서 엽니다.
2. Terminal을 열어 현재 경로가 프로젝트 폴더인지 확인합니다.
3. 아래 명령을 순서대로 실행합니다.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r api\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn api.web_server:app --reload
```

이미 라이브러리가 설치된 .venv가 있다면 마지막 실행 명령만 사용하면 됩니다.
Python이 PATH에 없다면 IntelliJ SDK 설정에서 실제 python.exe 경로를 확인해 처음 명령을 `& "설치한 python.exe 전체 경로" -m venv .venv` 형태로 실행하세요.

브라우저에서 **http://localhost:8000** 을 열면 지도 화면이 표시됩니다.
API 문서는 http://localhost:8000/docs 입니다. 서버를 종료하려면 Terminal에서 Ctrl+C를 누릅니다.

macOS/Linux에서는 아래 명령을 사용합니다.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt
.venv/bin/python -m uvicorn api.web_server:app --reload
```

처음 실행하면 `api/foods.sqlite3`가 자동 생성되고 예시 데이터가 들어갑니다.

## 웹 소스 개발 및 빌드

웹 소스 변경 시에는 Node.js 20 이상이 설치된 개발 환경에서 다음 명령을 실행합니다.

```bash
cd web
npm ci
npm run build
```

빌드 결과는 `web/dist/`에 생성됩니다. Python 단독 실행을 위해 이 결과를 저장소에 포함합니다.
D3 및 관련 패키지 라이선스는 `web/dist/THIRD_PARTY_NOTICES.txt`에 포함되어 있습니다. 다음 빌드 후 배포 시 동일한 라이선스 고지를 함께 포함하세요.

Vite 개발 서버로 웹을 수정하려면 프로젝트 루트에서 API를 `python -m uvicorn api.main:app --reload`로 실행하고 별도의 터미널에서 `cd web`, `npm ci`, `npm run dev`를 실행합니다. Vite의 기본 주소는 http://localhost:5173 입니다.

## 데이터 및 사진

지도 좌표는 **화면 표시 위치**이며 음식의 독점적 원산지라는 뜻은 아닙니다. 현재 음식 정보와 연결 관계는 화면 동작을 위한 예시입니다. `web/public/images/food-1.webp`부터 `food-8.webp`까지는 이 프로젝트를 위해 생성한 음식 이미지입니다. 기존 로컬 DB에도 실행 시 이 이미지 주소가 자동으로 연결됩니다. 실제 음식 사진이 필요한 경우 사용 권한을 확인한 뒤 DB의 `image_url`을 바꾸면 됩니다. 작은 WebP 이미지 8개의 합계는 약 165KB입니다.

지도 데이터: [Natural Earth](https://www.naturalearthdata.com/) 공개 도메인 자료. 세계 윤곽과 한국 윤곽은 [natural-earth-vector](https://github.com/nvkelso/natural-earth-vector)의 GeoJSON에서 필요한 속성과 좌표 정밀도만 줄인 것입니다.
