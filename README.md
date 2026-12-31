# 플라 (PLAT) — 세계 음식 지도

> 오늘은 무엇을 먹을까.<br>
> 그 작은 고민이 설레는 여행이 되도록.
>
> **PLAT · 음식이라는 작은 힐링을 위해.**

한국 16개, 튀르키예·중국·일본 각 12개, 이탈리아·베트남·캐나다 각 4개, 프랑스 5개로 총 69개 음식이 있습니다. 튀르키예는 터키로도 검색할 수 있습니다. 음식 25~60번의 이미지는 AI로 생성했습니다. 지도 좌표는 대표 지역을 나타냅니다.

[음식별 주재료·부재료 선정 기준과 연결 규칙](INGREDIENTS.md)

[초보자용 레시피 작성 기준과 Claude 작업 지시서](RECIPE.md)

## 구성

- `web/`: TypeScript + Vite + D3. GeoJSON을 직접 그리는 지도와 음식 카드, 관계선.
- `web/public/data/`: 무료 Natural Earth 세계 지도(1:110m), 한국 상세 윤곽(1:10m), 확대했을 때 쓰는 세계 상세 윤곽(1:10m). API 키나 지도 서버가 필요하지 않습니다.
- `api/`: Python + FastAPI + SQLite. 음식·재료·지역·음식 관계 API.

## 1. 처음 시작하기 — Windows + IntelliJ IDEA

이 문서는 Windows PC에 플라를 처음 받아 실행하는 사람을 위한 안내입니다. **지도 화면을 실행하는 데 필요한 환경은 Python 3.12 이상과 Python 라이브러리(FastAPI, Uvicorn)입니다.** 웹 화면은 미리 빌드되어 포함되어 있으므로 Node.js, npm, Docker, Java SDK, Google 지도 API 키 없이 실행할 수 있습니다. TypeScript 소스를 직접 수정하고 빌드할 때는 [웹 개발 환경 설정](#8-웹-개발-환경-설정-선택)을 따릅니다.

회사 PC에서는 승인된 설치 경로와 사내 패키지 저장소를 사용하세요. 최초 Python 및 라이브러리 설치 시에는 다운로드 가능한 네트워크가 필요합니다.

### 1-1. 전체 소스 다운로드

1. [전체 소스 ZIP 다운로드 페이지](https://github.com/eleventh7/plat/blob/python-web-download/plat-python-complete.zip)를 엽니다.
2. 파일 위의 **Download raw file** (다운로드 아이콘)을 눌러 `plat-python-complete.zip`을 받습니다. 또는 [GitHub main 저장소](https://github.com/eleventh7/plat)에서 **Code → Download ZIP**을 선택합니다.
3. ZIP을 전체 압축 해제합니다. IntelliJ의 **File → Open**에서 `plat-complete` 폴더(또는 GitHub main을 내려받았다면 `plat-main` 폴더)를 선택합니다.
4. Project 창에서 다음 파일들이 같은 프로젝트 폴더 안에 있는지 확인합니다.

| 폴더·파일 | 용도 |
| --- | --- |
| `api/main.py` | 음식 API와 SQLite 초기화 |
| `api/requirements.txt` | 설치할 Python 라이브러리 목록 |
| `api/web_server.py` | API와 빌드된 웹 화면을 한 서버에서 실행 |
| `api/schema.sql` | DB 테이블 정의 |
| `web/src/main.ts` | 웹 화면 원본 소스 |
| `web/dist/index.html` | 실행 가능한 빌드 결과 |
| `web/dist/data/`, `web/dist/images/` | 지도 데이터 및 음식 이미지 |
| `README.md` | 이 실행 안내서 |

`.venv`는 내려받은 ZIP에 포함되지 않으며 각 PC에서 생성합니다. 이전에 받은 `plat-python-web.zip`은 일부 파일만 들어 있는 추가용 패키지입니다. **처음 받는 사람은 전체 소스 ZIP을 사용하세요.**

### 1-2. IntelliJ Terminal에서 PowerShell 열기

IntelliJ 하단의 **Terminal**을 클릭합니다. 입력 프롬프트가 `PS C:\…>` 형태면 PowerShell입니다. CMD가 열려 있다면 `powershell`을 입력해 전환합니다. 이 문서의 PowerShell 명령어는 코드 블록 안의 명령만 한 줄씩 입력하고 이전 명령의 실행 결과를 확인하며 진행하세요.

아래 명령어로 프로젝트 위치를 확인합니다.

```powershell
Get-Location
Test-Path .\api\main.py
Test-Path .\api\requirements.txt
Test-Path .\api\web_server.py
Test-Path .\web\dist\index.html
```

네 개의 결과가 모두 **True**여야 합니다. 하나라도 False라면 `File → Open`에서 실제 프로젝트 폴더를 다시 열거나, Terminal에서 `cd "프로젝트 폴더의 실제 전체 경로"`로 이동합니다. 이전 프로젝트의 Terminal 탭이 남아 있을 수 있으므로 `Get-Location` 결과를 먼저 확인하세요.

## 2. Python 설치 및 IntelliJ SDK 설정

### 2-1. 이미 Python이 설치되어 있는지 확인

프로젝트 Terminal에서 실행합니다.

```powershell
python --version
```

`Python 3.12.x`, `Python 3.13.x`, `Python 3.14.x` 등 3.12 이상이 나오면 3단계로 이동합니다. `py --version`이 실패하더라도 `python --version`이 정상이라면 그대로 진행할 수 있습니다.

`Python was not found` 또는 cmdlet을 찾을 수 없다는 오류가 나면 아래 설치 경로를 확인합니다.

### 2-2. Python 설치 방법 A — IntelliJ에서 설정

1. IntelliJ에서 `Ctrl + Alt + S` → **Plugins** → **Marketplace**에 들어갑니다.
2. JetBrains의 Python 플러그인을 찾아 설치하고 IDE를 재시작합니다. 설치 확인은 Plugins → Installed에서 합니다.
3. `Ctrl + Alt + Shift + S` → **Project Structure → SDKs**에서 `+`를 누릅니다.
4. **Add Python SDK** (버전에 따라 Add Python SDK from disk)를 선택하면 **Add Python Interpreter** 창이 열립니다.
5. 로컬 Python 인터프리터 또는 Virtualenv를 선택합니다. Base interpreter, Python version 목록에서 설치된 Python 3.12 이상을 고릅니다. 다운로드 옵션이 표시되는 IntelliJ 버전에서는 Python을 다운로드해 설치할 수도 있습니다.
6. 실제 `python.exe`를 선택하고 Apply, OK를 누릅니다. SDK에서 표시되는 실행 파일 경로를 확인해 두세요.

플러그인은 IntelliJ의 편집·디버깅 지원 기능입니다. Python 코드를 실행하려면 실제 인터프리터가 준비되어 있어야 합니다. IDE 버전에 따라 메뉴 이름과 다운로드 옵션이 조금씩 다를 수 있습니다. 참고: [JetBrains Python SDK 공식 안내](https://www.jetbrains.com/help/idea/configuring-python-sdk.html), [Python 프로젝트 설정](https://www.jetbrains.com/help/idea/creating-empty-python-project.html).

### 2-3. Python 설치 방법 B — 공식 설치 프로그램

IntelliJ에서 다운로드 옵션이 보이지 않으면 회사에서 허용한 소프트웨어 설치 경로 또는 [Python Windows 공식 다운로드](https://www.python.org/downloads/windows/)에서 Python 3.12 이상을 설치합니다. 설치 화면에 **Add Python to PATH** 옵션이 있다면 선택합니다. 설치 후 IntelliJ를 완전히 종료했다가 다시 열고 `python --version`을 확인합니다.

터미널에서 실행하는 방식이라면 Python 플러그인은 선택 사항입니다. Python 실행 파일과 라이브러리가 정상적으로 준비되면 됩니다.

### 2-4. Python을 설치했는데 Terminal에서 찾지 못할 때 (PATH)

SDK를 설정해도 Windows 환경 변수 PATH에 Python 폴더가 자동으로 등록되지 않을 수 있습니다.

```powershell
where.exe python
```

`Microsoft\WindowsApps\python.exe`만 보이면 Windows 실행 별칭이 선택된 상태일 수 있습니다. IntelliJ **Project Structure → SDKs → Python SDK**에서 실제 `python.exe` 전체 경로를 복사하고 PowerShell에서 직접 실행해 보세요.

```powershell
& "실제 python.exe 전체 경로" --version
```

따옴표 안을 본인의 실제 경로로 바꿉니다. 앞의 `&`는 PowerShell에서 실행 파일을 호출하는 기호입니다. 예를 들어 Python 3.14가 일반 사용자 설치 경로에 설치되었다면 아래처럼 확인할 수 있습니다.

```powershell
Test-Path "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe"
```

True일 때만 다음 명령을 사용합니다. 설치 버전과 폴더명이 다르면 실제 경로를 사용합니다.

```powershell
& "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe" --version
```

이 명령으로 버전이 나오면 Python 설치는 완료된 상태입니다. 전역 PATH 변경 없이도 3단계에서 가상환경을 생성할 수 있습니다.

현재 Terminal에서 `python` 명령을 짧게 사용하려면 실제 Python **폴더 경로**를 PATH 맨 앞에 추가합니다. 위 예시 경로가 실제 설치 경로인 경우:

```powershell
$env:Path = "$env:LOCALAPPDATA\Programs\Python\Python314;$env:Path"
python --version
```

이 설정은 현재 Terminal에 적용됩니다. 계속 사용할 환경 변수를 등록하려면 Windows의 **계정의 환경 변수 편집 → 사용자 변수 → Path → 편집**에서 실제 Python 설치 폴더를 추가하고 `Microsoft\WindowsApps`보다 위로 이동합니다. `python.exe` 파일 자체가 아니라 파일을 담은 폴더를 추가하며 여러 폴더의 구분자는 세미콜론(`;`)입니다. IDE를 완전히 종료 후 재실행합니다. 회사 정책상 변경이 제한되거나 반영되지 않으면 실제 실행 파일 경로를 사용하여 다음 단계로 진행할 수 있습니다.

## 3. 가상환경 생성 및 라이브러리 설치

**2단계에서 Python 버전을 확인했고, 현재 프로젝트 위치가 정확한 상태에서** 실행합니다.

### 3-1. 프로젝트용 가상환경 만들기

```powershell
python -m venv .venv
```

PATH를 잡지 못했다면 첫 줄 대신 실제 인터프리터 경로를 사용합니다. 아래는 Python 3.14가 일반 사용자 위치에 설치된 예시입니다.

```powershell
& "$env:LOCALAPPDATA\Programs\Python\Python314\python.exe" -m venv .venv
```

이미 현재 프로젝트에 정상적인 `.venv`가 있다면 다시 만들 필요가 없습니다. 아래 두 명령으로 확인합니다.

```powershell
Test-Path .\.venv\Scripts\python.exe
.\.venv\Scripts\python.exe --version
```

첫 결과가 True이고 Python 버전이 표시되어야 합니다. 가상환경을 activate하지 않아도 아래 설명처럼 가상환경의 실행 파일을 직접 호출할 수 있습니다.

### 3-2. Python 패키지 설치

```powershell
.\.venv\Scripts\python.exe -m pip install -r api\requirements.txt
```

Python 패키지 다운로드가 끝날 때까지 기다립니다. `Successfully installed` 또는 `Requirement already satisfied`가 표시되면 정상입니다. 등록된 패키지도 확인합니다.

```powershell
.\.venv\Scripts\python.exe -m pip show fastapi uvicorn
```

두 패키지의 이름과 버전, 설치 위치가 출력되어야 합니다. 네트워크 오류가 나오면 메시지를 기록하고 승인된 사내 PyPI 접속 방법을 확인하세요.

## 4. 플라 실행 및 정상 동작 확인

같은 프로젝트 Terminal에서 다음 명령을 실행합니다.

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.web_server:app --reload
```

`Application startup complete.`와 `Uvicorn running on http://127.0.0.1:8000` 로그가 나오면 서버가 실행 중입니다. 커서가 깜빡이고 Terminal에 새 명령을 입력하기 어려운 것은 정상입니다. 서버를 켜 둔 채 PC 브라우저에서 아래 주소를 엽니다.

| 주소 | 확인할 내용 |
| --- | --- |
| http://localhost:8000 | 플라 지도 화면, 음식 목록 12개 (지도에는 12개가 카드 또는 묶음 배지로 표시) |
| http://localhost:8000/api/foods | 음식 데이터 JSON |
| http://localhost:8000/docs | FastAPI API 문서 |

처음 접속하면 지도와 음식 목록, 현재 확대율에 맞는 음식 마커가 보여야 합니다. 재료 검색창에 감자를 입력해 검색하고, 감자수제비를 클릭해 재료 정보와 연관 음식 4개, 그리고 지도에서 연관 음식 4개로 이어지는 관계선이 나타나는지 확인합니다. 최초 서버 실행 시 `api/foods.sqlite3`가 자동 생성되고 예시 데이터가 들어갑니다. `localhost` 주소는 서버를 실행한 회사 PC 브라우저에서 열어야 합니다.

추가 명령이 필요할 때는 Terminal 탭 옆의 `+`로 새 Terminal을 엽니다. 서버 종료는 서버가 실행 중인 Terminal에서 Ctrl+C를 누릅니다. 다음 날 같은 폴더를 다시 열 때는 라이브러리가 설치된 기존 `.venv`를 사용하여 4단계의 실행 명령만 입력하면 됩니다.

## 5. 자주 발생하는 오류 해결

항상 프로젝트 폴더 위치와 실제 실행 중인 Python을 먼저 확인합니다. 다음 표에서 실제 에러와 같은 행부터 확인하세요.

| 증상 또는 오류 | 확인 및 해결 방법 |
| --- | --- |
| `Python was not found`, `py` 또는 `python`을 찾을 수 없음 | [2-4 PATH](#2-4-python을-설치했는데-terminal에서-찾지-못할-때-path) 참고. 실제 `python.exe`를 직접 실행하여 확인 |
| `Cannot connect to the Docker daemon`, `Docker2` | IntelliJ의 Docker 실행 설정이 선택된 상태일 수 있습니다. 해당 설정 창을 닫고 4단계의 PowerShell 명령으로 실행 |
| `No module named uvicorn` / `No module named fastapi` | Terminal의 `Get-Location`으로 프로젝트 위치 확인. 3-2의 설치 명령을 현재 프로젝트의 `.venv` Python으로 실행 |
| `No module named pip` | 현재 `.venv`가 올바른지 확인 후 필요하면 `.\.venv\Scripts\python.exe -m ensurepip --upgrade` 실행 |
| `Could not open requirements file` | `Test-Path .\api\requirements.txt`가 True인지 확인. 1-2 단계의 프로젝트 위치 확인 |
| `No module named api` / `Could not import module 'api.web_server'` | `api/main.py`, `api/web_server.py`가 같은 프로젝트 루트 밑에 있는지 확인하고 4단계에서 재실행 |
| `Directory ... web/dist does not exist` | 빌드 결과가 누락된 상태입니다. 전체 소스 ZIP을 받아 `web/dist/index.html`이 있는지 확인 |
| 브라우저에 `{"detail":"Not Found"}` 표시 | `api.main:app`으로 실행 중일 수 있습니다. 서버를 Ctrl+C로 종료하고 `api.web_server:app`으로 실행 |
| 포트 이미 사용 중, `Address already in use`, `WinError 10048` | 이전 서버가 켜져 있다면 종료합니다. 다른 서비스가 8000 포트를 사용하면 실행 명령 끝에 `--port 8001`을 붙이고 http://localhost:8001 접속 |
| `ECONNRESET`, npm 다운로드 실패 | Python 단독 실행 모드는 미리 빌드된 웹 파일을 사용하므로 4단계로 진행합니다. 웹 개발에 필요한 npm 다운로드는 사내 승인된 네트워크·저장소를 확인 |
| `Analyzing project to enable smart features`, `Scanning files` | 새 SDK와 프로젝트를 IntelliJ가 인덱싱하는 과정입니다. 분석 중에도 Terminal 명령 실행 가능 |
| 브라우저가 연결되지 않음 | 서버 로그에서 startup complete 확인. 서버 Terminal을 열어 둔 상태에서 http://127.0.0.1:8000 접속 |
| Swagger 문서만 빈 화면 | 회사 네트워크에서 외부 문서 리소스가 차단될 수 있습니다. http://localhost:8000/api/foods 에서 API의 실제 JSON 응답 확인 |

## 6. 휴대폰 GPT로 문제 해결하기

회사 PC에서 GPT를 열기 어려운 경우 본인 휴대폰의 ChatGPT에서 아래 내용을 참조하여 질문할 수 있습니다. 저장소는 공개되어 있어 휴대폰에서 README 링크를 열 수도 있습니다.

**첫 질문 예시** (아래를 복사하여 현재 상황에 맞게 수정):

```text
나는 Windows 회사 PC에서 IntelliJ IDEA와 PowerShell을 사용하고 있어.
PLAT(플라) 프로젝트를 Python 단독 실행 방식으로 처음 설정 중이야.
README: https://github.com/eleventh7/plat/blob/main/README.md

위 README의 설치 안내를 참고해서 한 단계씩 도와줘.
현재 내가 실행한 명령이나 IntelliJ 메뉴를 말하면 다음 명령 하나씩 알려줘.
회사 네트워크에서는 npm 연결이 실패할 수도 있어.
빌드된 web/dist가 들어 있으니 Python으로 api.web_server:app을 실행할 거야.

현재 단계:
실행한 명령:
표시된 오류 메시지:
```

GPT가 문제 원인을 확인하기 위해 물을 수 있는 정보:

- 현재 Terminal의 `Get-Location` 결과
- `python --version` 및 `where.exe python` 결과
- 1-2 단계의 네 가지 Test-Path 결과
- `.\.venv\Scripts\python.exe --version` 결과
- 오류가 발생한 명령과 정확한 첫 오류 문구

오류 화면을 설명하거나 필요한 부분만 입력해 주세요. 회사 내부 시스템, 비밀번호, 토큰, 개인 정보 등 이 프로젝트에 필요하지 않은 내용은 공유하지 않습니다. README를 열 수 없는 경우 해당 단계의 안내문을 휴대폰에서 직접 확인하거나 필요한 부분을 GPT에 붙여넣으면 됩니다.

## 7. macOS / Linux에서 실행

Python 3.12 이상과 소스 전체를 준비하고 프로젝트 루트 Terminal에서 실행합니다.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r api/requirements.txt
.venv/bin/python -m uvicorn api.web_server:app --reload
```

브라우저에서 http://localhost:8000 을 엽니다.

## 8. 웹 개발 환경 설정 (선택)

이 단계는 웹 원본 TypeScript/CSS를 수정하고 Vite로 다시 빌드할 개발자를 위한 것입니다. Python 단독 실행으로 플라를 확인하는 경우 4단계까지 마치면 됩니다.

### 8-1. Node.js 설치 및 IntelliJ 설정

Node.js 20 이상을 준비합니다. IntelliJ의 Settings → Languages & Frameworks → JavaScript Runtime에서 Preferred runtime은 Node.js로 선택하고 실제 `node.exe` 경로를 설정합니다. 실행 환경 추가 창의 Add Local은 이미 설치된 Node.js를 선택하는 메뉴입니다. 설치가 필요하면 회사 승인 설치 경로 또는 [Node.js 공식 다운로드](https://nodejs.org/en/download)를 사용합니다. IntelliJ 버전에 따라 새 Node.js/Vite 프로젝트 생성 화면에서 Node.js를 다운로드할 수도 있습니다. 참고: [JetBrains Node.js 공식 안내](https://www.jetbrains.com/help/idea/developing-node-js-applications.html).

Terminal에서 실행 파일 경로가 검색되는지 확인합니다.

```powershell
node --version
npm.cmd --version
```

IDE에서 runtime을 선택했는데 Terminal에서 인식되지 않으면 Node.js 설치 폴더를 사용자 PATH에 추가하거나 현재 Terminal의 PATH에 추가합니다. npm.cmd와 node.exe가 들어 있는 실제 폴더를 사용하세요.

### 8-2. 개발 서버 실행

프로젝트 루트의 터미널 1에서 API를 실행합니다.

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload
```

Terminal 탭 옆 `+`를 눌러 루트의 터미널 2를 열고 아래를 실행합니다.

```powershell
cd web
npm.cmd ci
npm.cmd run dev
```

브라우저에서 http://localhost:5173 을 엽니다. Vite가 /api 요청을 8000번 포트로 전달합니다.

### 8-3. 웹 화면 다시 빌드

`web` 폴더에서 실행합니다.

```powershell
npm.cmd run build
```

빌드 결과는 `web/dist/`에 생성됩니다. 이후 Python 단독 실행 방식으로 화면을 제공할 수 있습니다. `web/dist/`는 Python 단독 실행용으로 저장소에 포함되어 있습니다. D3 및 관련 패키지의 라이선스 고지는 `web/dist/THIRD_PARTY_NOTICES.txt`에 포함되어 있으며 Vite 빌드가 dist를 다시 생성할 때 고지 파일도 복원하거나 최신 의존성에 맞게 갱신해야 합니다.

### 언어 설정

찾기 옆에서 한국어, 영어, 일본어, 중국어 간체, 프랑스어를 선택할 수 있습니다. 자동 모드는 브라우저의 선호 언어 중 첫 지원 언어를 사용하며 지원 언어가 없으면 영어를 사용합니다. 직접 선택한 언어는 브라우저에 저장됩니다. 메뉴, 지명, 음식명, 재료명, 분류는 `web/src/messages.json`에서 한국어 키에 영어, 일본어, 중국어 간체, 프랑스어 순으로 대응합니다. 영어와 프랑스어 모드에서는 설명, 분량, 조리 순서를 선택한 언어로 표시합니다. 다른 언어에서는 본문이 한국어로 표시됩니다. 새 레시피는 `recipe_translation`과 `recipe_step_translation`에도 영어와 프랑스어 번역을 등록하고 원문과 단계 번호를 맞춰 주세요.

### 검색, 빠른 찾기, 초기화, 현재 위치

- **검색**은 띄어쓰기를 구분하지 않습니다. `김치 찌개`로 김치찌개를 찾고, `소고기 감자`처럼 여러 단어를 쓰면 모든 단어에 해당하는 음식을 찾습니다. 입력한 문구 전체와 일치하는 음식이 먼저 나옵니다. 조건은 [음식 조회 SQL](api/queries/foods.sql) 하나를 로컬과 D1에서 공유합니다.
- **빠른 찾기**는 검색창 아래 한 줄입니다. 음식이 3개 이상인 종류(`구이`와 `구이류`는 하나로 묶음)가 나옵니다. 나라는 지도의 `대한민국 16` 같은 이름을 누르거나 검색해서 고릅니다. 종류와 나라를 함께 고를 수 있고, 검색 결과 안에서도 좁힐 수 있습니다. 다시 누르면 해제됩니다. 모바일에서 음식 설명을 여는 동안에는 숨깁니다.
- 결과가 바뀌면 지도가 결과 위치로 이동합니다.
- 패널이 닫혀 있으면 왼쪽 아래 칩에 `감자 · 9개`처럼 지금 보고 있는 결과나 선택한 음식을 표시합니다. 칩을 누르면 패널이 열리고, ×를 누르면 음식에서 검색 결과로, 검색 결과에서 전체 음식으로 돌아갑니다.
- 패널이 열려 있을 때는 지도 조작 영역의 **초기화**로 검색과 선택, 연결선을 한 번에 해제하고 패널을 닫습니다. 보고 있던 지도 위치와 배율, 관심도와 즐겨찾기는 유지됩니다. 네 모서리 아이콘은 현재 결과에 지도를 맞춥니다.
- 과녁 모양의 **현재 위치** 버튼은 누를 때만 브라우저에 위치를 요청하고, 지도를 그곳으로 옮겨(최소 20배) 파란 점을 표시합니다. 선택한 음식과 검색은 유지됩니다. 위치는 페이지 메모리에만 있고 서버로 보내거나 저장하지 않습니다. 권한을 거부하면 안내를 7초 동안 표시합니다. HTTPS나 `localhost` 주소에서만 동작합니다.

모바일 패널은 위쪽 손잡이를 끌거나 눌러서 절반과 전체 크기로 바꿉니다. 아래로 끌면 닫힙니다. 화면이 낮아 설명이 다 보이지 않으면 **레시피 보기** 버튼이 패널 아래쪽에 붙어 있습니다. 지도 조작 버튼은 검색창에 닿을 만큼 자리가 좁으면 두 줄로 나뉩니다.

### 레시피

음식 설명에서 **레시피 보기**를 누르면 준비 재료와 모든 조리 단계가 한 번에 열립니다. 닫기 또는 Esc로 음식 설명에 돌아갑니다. 폭 720px 이하 또는 높이 600px 이하에서는 전체 화면을 사용합니다.

기본 레시피는 2인분 가정식 예시입니다. 시판 재료와 익힌 해산물을 활용하는 변형이 포함됩니다. DB의 기본 레시피 ID는 `11000 + food_id`입니다. `recipe_step.step_no` 0에는 분량을 포함한 준비 재료를, 1부터는 조리 순서를 저장합니다. [레시피 조회 SQL](api/queries/recipe.sql)을 로컬과 D1에서 공유합니다.

단계 사진은 `recipe_step_image`에 레시피 ID, 단계 번호, 이미지 주소, 출처 이름과 주소로 저장합니다. 사진이 있는 단계에만 본문 아래에 출처와 함께 표시합니다. 단계 본문과 재료나 상태가 어긋나는 사진은 연결하지 않습니다.

## 9. 지도 음식 표시 정책 (줌 및 우선순위)

지도는 최대 300배로 확대할 수 있습니다. 가장 많이 축소한 배율은 음식이 있는 모든 나라가 패널 옆에 들어오도록 화면 폭에 맞춰 0.25~1.2배 사이에서 정합니다. 5.25배를 넘게 처음 확대할 때 상세 윤곽(`world-detail.geojson`)을 내려받아 10배부터 기본 윤곽 대신 표시하며, 내려받지 못하면 기본 윤곽을 계속 씁니다. 여러 나라가 한 화면에 들어오지 않을 때 지도 맞추기는 선택한 음식이나 우선순위가 높은 대표 음식을 기준으로 먼 곳부터 제외합니다. 첫 화면은 0.8배보다 더 축소하지 않으므로 좁은 화면에서는 캐나다가 빠질 수 있습니다.

| 줌 배율 | 사진 크기 | 모양 |
| --- | --- | --- |
| 1 → 5 | 36 → 40px | 원형 사진 |
| 5 → 12 | 40 → 42px | 원형 사진 |
| 12 → 22 | 42 → 56px | 원형 사진 |
| 22 → 32 | 56 → 72px | 사진·이름 카드 |
| 32 → 45 | 72 → 96px | 카드 |
| 45 → 60 | 96 → 128px | 카드 |
| 60 이상 | 128px | 카드 |

표의 배율 사이에서는 크기가 끊기지 않고 이어서 변합니다(`map-layout.ts`의 `SIZES`).

**확대·축소와 이동.** 휠은 포인터, 핀치는 손가락, 버튼은 가려지지 않은 영역의 중심을 기준으로 확대합니다. 휠은 목표 배율까지 부드럽게 따라가고, 버튼을 연달아 누르면 누른 만큼 배율이 더해집니다. 한 화면보다 먼 음식으로 갈 때는 축소했다가 이동한 뒤 다시 확대합니다. 가까운 음식으로 갈 때는 중간에 축소하지 않습니다. 기기에서 "동작 줄이기"를 켜면 애니메이션 없이 바로 이동합니다.

**마커 유지.** 지도를 움직이는 동안 마커 요소를 새로 만들지 않고 계속 사용합니다. 터치가 시작된 요소를 지우면 브라우저가 그 터치를 끊어 핀치가 멈추기 때문입니다. 마커는 가능한 한 같은 자리를 지키고, 옮겨야 하면 미끄러지듯 이동합니다. 배치 계산이 오래 걸리는 기기에서는 계산 횟수만 줄이고 마커는 매 프레임 지도를 따라갑니다.

**지명.** 음식이 있는 도시는 12배부터, 그 밖의 주요 도시는 `web/src/places.ts`에 적힌 배율부터 이름을 표시합니다. 사진·배지·버튼과 겹치면 숨깁니다. 12배 이상에서는 화면 중심이 어디인지 "이탈리아 · 로마 부근"처럼 로고(모바일은 검색창) 아래에 표시합니다. 새 음식의 도시는 자동으로 추가됩니다.

카드 높이는 위 표의 크기이고, 이름이 한 줄에 다 보이도록 필요한 만큼 가로로 넓어집니다.

**배치 순서.** 선택한 음식을 가장 먼저, 나머지는 우선순위 내림차순(동일하면 ID 오름차순)으로 놓습니다. 이미 놓인 마커와 8px 여유를 포함해 겹치거나, 검색창·패널·버튼 같은 화면 UI와 겹치면 그 자리에는 놓지 않습니다. 32배 이상에서는 자리가 막힌 음식을 실제 좌표 주변으로 분산하고 가는 선으로 좌표와 연결합니다. 마커 면적은 뷰포트의 15% 이내, 개수는 줌에 따라 최대 12~48개로 제한합니다.

**묶음 배지.** 아래 이유로 자기 마커를 얻지 못한 음식은 숨기지 않고 묶음 배지에 들어갑니다.

- 현재 줌이 그 음식의 `map_min_zoom`보다 낮음
- 다른 마커나 화면 UI와 겹쳐 놓을 자리가 없음
- 면적·개수 제한을 넘음

이미 놓인 마커가 그 좌표를 덮고 있으면 그 마커 모서리에 `+N` 칩으로 붙고, 아니면 화면상 48px 이내의 음식끼리 모여 `서울 4`처럼 "장소 이름 + 개수" 배지가 됩니다. 한 도시면 도시 이름, 여러 도시면 국가 이름을 씁니다. 배지를 누르면 그 위치로 확대되고(최소 32배, 그리고 묶인 음식들의 `map_min_zoom` 이상), 같은 좌표의 음식 12개 이하는 좌표 주변으로 펼쳐집니다. 펼친 상태는 다시 충분히 축소하거나 한국 전체 보기를 누르면 닫힙니다. 한 좌표에 12개가 넘게 모여 있으면 지도에 펼치는 대신 패널 목록으로 보여 줍니다. 여러 장소가 묶인 배지는 장소들이 화면에 갈라져 보일 때까지 확대합니다.

따라서 `map_min_zoom`은 "이 줌부터 지도에 나타난다"가 아니라 **"이 줌부터 자기 마커를 갖는다"**는 뜻입니다. 그보다 낮은 줌에서는 묶음 배지의 개수에 포함됩니다.

검색 결과가 24개 이하면 모두 자기 마커로 펼치고, 그보다 많으면 일반 규칙대로 배지로 묶습니다. 펼칠 자리가 전혀 없는 음식은 겹쳐 놓지 않고 `+N` 칩에 넣습니다. 음식을 선택했을 때는 연결된 음식을 모두 마커로 유지합니다.

**나라별 대표 음식.** 여러 나라의 결과를 12배 미만으로 볼 때는 각 나라에서 현재 대표 점수가 가장 높은 음식 1개를 표시합니다. 동점이면 ID가 작은 음식이 우선입니다. 선택한 음식은 별도로 유지하고 나머지 후보 중 대표를 뽑습니다. 숨긴 음식의 연결선도 숨깁니다. 사진 아래에는 `대한민국 16`처럼 나라 이름과 음식 수를 표시하고, 누르면 그 나라 음식만 봅니다. 목록에는 전체 결과를 유지하며, 12배 이상 확대하거나 한 나라만 보거나 음식을 선택하면 대표 개수 제한을 해제합니다.

**음식 연결.** 음식을 선택하면 연결된 음식이 모두 보이도록 최대 45배 안에서 지도를 맞춥니다. 연결된 음식이 없으면 그 음식을 중앙에 놓고 45배까지 확대하며, 이미 45배 이상이면 배율을 유지합니다. 원형 사진 아래에는 자리가 충분할 때 음식 이름을 표시합니다. 음식을 선택하면 검색 조건과 무관하게 전체 음식에서 두 음식 모두에서 주재료인 공통 재료(`food_ingredient`)는 주황 실선, 공통 카테고리(`food_category`)는 초록 점선으로 표시합니다. 둘 다 겹치면 두 선을 겹쳐 그립니다. 감자 검색 후 감자 된장찌개를 선택하면 김치찌개가 초록 점선으로 연결됩니다. 버터처럼 부재료인 경우 해당 재료 이름을 정확히 검색하고 음식을 선택했을 때만 그 재료로 추가 연결합니다. 부재료는 관심 점수에 반영하지 않습니다. 선택한 음식은 60px 이상으로 표시하고, 나머지는 같은 줌에서 크기가 같습니다.

**화면 크기 변경.** 창 크기를 바꾸거나 기기를 돌려도 보고 있던 지도 중심(가려지지 않는 영역의 중심 기준), 확대율, 선택 상태를 유지합니다.

음식별 설정은 SQLite food 테이블에 저장되며 /api/foods 및 /api/foods/{food_id} 응답에서 확인할 수 있습니다. 이전 DB에서는 서버 시작 시 누락된 표시 설정 컬럼을 자동 추가하고 기존 음식 정보와 설정값을 보존합니다.

| 컬럼 | 의미 | 범위 / 신규 음식 기본값 |
| --- | --- | --- |
| map_priority | 높을수록 먼저 표시 | 0~100 / 50 |
| map_min_zoom | 자기 마커를 갖기 시작하는 최소 줌 배율 (그 아래에서는 묶음 배지에 포함) | 1~80 / 18 |
| map_max_size | 기존 호환용 값(화면에 미적용) | 48~128 / 96 |
| map_icon | 사진이 없는 음식의 대체 아이콘 | 기본 🍽️ |

사진이 없는 음식에만 이모지를 사용합니다.

| 음식 | 우선순위 | 최소 줌 | 최대 크기 | 이모지 |
| --- | ---: | ---: | ---: | --- |
| 비빔밥 | 100 | 1 | 128px | 🍚 |
| 닭갈비 | 90 | 8 | 120px | 🍗 |
| 감자옹심이 | 85 | 10 | 112px | 🥣 |
| 김치찌개 | 80 | 6 | 112px | 🍲 |
| 감자수제비 | 70 | 18 | 96px | 🍲 |
| 감자전 | 60 | 26 | 88px | 🥔 |
| 칼국수 | 55 | 24 | 80px | 🍜 |
| 감자 된장찌개 | 40 | 36 | 72px | 🍲 |

예를 들어 SQLite에서 다음 SQL로 감자전의 지도 표시 조건을 변경하고 브라우저를 새로고침할 수 있습니다.

```sql
UPDATE food
SET map_priority = 75, map_min_zoom = 16, map_max_size = 100
WHERE id = 5 AND name = '감자전';
```

지도 배치 규칙은 web/src/map-layout.ts, 초기 데이터 및 DB 마이그레이션은 api/main.py에 있습니다. 웹 소스 수정 후에는 8-3 단계의 빌드가 필요합니다. Python 단독 실행 모드에서는 변경된 api/main.py, api/schema.sql 및 전체 web/dist를 함께 반영한 뒤 서버를 재시작합니다. 기존 api/foods.sqlite3와 .venv는 유지합니다. 업그레이드 전 로컬 수정 파일과 DB를 백업하세요.

## 앱으로 설치하기 (PWA)

앱은 웹사이트와 같은 주소를 여는 것이라 따로 배포하거나 동기화하지 않습니다. `main` 배포 후 다음에 열 때 새 버전이 나옵니다.

- **안드로이드·PC(Chrome, Edge):** 음식 목록(☰) 안의 ‘앱으로 설치’ 버튼 또는 브라우저 메뉴의 설치 항목을 누릅니다.
- **아이폰(Safari):** 공유 → 홈 화면에 추가를 누릅니다.

페이지와 음식 데이터는 항상 서버에서 먼저 받고, 연결되지 않거나 3초 안에 응답이 없으면 이전에 저장한 내용을 보여줍니다. 오프라인에서는 한 번 열어 본 음식만 상세 내용을 볼 수 있습니다. 즐겨찾기는 기존처럼 기기마다 따로 저장됩니다.

- `web/public/manifest.webmanifest`, `web/public/icons/`: 앱 이름과 아이콘
- `web/public/sw.js`: 오프라인 저장 규칙. 파일 이름이나 위치를 바꾸면 이미 설치한 사용자에게 이전 파일이 남으므로 유지합니다.
- `web/src/pwa.ts`: 등록과 설치 버튼. `npm run dev`에서는 등록하지 않습니다.

## 데이터 및 사진

버전 12에서 추가한 캐나다 음식 4개와 프랑스 음식 5개의 이미지(`food-61.webp`~`food-69.webp`)는 AI로 생성한 예시입니다.

지도 좌표는 **화면 표시 위치**이며 음식의 독점적 원산지라는 뜻은 아닙니다. 현재 음식 정보와 연결 관계는 화면 동작을 위한 예시입니다. `web/public/images/food-1.webp`부터 `food-8.webp`까지는 이 프로젝트를 위해 생성한 음식 이미지입니다. 기존 로컬 DB에도 실행 시 이 이미지 주소가 자동으로 연결됩니다. 실제 음식 사진이 필요한 경우 사용 권한을 확인한 뒤 DB의 `image_url`을 바꾸면 됩니다. 작은 WebP 이미지 8개의 합계는 약 165KB입니다.

일본·중국·베트남 음식 12개는 `api/updates.sql`의 version 4로 추가했습니다. 이 가운데 7개는 아래 공개 사진을 정사각형으로 자르고 줄여서 사용합니다. 란저우 라몐, 양저우 볶음밥, 퍼, 분짜, 반미는 AI 생성 이미지로 표시합니다.

| 파일 | 음식 | 저작자 · 라이선스 |
| --- | --- | --- |
| `food-13.webp` | 초밥 | [Jamie Hamel-Smith](https://stocksnap.io/photo/sushi-sake-EZWO30D5TV) · CC0 1.0 |
| `food-14.webp` | 오코노미야키 | [austinevan](https://www.flickr.com/photos/19762676@N00/1442925765) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `food-15.webp` | 돈코츠 라멘 | [毒島みるく](https://commons.wikimedia.org/w/index.php?curid=77549793) · CC0 1.0 |
| `food-16.webp` | 니쿠자가 | [donaldglen](https://commons.wikimedia.org/wiki/File:Nikujaga_by_donaldglen.jpg) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `food-17.webp` | 마파두부 | [Sharon Chen](https://commons.wikimedia.org/wiki/File:Gluten-Free_Mapo_Tofu-2_(30619858602).jpg) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `food-18.webp` | 베이징덕 | [Fumikas Sagisavas](https://commons.wikimedia.org/wiki/File:Peking_duck_slices.jpg) · CC0 1.0 |
| `food-24.webp` | 반쎄오 | [Saigon Time](https://www.flickr.com/photos/117673294@N04/43330303885) · CC0 1.0 |

지도 데이터: [Natural Earth](https://www.naturalearthdata.com/) 공개 도메인 자료. 세계 윤곽과 한국 윤곽은 [natural-earth-vector](https://github.com/nvkelso/natural-earth-vector)의 GeoJSON에서 필요한 속성과 좌표 정밀도만 줄인 것입니다. `world-detail.geojson`은 `ne_10m_admin_0_countries.geojson`을 내려받은 뒤 `web`에서 `node scripts/world-detail.mjs <파일 경로>`로 만듭니다. 음식이 있는 지역만 자세히 남기므로, 다른 지역에 음식을 추가하면 스크립트의 `FOCUS`에 범위를 더하고 다시 만듭니다.

**조리 단계 사진.** `web/public/images/steps/`의 사진은 [식품의약품안전처 조리식품의 레시피 DB](https://www.data.go.kr/data/15060073/openapi.do)(공공데이터포털 표기: 이용허락범위 제한 없음)에서 가져와 720×480으로 자르고 줄였습니다. 같은 동작을 보여주는 참고 사진이므로 우리 레시피의 분량이나 그릇과 다를 수 있습니다.

| 파일 | 사용한 단계 | 원본 레시피 |
| --- | --- | --- |
| `strain-stock.webp` | 감자수제비 4단계, 칼국수 2단계, 감자 된장찌개 2단계 | 해물김치찌개 1번 (일련번호 275) |
| `mix-flour-water.webp` | 감자수제비 1단계 | 바지락수제비볶음 1번 (일련번호 766) |
| `rest-dough.webp` | 감자수제비 2단계, 라흐마준 1단계 | 롤피자 2번 (일련번호 964) |
| `risen-dough.webp` | 마르게리타 피자 3단계, 다진 고기 피데 2단계, 시미트 2단계 | 치아바타 피자빵 2번 (일련번호 3205) |
| `mix-flour-yeast.webp` | 마르게리타 피자 1단계 | 롤피자 1번 (일련번호 964) |
| `roll-dough.webp` | 라흐마준 5단계 | 롤피자 3번 (일련번호 964) |
| `cube-tofu.webp` | 감자 된장찌개 4단계, 마파두부 1단계 | 두부 샌드위치 1번 (일련번호 960) |
| `gnocchi-dough.webp` | 감자 뇨끼 3단계 | 애호박전 멘보샤와 콩국뇨끼 4번 (일련번호 3763) |
| `brown-onions.webp` | 프렌치 어니언 수프 3단계 | 단호박 양파잼 샌드위치 3번 (일련번호 3296) |
| `tomato-sauce.webp` | 라타투이 5단계 | 치아바타 피자빵 1번 (일련번호 3205) |

## Cloudflare Workers 배포

GitHub의 `main` 브랜치를 연결하고 프로젝트 이름을 `plat`으로 설정합니다. Build command는 비워 둡니다. 배포 명령을 묻는 경우 `npx wrangler deploy`를 사용합니다. 저장소 루트의 `wrangler.jsonc`가 빌드된 `web/dist`와 음식 조회용 Worker를 배포합니다.

운영 데이터는 Cloudflare D1 `plat-db`에 저장합니다. 첫 API 요청에서 기존 Durable Object의 테이블을 하나의 트랜잭션으로 복사합니다. 이후 D1 수정 내용은 재배포해도 유지됩니다. PC에서는 독립된 `api/foods.sqlite3`를 사용합니다. 두 환경이 같은 SQL을 사용하지만 PC 파일이 서버로 전송되거나 양쪽 데이터가 자동 동기화되지는 않습니다.

- `api/schema.sql`에서 테이블과 인덱스를 정의합니다.
- `api/seed.sql`은 새 DB를 만들 때 한 번만 실행합니다. 기존 PC 데이터는 유지하며 `api/legacy.py`는 이전 버전 호환용입니다.
- [공동 개발 가이드](CLAUDE.md)에 따라 `api/updates.sql` 끝에 연속된 새 버전을 추가합니다. Python은 시작할 때, 운영 D1은 배포 후 첫 음식 또는 순위 API 요청 때 미적용 버전을 차례로 실행합니다. Worker 코드 변경이나 D1 콘솔에서의 수동 실행은 필요 없습니다. PR 미리보기 주소에서는 자동 실행하지 않습니다.
- `api/queries/`의 SQL을 Python과 Worker가 공유합니다. 음식별 관계는 조회 시 계산합니다. HTTP 응답은 JSON입니다.
- 배포 후 첫 API 요청으로 DB가 초기화됩니다. Worker의 바인딩, 클래스 이름과 인스턴스 이름을 유지하세요.



### 휴대폰에서 운영 DB 조회

[Cloudflare D1](https://dash.cloudflare.com/?to=/:account/workers/d1) → `plat-db` → Console에서 SQL을 한 문장씩 붙여 넣고 Execute를 누릅니다. 아래 조회는 데이터를 변경하지 않습니다.

```sql
SELECT id, name, map_priority FROM food ORDER BY map_priority DESC, id;
SELECT * FROM ranking_settings;
SELECT f.name, i.name AS ingredient, fi.role FROM food f JOIN food_ingredient fi ON fi.food_id=f.id JOIN ingredient i ON i.id=fi.ingredient_id WHERE f.name='감자 뇨끼';
```

`UPDATE`는 운영 데이터에 즉시 반영됩니다. 수정 전 같은 WHERE 조건으로 대상 행을 확인하세요. 이전용 `plat_d1_import` 테이블은 유지하세요.

### 탐색 중 대표 순위

처음에는 DB의 `map_priority`를 사용합니다. Cloudflare에서도 음식 테이블에서 이 값을 읽습니다. 음식 상세 조회가 성공할 때마다 이전 관심 점수에 0.75를 곱하고 선택한 음식 및 각 재료에 1씩 더합니다. 기본 순위에 음식 점수의 22배와 가장 높은 재료 점수에서 1을 뺀 양수 부분의 16배를 더합니다. 한 번만 고른 재료는 가산점이 없습니다. 검색, 지도 이동, 확대는 점수에 영향을 주지 않습니다. 개인 점수는 페이지 메모리에만 있으며 새로고침하면 사라집니다.


### 순위 설정 변경

음식별 대표 순위는 `food.map_priority`, 공통 가중치는 `ranking_settings`에서 관리합니다. 페이지를 열 때 `/api/ranking`으로 설정을 읽습니다. 설정 조회에 실패하면 음식별 기본 순위만 적용합니다. 개인별 점수는 DB에 기록하지 않습니다.

다음은 `api/updates.sql`의 새 버전에서 사용할 수 있는 예시입니다. `decay`는 다음 선택까지 유지하는 비율입니다.

```sql
UPDATE ranking_settings SET direct_points = 22, ingredient_points = 16, decay = 0.75 WHERE id = 1;
UPDATE food SET map_priority = 85 WHERE name = '감자옹심이';
```

### 즐겨찾기와 관심도

음식 목록이나 설명에서 별을 누르면 즐겨찾기에 추가하거나 해제합니다. 플로팅 창의 즐겨찾기 탭에서 저장한 음식을 다시 열 수 있습니다. 음식 ID만 현재 사이트의 브라우저 프로필에 저장합니다. 같은 프로필을 쓰면 목록을 공유하며 기기 간 동기화는 없습니다. 사이트 데이터를 지우면 목록도 지워집니다. 관심도는 페이지 메모리에만 유지하며 별을 누르거나 탭을 바꾸는 동작은 점수에 영향을 주지 않습니다.

### 빵과 피자 분류

`category_group.family`는 검색용 대분류입니다. 초록 연결선은 `food_category.category`가 같은 음식에만 표시합니다. 빵이나 피자를 추가할 때 밀가루의 `food_ingredient.role`은 `반죽 재료`로 지정합니다. 이 재료는 목록과 검색에는 표시하며 연결선과 재료 관심도에서 제외합니다.
