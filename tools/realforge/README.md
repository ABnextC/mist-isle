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

## 바위·소품·건물 질감·광석(2026-12-27)
5. `python3 tools/realforge/fetch.py scans` 원본 받기
6. `python3 tools/realforge/scans.py` → scans.glb(소품)·rocks.glb(바위)·ter/(벽·지붕·천). 표에 이름·원본·삼각형 목표·크기가 있다
7. `python3 tools/realforge/ore.py` 바위 색 그림에 구리·철 광맥을 굽는다(6번 뒤에)

스캔이 없는 버섯·갈대·해초·물고기·자작나무는 client/game/models/realnodes.js가 꼭짓점으로 짠다.
함정: 법선을 바깥으로 짜 둔 잎·머리카락을 DoubleSide 재질로 그리면 뒷면이 뒤집혀 검게 나온다. uv는 정수로 줄여 담겨 있어 읽을 때 나눠야 한다.

## 빚은 짐승·탈것 묶음(2026-12-27)
8. `CHROMIUM=/opt/pw-browsers/chromium python3 tools/realforge/bake.py` → client/assets/real/sculpts.json·sculpts.bin.gz. 약 1분.
   client/game/models/realbeasts.js에서 sculpt() 모양을 바꾸면 꼭 다시 굽는다. 안 구우면 게임이 켤 때 그 자리에서 빚어 수십 초 멈춘다.
   탈것 몸은 한 덩어리로 빚고 뼈 무게는 켤 때 매긴다(다리·목을 따로 빚으면 인형 관절처럼 갈라져 보인다).

미리보기: beasts.html?real=1&set=crab,mount:horse&walk=1 , models.html?real=1&set=wreck,shipBlack:cloth
배(realship.js)는 굽지 않고 켤 때 판자를 짠다.

## 사람 머리(2026-12-27)
9. `ARA=<자료 폴더> python3 tools/realforge/heads.py` → client/assets/real/hd_*(머리·머리 모양·살갗), hh_*(머리카락), hb_*(눈썹), hl_*(속눈썹), he_*(눈). 약 12초.
   자료는 npm `ara3d-data@1.4.0`의 package/assets(MakeHuman, CC0 1.0, 묶음 안 LICENSE.txt). `npm pack ara3d-data@1.4.0`으로 받아 빈 폴더에 푼다.
   필요한 파이썬 묶음: numpy, scipy, Pillow, opencv-python-headless. 줄 세워 보기는 tools/charforge/heads.html.
   표정 모프는 heads.py의 EXPR, 이는 teeth_base다. 이 그림 ht_teeth.webp는 textures/teeth_teeth_base.png를 512로 줄인 것이다.

## 음식·부엌 소품(v3.90, NVIDIA SimReady, CC BY 4.0)
10. `pip install usd-core` 뒤 `python3 tools/realforge/nvprops.py` → client/assets/real/nvprops.glb, rp_nvprops(·N·O).webp. 받기 약 3분, 굽기 약 40초.
   소품을 더하려면 PROPS 표에 한 줄 적고 interior.js의 lay() 목록에 놓는다. 그림 칸은 4096 한 장에 256 단위로 들어가고 지금 212/256칸을 썼다.
   CC BY라 출처 표시를 지우면 안 된다(설정 창 「자료 출처」, README). 다른 곳의 SimReady 자료는 라이선스가 다를 수 있어 스크립트가 CC-BY-4.0인지 확인한다.
   함정: 로그인 없이 많이 받으면 429가 오고, 오류 글이 파일로 저장될 수 있다. get()이 응답 번호를 보고 다시 받는다.
- 실내 사진: `python3 tools/shots/interior.py OUT PORT [inn,tavern_bar,…]`
