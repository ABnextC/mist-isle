# realforge — 실사 숲 시험 자료 굽기

Poly Haven 스캔(CC0)을 웹에서 그릴 수 있게 줄인다. 결과는 client/assets/real, 켜는 법은 client/game/gfx/real.js.

1. `python3 tools/realforge/fetch.py` 원본 받기(약 1.1GB, REAL_SRC 기본 /tmp/lab/a)
2. REAL_NODE(기본 /tmp/lab)에 `npm i three meshoptimizer`. 저장소에는 넣지 않는다
3. `python3 tools/realforge/plants.py` 식물·줄기 질감·땅 질감
4. `python3 tools/realforge/forge.py` 나무 세 단계와 잎 덩어리 그림(Chromium으로 찍는다, 약 1분)

필요한 파이썬 묶음: numpy, scipy, Pillow, playwright.
쓴 스캔: fir_tree_01, fir_sapling_medium, island_tree_01, island_tree_02, jacaranda_tree, fern_02, nettle_plant, weed_plant_02,
celandine_01, dandelion_01, shrub_sorrel_01, grass_medium_01, dry_branches_medium_01, bark_debris_01, dead_tree_trunk, tree_stump_01,
땅 forrest_ground_01, forest_leaves_04, forest_ground_04, dense_sand.
