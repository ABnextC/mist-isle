# 안개섬 개척기 작업 규칙

구조·실행 명령은 README.md, 진행 현황은 docs/progress.md.

## 개발 도구 (2026-12-11 도입, 평가표는 tools/dev/EVALUATION.md)
- `npm install` 한 번 뒤 `npm run lint`: ESLint로 정의 안 된 이름·같은 키 두 번 같은 결함만 잡는다(약 2초).
  코드를 고친 뒤 `node tools/test.js`와 함께 돌린다. 게임 자체는 여전히 외부 패키지가 없다.
- `npm run codemap`: Graphify로 코드 지도(graphify-out/, 커밋 안 함)를 만든다(약 10초).
  `~/.local/bin/graphify explain "이름"`·`path "A" "B"`·`query "질문"`으로 호출 관계를 본다.
  읽기·검색을 가로채는 graphify 훅은 켜지 않는다.
