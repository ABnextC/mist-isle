#!/bin/bash
# 파이썬 결함 점검(2026-12-22 도입): 정의 안 된 이름, 같은 키 두 번, 문법 오류만 본다. 설정은 ruff.toml.
# 사용: npm run lint:py            저장소 전체
#       bash tools/dev/pylint.sh a.py b.py   고른 파일만(커밋 훅이 쓴다)
# ruff가 없으면 uvx로 받아 쓰고, 둘 다 없으면 알리고 넘어간다(커밋을 막지 않는다).
cd "$(dirname "$0")/../.." || exit 1
[ $# -eq 0 ] && set -- .
if command -v ruff >/dev/null; then exec ruff check --force-exclude --output-format concise "$@"
elif command -v uvx >/dev/null; then exec uvx ruff check --force-exclude --output-format concise "$@"
else echo "ruff가 없어 파이썬 점검을 건너뜀 (pip install ruff)"; fi
