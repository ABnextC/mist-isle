# 안개섬 개척기 작업 규칙

구조·실행 명령은 README.md, 진행 현황은 docs/progress.md.

## 그래픽 최소 기준 (2026-12-27 사용자 결정)
- 모든 게임은 적어도 「팔도 경세록 3D 지도 시범판」만큼의 디테일을 갖춘다. 기준과 점검표는 docs/graphics-standard.md.
- 핵심: 가까이 가면 잎이 한 장씩 보이고, 땅은 모래알에 준하는 결을 목표로 하며, 다가갈수록 새 내용이 나온다.
  게임 속 수치와 나라·시대 차이는 모양으로 드러낸다.
- 화면을 건드리는 작업은 점검표대로 사진을 찍어 통과·미달을 적는다. 미달이면 고쳐 다시 찍은 뒤에 끝낸다.

## 개발 도구 (2026-12-11 도입, 평가표는 tools/dev/EVALUATION.md)
- `npm install` 한 번 뒤 `npm run lint`: ESLint로 정의 안 된 이름·같은 키 두 번 같은 결함만 잡는다(약 2초).
  코드를 고친 뒤 `node tools/test.js`와 함께 돌린다. 게임 자체는 여전히 외부 패키지가 없다.
- `npm run codemap`: Graphify로 코드 지도(graphify-out/, 커밋 안 함)를 만든다(약 10초).
  `~/.local/bin/graphify explain "이름"`·`path "A" "B"`·`query "질문"`으로 호출 관계를 본다.
  읽기·검색을 가로채는 graphify 훅은 켜지 않는다.
- `npm run deadcode`(2026-12-13 도입): Knip으로 아무도 안 쓰는 파일·내보내기를 찾는다(약 1초).
  보고만 하고 실패로 치지 않는다. 진입점은 knip.json에 있다. 새 진입 html·도구를 더하면 거기에 적는다.
  나온 이름을 지우기 전에 grep으로 테스트·도구에서 쓰는지 한 번 더 본다.
- `npm run glbcheck`(2026-12-15 도입): Khronos glTF Validator로 client/assets의 glb를 표준대로 점검한다(약 0.5초).
  보고만 한다(`-- --strict`면 오류 때 실패). forge 스크립트로 glb를 새로 굽거나 Blender 내보내기를 바꾼 뒤 돌린다.
  알려진 것: rockforge·natforge·vkforge가 굽는 glb는 법선을 BYTE로 줄여 넣고 KHR_mesh_quantization을 밝히지 않아 오류로 나온다.
  게임 파서는 읽지만 다른 도구(Blender·three GLTFLoader)는 거부할 수 있다.
- 커밋 직전 점검(2026-12-22 도입, lefthook): `npm install`을 하면 git pre-commit 훅이 저절로 깔린다.
  올리는 JS 파일만 ESLint로 보고(1초 안팎) 결함이 있으면 커밋을 멈춘다. 설정은 lefthook.yml.
  급할 때만 `git commit --no-verify`. npm install을 안 한 세션에서는 훅이 없어 그냥 커밋된다.
- `npm run lint:py`(2026-12-22 도입): Ruff로 파이썬의 정의 안 된 이름·같은 키 두 번만 잡는다(약 0.1초). 설정은 ruff.toml.
  커밋 훅도 올리는 .py를 같이 본다. ruff가 없으면 uvx로 받고, 둘 다 없으면 건너뛴다.
- `npm run meshcheck`(2026-12-22 도입): trimesh로 glb에서 넓이 없는·겹친 삼각형을 센다(약 2초, uv가 받아 준다).
  보고만 한다. forge 스크립트로 glb를 새로 구운 뒤 glbcheck와 함께 돌린다.
  알려진 것: 쪽배 널은 props.py의 solidify 앞에 normal_update()가 빠져 두께가 없다(다음 props 굽기 때 고칠 것).
- `npm run fuzz [-- 초 씨앗]`(2026-12-29 도입): fast-check로 손님이 보낼 수 있는 아무 명령이나 서버와 같은 길로 넣어 본다(기본 40초).
  명령이 거절되지 않고 예외를 내거나 수량·은화가 깨지면, 가장 짧게 줄인 명령 묶음을 보여 주고 실패한다.
  core/commands.js나 새 명령을 고친 뒤 돌린다. `WHY=1`을 앞에 붙이면 한 번도 받아들여지지 않은 명령의 거절 까닭이 나온다.
  한계: 명령 79가지 중 한 번에 23~29가지만 속까지 들어간다. 집·조합·전쟁처럼 앞 단계가 긴 명령은 거절까지만 본다.
