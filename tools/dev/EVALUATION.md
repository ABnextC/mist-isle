# 개발 효율 도구 평가 (2026-12-11)

대상: 팔도 경세록(ABnextC/game), 안개섬 개척기(ABnextC/mist-isle).
둘 다 외부 패키지 없는 바닐라 JS이고, Claude가 클라우드 세션에서 개발한다.

## 평가 기준 (100점, 70점 이상이면 도입)

| 기준 | 배점 | 보는 것 |
| --- | --- | --- |
| 효과 | 35 | 이 저장소에서 실제로 시간을 줄이거나 결함을 잡는가(직접 돌려 본 결과 우선) |
| 도입·유지 비용 | 20 | 설치·실행 시간, 세션마다 드는 준비, 설정 손질 |
| 클라우드 동작 | 15 | 이 환경의 망 제한·CPU 4개 안에서 실제로 도는가 |
| 라이선스 | 10 | MIT·Apache처럼 자유롭게 쓸 수 있는가 |
| 유지보수 | 10 | 최근까지 고쳐지고 쓰는 사람이 많은가 |
| 위험 | 10 | 게임 동작·다른 작업과 부딪히거나 문맥을 잡아먹지 않는가 |

점수는 직접 돌려 본 결과에 판단을 더한 값이다. 실측한 것은 근거 칸에 적었다.

## 결과

| 도구 | 효과 | 비용 | 클라우드 | 라이선스 | 유지 | 위험 | 합계 | 판정 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ESLint(결함 규칙만) | 30 | 18 | 15 | 10 | 10 | 9 | **92** | 도입 |
| Graphify(코드 지도, 훅 없이) | 18 | 16 | 15 | 10 | 9 | 6 | **74** | 도입 |
| ast-grep(구조 검색) | 8 | 17 | 15 | 10 | 9 | 9 | 68 | 보류 |
| code-review 플러그인 | 5 | 18 | 15 | 10 | 10 | 9 | 67 | 탈락 |
| gltf-transform(glb 압축) | 8 | 16 | 15 | 10 | 10 | 8 | 67 | 보류 |
| typescript-lsp 플러그인 | 18 | 10 | 9 | 10 | 9 | 8 | 64 | 보류 |
| Playwright MCP 플러그인 | 10 | 14 | 12 | 10 | 10 | 6 | 62 | 탈락 |
| Serena MCP | 18 | 6 | 8 | 10 | 9 | 6 | 57 | 탈락 |
| Context7 MCP | 15 | 15 | 0 | 10 | 9 | 8 | 57 | 탈락 |

## 근거

- **ESLint**: 실측. 안개섬 126개 파일에서 `core/text.js` 같은 키 6쌍을 찾았다.
  뒤 키가 앞 키를 덮어, 무기 숙련 칸을 이미 배웠을 때 "오늘은 이미 인사했다"가 떴다.
  숙련 점수 부족도 "남은 능력치 점수가 없다"로 잘못 나왔다. 팔도는 `geo.js` 같은 키 2개(동작 같음).
  설치 약 3초, 점검 약 2초. MIT.
- **Graphify**: 실측. 그래파이어로 말한 도구가 이것으로 보인다(PyPI `graphifyy`). Apache-2.0/MIT.
  코드는 tree-sitter로 로컬 분석해 API 키가 필요 없다. 설치 약 4초, 지도 생성 3~11초.
  안개섬 노드 2,633개, 팔도 1,948개. `explain`·`path`로 호출 관계를 한 번에 본다.
  다만 grep으로도 대부분 되고, 팔도는 `K.geo` 같은 전역 객체 방식이라 파일 사이 호출이 덜 잡힌다.
  읽기·검색을 가로채는 훅은 다른 작업을 방해할 수 있어 켜지 않았다. 지도는 저장소에 넣지 않는다.
- **typescript-lsp**(Anthropic 공식): 세션마다 언어 서버 설치와 플러그인 설정이 필요하다.
  타입 없는 JS라 이득이 작다. 클라우드에서 켜지는지 확인하지 못했다.
- **Context7**: 이 환경 망 정책에서 context7.com이 막혀 있다(403 실측).
- **Playwright MCP**: Playwright가 이미 깔려 있고 스크립트로 쓰고 있다. MCP는 도구 설명이 문맥을 차지한다.
- **code-review 플러그인**: 기본 제공 `/code-review`와 겹친다.
- **gltf-transform**: 지금 glb가 1개(0.7MB)뿐이고 나머지는 webp·bin이다. glb가 늘면 다시 본다.
- **Serena**: uv와 언어 서버를 세션마다 깔아야 해서 무겁다.
- **ast-grep**: 쓸 만하지만 지금은 grep과 ESLint로 충분하다.

## 쓰는 법

```sh
npm install          # 처음 한 번(개발 도구만, 게임은 여전히 패키지 없음)
npm run lint         # 결함 점검
npm run codemap      # 코드 지도 → graphify-out/
~/.local/bin/graphify explain "craftScores"
~/.local/bin/graphify path "hurtActor" "gainLevelXp"
```

## 주간 평가 2026-12-13
전체 표는 ABnextC/game tools/dev/EVALUATION.md. 여기에는 이 저장소에 닿는 것만 적는다.
- **Knip 75점, 도입**: `npm run deadcode`. 설치 약 3초, 점검 약 1초(실측).
  아무 데서도 안 쓰는 내보내기 13개, 파일 안에서만 쓰는 내보내기 90개를 찾았다. 결함은 아니라 지우지 않았다.
  예: `hasItemIcon`·`clearProps`·`setPropsFromBuffer`·`insideOf`·`inHome`·`lotStar`·`lockHint`.
- **c8 68점, 보류**: 테스트 일부(ONLY=제작)에서 줄 47% 측정, 시간 1.6→2.8초. 전체 테스트가 15분 넘게 걸려 전체 측정은 못 했다.
- **gltfpack 69점, 보류**: glb 4개 5.4MB→1.0MB(-cc). 다만 이름이 사라지고 meshopt 해독기가 필요해 지금 파서로 못 읽는다.
  이름 유지·무손실(-noq -kn -km)은 12%만 준다. 로더를 손볼 때 다시 본다.
- 함께 고친 것: `npm run lint`가 main에서 1건 실패하던 `tools/test.js` 정규식 공백(no-regex-spaces). 뜻은 같다.

## 주간 평가 2026-12-15
전체 표는 ABnextC/game `tools/dev/EVALUATION.md`. 안개섬에 든 것만 적는다.
- **glTF Validator 71점, 도입**: `npm run glbcheck`. Apache-2.0(npm 2.0.0-dev.3.10). 설치 2초, glb 4개 점검 0.45초.
  rocks·village·nature.glb에서 오류 143건(모두 NORMAL이 BYTE 정규화 VEC4인데 KHR_mesh_quantization 선언 없음). props.glb(Blender 내보내기)는 0건.
  게임 에셋·forge 스크립트는 고치지 않았다. 고치려면 세 forge의 glb JSON에 extensionsUsed·extensionsRequired를 넣고 다시 굽는다.
- **madge 64점, 보류**: core에서 순환 import 28묶음(quests↔bonds↔factions 등)을 1.4초에 찾았다. 게임은 잘 돈다. npm 마지막 배포 2024-08.
- **jscpd 68점, 보류**: 겹친 코드 22곳·280줄(0.65%), 0.2초. 대부분 10여 줄짜리라 고칠 값이 작다.
- **TypeScript checkJs 61점, 탈락**: 4.4초에 170건. 대부분 three 모듈 못 찾음·동적 객체 추론이라 잡음이다.

## 주간 평가 2026-12-22 (사용자 요청으로 앞당겨 12-22 04시 KST에 실행)
- **lefthook 78점, 도입**: 커밋 직전 ESLint 훅. main에 lint 오류 1건이 들어와 있었다
  (`tools/test.js` 5509줄 no-regex-spaces, v3.82 병합 때). 훅을 켠 시험 저장소에서 이 파일 커밋을 1.0초 만에 막았다.
  오류는 `eslint --fix`로 고쳤고 그 테스트만 다시 돌려 통과했다. MIT, npm 2.3.3(2026-12-14 배포).
- **ambientCG 67점, 보류**: CC0 재질 2,072개, API(ambientcg.com)는 1.2초에 열린다.
  내려받기는 acg-download.struffelproductions.com으로 넘어가는데 이 환경 망에서 막혔다(403).
  이 주소를 허용하면 Poly Haven에 없는 벽면·지붕 재질을 phtex.py 같은 방식으로 쓸 수 있다.
- **sharp 52점, 탈락**: webp 122장(18.1MB)을 q85로 다시 구워 16.2MB(−11%), 262초. 이미 손실 압축본이라 화질만 깎인다.
  texpack.py·phtex.py가 PIL로 이미 같은 일을 한다.
- **html-validate 53점, 탈락**: patchnotes.html 350건(tbody·인라인 스타일 같은 모양 문제). 화면은 JS가 짓는 부분이 많아 잡을 게 적다.
- **stylelint 55점, 탈락**: game.css 989줄에서 같은 선택자 107곳(뒤에서 덮어쓰는 의도된 층). 실제 결함은 0건.
- **oxlint 60점, 탈락**: 0.1초로 빠르다. 쓰지 않는 변수·스프레드 같은 모양 경고 51건, `decor.js` 38줄 `* 0.0` 1건. ESLint와 겹친다.
- **Lighthouse 45점, 탈락**: index.html에서 150초 넘게 멈췄다(GPU 없는 헤드리스). 성능은 이미 자체 점검으로 잰다.

## 주간 평가 2026-12-22 저녁 (정기, 19:30 KST)
새 후보 7개. 전체 표와 근거는 ABnextC/game의 같은 파일에 있다. 여기에는 안개섬에 걸리는 것만 적는다.

- **Ruff 79점, 도입**: `npm run lint:py`와 커밋 훅. 파이썬 122개 파일을 0.1초에 본다. 결함 규칙만 켰다.
  `tools/icons/emoji_map.py`의 같은 키 '🦉' 1쌍을 지웠다(값이 같아 표 294개는 그대로).
- **trimesh 73점, 도입**: `npm run meshcheck`. glb 4개를 1.7초에 보고 넓이 없는·겹친 삼각형을 센다.
  props.glb 1,570건(8.0%). 쪽배 널이 1,480건이고 자루 둘이 90건이다. rocks 7건, village 10건, nature 0건.
  쪽배는 `tools/propforge/props.py` 341줄 `solidify` 앞에 `tmp.normal_update()`가 없어 널 두께 1.8cm가 사라졌다(bpy로 확인).
  고치면 삼각형 수는 같고 두께가 생긴다. glb를 다시 구워야 하므로 이번에는 고치지 않았다.
- **odiff 67점, 보류**: 같은 커밋을 두 번 찍어도 마을 1.7%·해안 5.4%가 다르다. 작은 결함이 묻힌다.
- **xatlas 63점, 보류**: UV 펴기는 잘 된다. 노멀 질감을 굽기로 하면 다시 본다.
- 탈락: oxipng 59, threejs-game-skills 56, MaterialX 47.
