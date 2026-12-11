# rockforge

Poly Haven 바위 스캔(glTF, CC0)을 게임용 가벼운 바위로 바꾼다(v3.55).

```
python3 -I tools/rockforge/rockforge.py <받은 폴더> client/assets/rocks
```

- 받은 폴더 아래 `<asset id>/`마다 Poly Haven glTF와 질감이 있어야 한다. SPECS에 쓸 바위·목표 면 수가 있다.
- 순서: 위치로 꼭짓점 붙이기 → pyfqmr로 줄이기 → xatlas로 다시 펼치기 → 원본 표면 가장 가까운 점에서 색 굽기(512, 틈 채우기) → 바닥 y=0·가로 반지름 1로 맞추기.
- 내놓는 것: `rocks.glb`(노드 이름 `<key>__<key>`), `<key>.webp`, `rocks.json`(원본·면 수·크기).
- 필요한 것: `pip install pyfqmr trimesh scipy xatlas rtree pillow numpy`.
