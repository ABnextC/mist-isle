#!/usr/bin/env bash
# 코드 지도(graphify): 함수·파일 사이 부르기·가져오기 관계를 graph.json으로 만든다.
# 로컬 tree-sitter 분석이라 API 키·네트워크(설치 뒤)가 필요 없다. 몇 초 걸린다.
#   bash tools/dev/codemap.sh            # 만들기·고치기 → graphify-out/
#   graphify explain "craftScores"       # 누가 부르고 무엇을 부르는지
#   graphify path "hurtActor" "gainLevelXp"
#   graphify query "제작 숙련은 어디서 쓰나" --budget 3000
# graphify-out/은 저장소에 넣지 않는다(.gitignore).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
VENV="${GRAPHIFY_VENV:-$HOME/.cache/graphify-venv}"
if [ ! -x "$VENV/bin/graphify" ]; then
  python3 -m venv "$VENV" && "$VENV/bin/pip" install -q graphifyy
fi
mkdir -p "$HOME/.local/bin" && ln -sf "$VENV/bin/graphify" "$HOME/.local/bin/graphify"
SRC="${1:-.}"
"$VENV/bin/graphify" update "$SRC" --no-cluster --force >/dev/null
"$VENV/bin/graphify" cluster-only "$SRC" --no-viz --no-label | tail -1
echo "graphify 명령: $HOME/.local/bin/graphify (PATH에 없으면 이 경로로 부른다)"
