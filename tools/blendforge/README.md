# blendforge — Blender(bpy) 작업 도구 (v3.80)

Blender를 파이썬 모듈(bpy)로 화면 없이 돌린다. 설치: `pip install --break-system-packages bpy`(약 427MB, 환경마다 새로 받는다).
Python 3.13 기준 bpy 5.3.1. 게임 자체는 여전히 외부 패키지가 없다(만든 glb만 저장소에 넣는다).

| 파일 | 하는 일 |
| --- | --- |
| `lod.py` | `decimate()`: 같은 자리 점을 이어 붙이고 Decimate(Collapse)로 줄여 다시 나눈다. `drop_cards()`: 잎 카드 일부만 남겨 키운다. natforge가 부른다 |
| `glbio.py` | 게임 묶음 glb(natforge·propforge 꼴)를 numpy 배열로 읽는다 |
| `preview.py` | glb 모형을 Cycles(CPU)로 나란히 찍는다. `PREV_EL`·`PREV_AZ`로 카메라 각도 |
| `lod_shot.py` | 게임을 띄워 망원 카메라로 먼 나무를 찍는다(LOD 전후 비교). 정적 서버 필요 |

## 나무 LOD (natforge가 기본으로 쓴다)
- `_mid`(중간 거리): 줄기 35%, 잎은 가까운 판 메시를 그대로 가리킨다(파일·GPU 메모리 절약).
- `_far`(먼 거리): 줄기 10%, 잎 카드 절반(전나무 62%)을 남겨 1.3배쯤 키운다.
- 굽은·마른 나무 가까운 판도 Collapse로 줄인다(70%·60%). bpy가 없으면 `--grid`로 예전 격자 묶기.
- 게임(flora.js): 최고 45m·높음 32m·중간 22m 안은 원래 모형, 그 밖 `nearCrown`까지 중간 판, 그 밖은 먼 판.

## 실행
```
python3 -I tools/natforge/natforge.py '<Nature 팩>/glTF' client/assets/nature   # 약 30초(LOD 포함)
python3 tools/propforge/props.py                                               # 소품 8개, 약 4초
python3 tools/blendforge/preview.py client/assets/nature/nature.glb client/assets/nature /tmp/p.png Pine_3,Pine_3_mid,Pine_3_far
PREV_EL=35 PREV_AZ=25 python3 tools/blendforge/preview.py client/assets/props/props.glb "" /tmp/p.png rowboat,signpost
python3 tools/blendforge/lod_shot.py /tmp/ls/new 8765 ultra                     # ONLY=ash_200 처럼 고른다
KINDS=boat,sign python3 tools/prop_shot.py /tmp/ps/new                          # PORT=8766 이면 옛 판 서버
```
