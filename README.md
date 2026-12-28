# 안개섬 개척기 (가제)

지도에 없던 섬에 상륙한 개척자가 채집·정제·제작으로 섬의 경제를 세우고, 그 물건으로 싸우는 MMORPG 웹게임.
싱글플레이로 먼저 완성하고, 같은 규칙 위에 멀티플레이를 얹는다.

- **게임(3D)**: `index.html` — 깃허브 페이지를 켜면 https://abnextc.github.io/mist-isle/ 에서 열린다
- **엔진 점검판**: `debug.html` — 명령을 하나씩 눌러 보는 화면
- **패치노트**: `patchnotes.html` (페르소나 후기 포함)
- **진행 현황**: [`docs/progress.md`](docs/progress.md)
- **페르소나 플레이 원본**: [`docs/playtests/`](docs/playtests/)
- **설계 문서**: Claude 프로젝트 「게임 개발」의 `claude/life-mmo-design.md` (이 저장소에는 없다)

## 실행

```bash
node tools/test.js                                    # 테스트
SHARD=0/4 node tools/test.js                          # 넷으로 나눈 첫 몫(나란히 띄울 때)
node tools/personas.js --days 7 --seed 2026           # 페르소나 7명 자동 플레이 (--json 가능)
node tools/campaign.js                                # 진행 페르소나 7명: 1~6장 메인·서브 완주 (--only 이름, --json)
node tools/headless.js --days 3 --seed 42             # 화면 없이 게임 3일 돌리기
node tools/headless.js --days 10 --seed 7 --bots 3    # 봇 3명
node tools/economy.js --days 60 --seed 7              # AI 개척민 섬 경제 점검 (--bots 1, --json 가능)
node tools/combat.js --trials 30                      # 헤드리스 결투: 장비·실력별 승률 (--foes raider,raider_captain · --site camp · --gap 레벨차)
python3 -m http.server 8000                           # http://localhost:8000 에서 게임 열기
node server/index.js --port 8787                      # 멀티 시험 서버(2~8인). http://localhost:8787/?server=auto&name=이름
```

멀티 시험(v3.0): 서버가 화면도 함께 내준다. 같은 망의 다른 기기는 `http://서버주소:8787/?server=auto&name=이름`으로 붙는다.
다른 곳에 올린 화면에서 붙을 땐 `?server=서버주소:포트`를 쓴다(https 페이지에서는 wss 주소가 필요하다).
서버는 섬을 `server/world.json`에 1분마다, 닫을 때 저장한다. `--world 경로`, `--seed 숫자`로 바꾼다.

Node 18 이상. 코어와 도구는 외부 패키지가 없다.
화면은 `vendor/three/`에 묶어 둔 Three.js r187(MIT)과 그 애드온(하늘·후처리)을 쓴다. 빌드 단계는 없다.
시험할 때는 `?seed=7&fresh`를 붙이면 세이브를 무시하고 정해진 섬을 새로 연다. `&nowarm`은 섬 미리 그리기를 건너뛴다(소프트웨어 렌더러 시험용).
화질은 설정 창에서 자동·높음·중간·낮음을 고른다(브라우저에 기억한다).

## 조작

- PC: WASD 이동 · 마우스 끌기 시점 · 휠 거리 · E 상호작용·대화 · J 일지 · H 귀환 · V 탈것 · I 가방 · C 제작 · K 스킬 · L 기록 · M 지도 · Esc 닫기
- 거래소(마을 서쪽 좌판)·마을 게시판(주문·마을 사업·산지 소문)·대장간(제작·수리)은 앞에 서서 E로 연다
- 정착지(v0.4): 등대 마을에서 북쪽 길 끝이 숲머리다. 창고·거래소·게시판은 마을마다 따로다. 가방 창의 🚚로 다른 마을 창고에 보내고, ‘귀환 지점으로’로 귀환할 마을을 정한다
- 전투(v0.3): 왼쪽 클릭 약공 · 길게 눌렀다 떼면 강공 · 오른쪽 버튼이나 Q 막기 · Space 구르기 · 쓰러뜨린 짐승 앞에서 E 손질. 휴대폰은 ⚔️🛡️🌀 단추
- 퀘스트(v0.5): 왼쪽 위 추적 줄과 금빛 화살표가 지금 할 일을 가리킨다. NPC 머리 위 `!`·`?`에 다가가 E로 대화한다. 현상금은 마을 게시판 ‘현상금’ 탭에서 받는다
- 적(v0.5): 검은 돛 약탈단은 막기를 쓴다(강공으로 깬다). 머리 위 붉은 ‼는 센 공격, ⛔는 막을 수 없는 공격이다. 밤에는 마을 사이 들판에 안개 늑대가 나온다
- 2장(v0.5.1): 안개 망령은 떠다니며 할퀴고 날아든다. 옛 등불터의 돌 해태는 「돌 해태」 퀘스트를 받아야 깨어난다. 줄거리는 `docs/story.md`
- 등대섬(v0.5.2): 1~2장은 튜토리얼 섬이다. 퀘스트를 따라가면 생활과 전투를 하나씩 익힌다. 주문·마을 사업·운송·산지 소문은 3장, 세력·PvP·원정은 4장에서 열린다(일지 '생활 안내' → '열리는 것')
- 본섬(v0.6): 3장에서 배를 고쳐 안개 벽 너머 갈대 나루로 건너간다. 돌아올 수 없고, 창고 짐은 따라간다. 큰 장터·주문·마을 사업은 본섬에서 열린다
- 세력(v0.7): 4장에서 등불단·자유 선단·안개 학회 가운데 하나를 고른다. 지도자 의뢰와 그 세력다운 생활로 영향력을 쌓으면 등급마다 생활 혜택이 붙는다
- 내 집(v0.8): 본섬 집터에 오두막을 지어 큰 집까지 올린다. 가구로 아늑함을 쌓아 쉬면 숙련 경험이 오르고, 텃밭에서 산딸기·버섯·갈대를 기른다
- 등급 색과 종결 장비(v3.3): 일반·고급·희귀·영웅·전설 색, 심장 등급·원정 이름난 물건, 귀걸이까지 장신구, 탈것 4티어, 트로피·집 길잡이 돌
- 제작 숙련 계수(v3.3.1): 갓 배운 장비는 일반부터, 레벨이 오를수록 높은 등급
- 퀘스트·NPC 재점검(v3.3.2): 말 걸기·이야기 중 멈춰 서기·퀘스트 그만두기, 점검 도구 `node tools/audit.js`
- 봇 손보기(v3.4): 알아서 수리, 더 나은 도구·무기 제작, 위험 피하기. 확인은 `node tools/personas.js --days 5 --seed 2026`
- 정리·검증(v3.7): 진행 페르소나 7장, 7장 난이도, 렌더 측정. 설계 대조는 프로젝트 문서 life-mmo-status
- 사람 플레이 기록(v3.8): 쓰러진 곳·거절된 명령·멈춘 의뢰를 이 기기에만 기록, 설정에서 내려받기, `node tools/playlog.js 파일.json`으로 요약
- 재료 사다리·Lv40 짐승(v3.9): 소나무·무쇠목·아마·명주풀·서리꽃·두꺼운 가죽, 레시피 14, 곰·멧돼지·심장부 망령
- 퀘스트 단계 다양화(v3.11): 채집·제작·분해·탐사 단계, 있던 부탁 11개 교체·새 부탁 2개
- 밸런스 패스(v3.12): 경쟁 무리가 이야기 장소에 서지 않게 하고, 7장 선돌 막기·폭풍 무리를 약하게 함
- 멀티 실전 시험(v3.13): 서버+자동 조종 손님 여럿 장시간 시험 도구(tools/multi.js), 다시 받기 난수·나간 사람 결함 고침
- 월드 통일(v3.14): 옛 네 지역 서·동·북 가장자리를 바닷가로(terrain.coast), 잠긴 자리 것 옮기는 이주
- 지형 굴곡(v3.15): 옛 네 지역 안쪽에 구릉·능선·분지(terrain.relief), 서식지 벗어난 노드 옮기는 이주
- 집 조명·가구/작업대 자리(v3.24): 안에 들어가면 따뜻한 약한 빛으로 전환, 놓은 가구가 자리에 모양으로 섬
- 마을 여관(v3.25): 열한 마을마다 2층 여관이 서 있고, 카운터에서 은화를 내고 묵으면 쉼 효과와 회복을 받는다. 건물은 데이터로 더할 수 있다.
- 마을 술집·상점(v3.26): 마을마다 술집·상점이 더해져 건물이 29채이고, 주인이 카운터 뒤에 선다. 술집에서 한 잔, 상점에서 먹거리를 은화로 산다.
- 실내 그래픽(v3.27): 건물 안 가구 결과 조명을 밝혀 나무결이 보이고, 건물 주인은 천옷을 입는다.
- 후드(v3.29): 로브 후드의 얼굴 구멍이 넓어져 이마·뺨이 드러난다.
- 마을 겉옷·체격(v3.30): 무릎 위 겉옷을 입은 NPC가 늘고, 사람마다 키와 몸집이 조금씩 다르다.
- 얼굴·머리(v3.31): 사람마다 얼굴이 다르고, 머리 모양이 열 가지다.
- 얼굴 현실감(v3.32): 눈썹·입술·비율·눈 색을 사람답게 고쳤다.
- 건물·소품 사진 질감(v3.47): ambientCG Wood045·Wood059·Wood035·Bark012·Bark007·Plaster003·Bricks008(CC0, zuujis-cc0 거울 저장소).
- 전신 갑옷 움직임(v3.48): 새 외부 자료 없음. 갑옷은 위 Medieval Armour(NE14ABJ, CC BY 4.0) 그대로.
- 숲과 마을 겉모습(v3.52): Stylized Nature MegaKit·Medieval Village MegaKit 무료판(Quaternius, CC0, quaternius.itch.io). tools/natforge가 client/assets/nature/·ter/vk_*로 바꾼다.
- 건물 겉모습(v3.53): Medieval Village MegaKit 무료판의 창틀·덧문·문틀·덩굴 모듈(CC0). tools/natforge/vkforge.py가 client/assets/village/로 묶는다.
- 바위 스캔(v3.55): Poly Haven boulder_01·rock_07·rock_09·stone_01·rock_moss_set_01·rock_face_01·rock_face_02·namaqualand_boulder_04·coast_rocks_05(CC0, polyhaven.com). tools/rockforge/rockforge.py가 client/assets/rocks/로 줄여 굽는다.
- 절벽 질감(v3.57): Poly Haven cliff_side(CC0). tools/natforge/phtex.py가 client/assets/ter/cliff_*로 바꾼다.
- 캐릭터 옷 색(v3.61): tools/qforge/regions.py가 Quaternius 옷 질감을 칸 지도로 굽고, 화면이 그 칸만 사람마다 다른 색으로 칠한다. 로브는 레인저 윗옷 + 긴 자락.
- 하늘(v3.62): 하늘이 카메라를 따라오고, 입체 구름(gfx/clouds.js)이 땅에 그림자를 드리운다. 해 질 녘·새벽엔 노을.
- 창 아이콘(v3.63): 창 글의 이모지는 그릴 때 선 아이콘으로 바뀐다(icons.js emo, 표는 tools/icons/emoji_map.py → emoji_icons.py로 다시 생성).
- 카메라(v3.64): 사람과 카메라 사이를 건물이 막으면 카메라가 앞으로 당겨진다(main.js SOLID_H 높이).
- 건물(v3.65): 큰 집 지붕은 기와 줄·처마널·박공널, 2층 집은 내민 들보, 모서리는 모퉁잇돌(models/interior.js·town.js).
- 숲·마을(v3.66): 숲이 빽빽하고 마을 둘레에 나무·집 살림이 있다. 카메라 가까이나 나를 가리는 나무는 점무늬로 비친다(gfx/materials.js addNearFade).
- 좌판·작업대(v3.67): 좌판엔 과일·채소·다발, 작업대엔 연장 걸이·재료 더미가 놓인다(models/town.js 진열 도우미).
- 먼 땅(v3.68): 섬마다 둘레에 먼 산줄기가 비탈로 오른다(gfx/terrain.js outerGeometry, 달무리 만 제외).
- 카메라 앞 물체(v3.69): 마을 물체도 카메라 가까이·나를 가리면 점무늬로 비운다(gfx/materials.js addNearFade near).
- 잿빛 땅(v3.70): 어두운 구역 덧칠에 결·얼룩, 섬마다 모래빛(gfx/terrain.js SAND).
- 먼 곳 AO 끄기(v3.71): GTAO를 60~140m에 걸쳐 끈다(gfx/post.js). 촬영 도구 shoot.py는 PRE로 장면 전 JS를 돌린다.
- 카메라 앞 탑·잎(v3.72): 마을 물체는 시선 앞부분 6m 둘레까지, 잎은 10분의 1만 남기고 비운다.
- 잎 덩어리 비우기(v3.73): 잎은 화면 점무늬 대신 0.45m 칸 통째로 비운다(gfx/materials.js NEAR_FADE_LEAF).
- 물에 비친 구름 덜기(v3.74): 내려다보는 가까운 물만 밝은 하늘 반사를 누른다(gfx/water.js).
- 먼 산 바램 덜기(v3.75): 낮 안개를 엷게 하고 가까운 곳은 맑게 둔다(scene.js·gfx/fog.js).
- 비우기 자국 덜기(v3.76): 카메라 앞·시선 비우기 띠를 바깥 끝으로 좁혀 망사 점무늬를 없앴다(gfx/materials.js).
- 심장부 영맥(v3.77): 짙푸른 구역 덧칠은 검은 돌흙 바탕에 가는 푸른 금으로 그린다(gfx/terrain.js).
- 비운 줄기 안쪽(v3.78): 양면 재질 뒷면도 조금 넓게 함께 비워 안쪽이 검게 드러나지 않는다(gfx/materials.js).
- 물 반사 다시 손보기(v3.81): 바다 반사 누름 강화, 개울도 같은 누름과 옅은 가장자리(gfx/water.js·rivers.js).
- 먼 언덕 숲(v3.82): 먼 숲 판자 칸 높음 8m·최고 6m·판 세 장, 판자 아래 숲 바닥(gfx/flora.js·terrain.js·quality.js).
- 큰 지도(v3.84): M이나 미니맵을 누르면 카메라가 하늘로 올라가 실제 섬을 내려다본다. 휠로 당기면 표시가 섬 전체·지역·마을·발밑 네 단계로 바뀐다(worldmap.js, scene.js setMap).
- 실사 숲 시험(2026-12-27, 기본 꺼짐): `?trial=real`(실사)·`?trial=now`(지금 그래픽)은 같은 숲에서 시작하고 저장하지 않는다. `?real=1`은 내 섬 그대로 켠다. 설정 gfx/real.js, 자료 client/assets/real(Poly Haven, CC0), 굽는 도구 tools/realforge(README). 바위·건물 질감·마을 소품·집 안 가구·채집물도 스캔이나 촘촘한 새 모형으로 바뀐다(models/realkit.js·realnodes.js), 캐릭터는 MakeHuman 몸(`?qtchar`면 예전 몸)에 실사 머리(v3.86, models/realhead.js, npm ara3d-data의 MakeHuman 자료, CC0).
- 음식·부엌 소품(v3.90): This work uses "SimReady Assets" (https://huggingface.co/datasets/nvidia/simready-assets) by NVIDIA, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). 30개를 골라 삼각형을 줄이고 그림을 한 장으로 모았다. tools/realforge/nvprops.py가 client/assets/real/nvprops.glb·rp_nvprops*.webp로 굽고, models/interior.js가 여관·술집·상점·집 벽난로에 놓는다. 게임 안 출처 표시는 설정 창 「자료 출처」.
- 짐승(v3.60): Quaternius Ultimate Animated Animal Pack(CC0, quaternius.com)의 Deer·Stag·Wolf. tools/beastforge/beastforge.py가 client/assets/beasts/로 바꾼다.
- PC 화질(v3.59): 새 외부 자료 없음. cliff_side·cobblestone_floor_01을 2K 원본에서 다시 굽고(phtex.py 다섯째 인자), 바위·나무 질감 크기를 두 배로 올렸다.
- 지역 숲(v3.56): 같은 Nature MegaKit의 TwistedTree_1·3·5, DeadTree_1·2·4(CC0). natforge.py가 줄기를 묶어 nature.glb에 더한다.
- 마을 돌바닥(v3.54): Poly Haven cobblestone_floor_01(CC0, polyhaven.com). tools/natforge/phtex.py가 client/assets/ter/cobble_*로 바꾼다.
- Quaternius 캐릭터(v3.51): Universal Base Characters·Modular Character Outfits - Fantasy 무료판(Quaternius, CC0, quaternius.itch.io). tools/qforge가 게임 묶음(client/assets/char/qt_*)으로 바꾼다.
- Blender 소품(v3.50): 외부 자료 없음. tools/propforge/props.py가 Blender(bpy)로 지어 client/assets/props/props.glb로 내보낸다.
- 건물 불투명(v3.49): 새 외부 자료 없음.
- 사진 지형 질감·전신 중갑(v3.46): 땅·풀·모래·바위·자갈·낙엽층은 ambientCG Grass001·Ground046·Ground048·Ground061·Ground062S·Rock030(CC0, zuujis-cc0 거울 저장소). 중갑은 This work is based on "Medieval Armour" (https://sketchfab.com/3d-models/medieval-armour-4dde0658a7f04d91b92b64a33901ceb5) by NE14ABJ (https://sketchfab.com/NE14ABJ) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/). 우리 몸에 맞게 크기·자세를 바꾸고 질감을 줄였다.
- 두건·경갑 어깨·바지(v3.45): 코드 조정, 외부 자료 없음.
- 모자 맞춤·눈·경갑·로브(v3.44): 코드와 셰이더 조정, 눈·속눈썹 질감은 절차 생성. 외부 자료 없음.
- 뒷머리·이마 선(v3.43): 머리카락 뿌리 구역과 표정 단위(MakeHuman CC0) 조정. 외부 자료 없음.
- 머리·얼굴 형태(v3.42): MakeHuman(CC0) 표적 값과 머리선 조정. 외부 자료 없음.
- 체형·얼굴·화장(v3.41): MakeHuman(CC0) 표적 값 조정과 직접 만든 화장 마스크. 외부 자료 없음.
- 질감 개발(v3.40): Poly Haven rough_linen·poly_wool_herringbone·brown_leather·hessian_380(CC0 1.0, zuujis-cc0 거울 저장소).
- 진짜 천 질감(v3.39): Khronos 샘플 에셋 SheenChair(CC0), GlamVelvetSofa(Eric Chadwick·Wayfair, CC BY 4.0).
- 머리 모양 손질(v3.38): 웨이브·길이 차이·가장자리 처리(크롭 제외 9종).
- 머리선·옆머리(v3.37): 이마 선을 내리고 관자놀이를 채움.
- 미형 얼굴 기준(v3.36): 작은 코·갸름한 턱·눈꼬리 올림, 변주 폭 축소.
- 얼굴 이목구비(v3.35): 홍채 결·눈꺼풀 주름·눈썹 폭·입술 윤곽, 눈 크기 조정.
- 스타일화 캐릭터 시험판(stylized/, 본 게임과 별개): 툰 셰이딩·윤곽선·그린 질감으로 만든 캐릭터 만들기 화면.
- 옷 두께(v3.34): 셔츠·조끼·바지를 몸에서 띄우고 볼록한 굴곡을 깎은 면 위로 지나가게 해 윤곽이 덜 비친다.
- 머리카락·피부(v3.33): 머리카락을 가는 카드로 다시 짜고, 피부에 눈가·입가 그늘을 넣었다.
- 모자·소품(v3.28): 챙 모자가 눈을 가리지 않고, 앞치마·가죽 가방·망토·두건이 직업에 맞게 NPC에게 붙는다. 술집·여관·상점 1층 벽엔 허리판이 있다.
- 집 안으로 들어가기(v3.23): 벽·문·계단·2층(오두막·집·큰 집), 지붕·위층을 감추는 단면 보기, 집터 비우기
- 집·모자·짚단(v3.22): 기와 층 지붕, 벽 빛깔·덧문·꽃 상자·집 변형, 평민 모자, 짚결 짚단
- 풀 빛깔·먼 능선(v3.21): 풀 채도·포기별 빛깔, 섬 바깥 산줄기
- 퀘스트 자동 진행(v3.20): 메뉴 「📜 봇이 퀘스트까지」, 못 하는 단계에서는 까닭을 알리고 멈춤, tools/autoquest.js
- 풀밭 손질(v3.19): 풀을 가는 잎 셋짜리 포기로, 포기 수 조정
- 화면 정리 1차(v3.18): HUD 이모지를 선 아이콘으로, 가로 폰 전투 단추·메뉴 배치
- 식생·해안 장식(v3.17): 모래풀·고사리·몽돌·큰 바위, 새 해안·강가·산비탈 배치, 높은 산의 바위 칠·나무 한계선
- 높은 산과 강(v3.16): 산 40~95m(terrain.mountains)와 산기슭에서 바다로 가는 강(terrain.rivers, 걸어서 건넘, 화면 물띠), 서식지를 다시 확인하는 이주
- 분해·탐사(v3.10): 만든 장비를 풀어 재료 20~40% 돌려받기, 탐사 도구 셋으로 주변 산지 찾기
- 달무리 만(v3.6): 들쭉날쭉한 해안선의 새 섬, 7장, 소금·진주, 원정 「달무리 선돌 아래」
- 맵 꾸미기(v3.5): 마을·들판·명소·물가 소품(화면 전용), 가로등 고리
- 길잡이 돌과 탈것(v3.2): 마을·쉼터 16곳 길잡이 돌로 건너뛰기, 마구간에서 산 탈것을 V로 불러 타기, 안장·편자
- 서브퀘스트와 레벨 난이도(v3.1): 서브퀘스트 18개, 퀘스트마다 권장 레벨과 색, 레벨 차이가 피해에 들어간다
- 멀티 시험(v3.0): Node 서버 하나에 2~8명이 붙어 같은 섬을 돈다. 서로 보이고 말할 수 있다
- 영지전(v2.7): 조합으로 본섬 마을에 선전포고하고 전쟁 물자를 모아 공성으로 깃발을 차지한다. 영지는 세금·수수료 혜택을 준다
- 필드 PvP(v2.6): 깃발을 올리거나 분쟁 구역에 들면 다른 세력 개척자와 겨룬다. 쓰러지면 재료 일부를 빼앗긴다
- 소리(v2.5): 생활·싸움 효과음, 파도·바람·새·풀벌레 환경음, 지역·밤·싸움에 따라 바뀌는 배경 음악
- 생활 스킬 완성(v2.4): 낚시·약제·석공·장신구·공예, 밤에 피는 달맞이풀, 물약(G), 반지·목걸이, 화살
- 원정과 전투 레벨(v2.3): 전투 레벨·능력치, 원정 넷과 동료, 설계도로 만드는 안개강 장비
- 안개 속 등불(v2.0): 고운 글꼴과 금빛 테의 창, 둥근 지도, 대화 초상화와 대화 카메라, 계절 입자(꽃잎·반딧불·낙엽·눈), 빛내림
- 계절·장날·생일 잔치(v1.8): 계절마다 나는 것과 풍경이 바뀌고, 7일마다 장날, 이웃의 생일엔 잔치
- 단짝과 생일(v1.7): 친한 사이의 답례, 단짝 사냥꾼과 같이 사냥, 단짝 장꾼·뱃사공·대장장이 할인, 마을 사람 생일
- 정(v1.6): 마을 사람과 호감도를 쌓는다. 인사·선물·의뢰로 단계가 오르면 말이 바뀌고, 정표 가구를 주는 마음의 부탁이 열린다
- 하루를 사는 사람들(v1.5): 마을 사람이 하루 동안 옮겨 다니고, 연작·세력 의뢰·오늘의 부탁, 끝내면 말이 바뀐다
- 사람들의 섬(v1.4): 새 마을 셋, 주막·사냥꾼 쉼터 같은 머무는 곳, 마을 사람 27명, 부가 의뢰 25개
- 안개의 심장(v1.3): 6장 7개로 메인 이야기 한 매듭, 첫 등지기, 영토 씨앗
- 활과 지팡이(v1.2): 화살·마력탄·화염/서리, 마나, 스킬마다 다른 동작
- 무기와 숙련(v1.1): 검과 방패·대도끼·창·망치, 무기마다 두 갈래 트리, 1·2·3 스킬, X 무기 바꾸기, Esc/☰ 메뉴
- 화면 정비(v1.0): 상태 카드, 휴대폰 바텀시트, 아이콘 칸, 색 보정
- 불과 서리 능선(v0.9): 갈대 나루에서 배로 오간다. 잿빛 능선·서리 설원, 파수꾼 둘, 5장 8개
- 조합(v0.8.1): 게시판에서 세우거나 든다. 날마다 일감 둘을 함께 채우고 창고를 같이 쓴다. 사람이 넷보다 적으면 AI 개척민이 빈자리를 채운다
- 모바일: 왼쪽 엄지로 이동 · 오른쪽 끌기로 시점 · 두 손가락으로 거리 · 손 단추로 상호작용

## 구조

```
core/          순수 시뮬레이션 (화면 코드 금지 · Math.random 금지)
  game.js      진입점: createGame / loadGame / dispatch / advance
  commands.js  명령 검증·실행 (MOVE MOVE_INPUT GATHER CRAFT EAT STORE TAKE SET_AUTOPILOT RECALL
               MARKET_SELL MARKET_BUY MARKET_CANCEL MARKET_DUMP ORDER_DELIVER REPAIR
               EQUIP UNEQUIP ATTACK DODGE BLOCK SKIN SET_HOME SHIP CONTRIBUTE
               TALK QUEST_ACCEPT QUEST_USE QUEST_TRACK)
  market.js    거래소: 마을마다 따로인 호가창·체결·수수료(명성 할인)·시세, 수리비
  settlements.js 정착지: 인구·번영도·수요, 마을 사업, 작업대 유지비, 운송비
  orders.js    주문 게시판(마을마다 의뢰 붙이기·납품)
  terrain.js   절차 생성 지형 (코어와 화면이 같이 쓴다)
  formulas.js  산출·스탯 공식
  systems/     틱마다 도는 시스템 (이동·채집, 제작 대기열, 노드, 산지, 집중력, AI, 섬 경제, 전투, 짐승·약탈단, 퀘스트)
  ai/          개척민·페르소나 봇, 싸움 요령(fighter.js)
  ai/          AI 개척민 정책 (플레이어와 같은 명령만 쓴다)
  net.js       멀티(v3.0): 결정적 록스텝 — 틱 묶음(ops: join·leave·cmd)을 모두가 같은 순서로 적용
server/        멀티 시험 서버(v3.0): index.js 권위 서버·정적 파일, ws.js 바깥 패키지 없는 WebSocket
data/          JSON 정의 (아이템·레시피·노드·스킬·지역·작업대·AI·페르소나·마을 사업·짐승·NPC·퀘스트·설정)
client/game/   3D 화면 (Three.js): 카메라·입력·HUD·미니맵, 노드·마을·캐릭터·효과 그리기
  gfx/         하늘·안개·후처리·화질 단계, 절차 생성 텍스처, 지형·바다·풀밭·장식 식물
  models/      모형 만들기(자원 노드·마을·캐릭터). 사람이 만든 3D 파일 없이 코드로 만든다
client/debug/  엔진 점검판
vendor/three/  Three.js 묶음 파일
tools/         테스트, 헤드리스 실행기, 페르소나 자동 플레이, 섬 경제 점검
docs/          진행 현황, 패치별 규격(v0.3 전투·v0.4 정착지), 페르소나 플레이 원본
```

## 지키는 규칙

1. 모든 행동은 명령이다. 화면과 AI는 상태를 직접 고치지 않는다.
2. 상태는 그대로 JSON이 되는 순수 데이터다. 장애물 격자처럼 상태에서 나오는 값은 저장하지 않는다.
3. 난수는 코어의 시드 RNG만 쓴다. 시드가 같으면 결과도 같다.
4. 재료 차감과 결과 지급은 한 번에 끝낸다.
5. 데이터 구조가 바뀌면 `core/save.js`에 마이그레이션을 더한다.
6. 페이지는 검색에 노출하지 않는다. 새 HTML에도 `<meta name="robots" content="noindex, nofollow, noarchive">`를 넣는다.
   robots.txt로 막지 않는다. 막으면 검색엔진이 이 태그를 읽지 못한다.
7. 패치마다 페르소나 자동 플레이를 돌리고, 결과를 패치노트 후기와 `docs/playtests/`에 남긴다.

## 글꼴

- 프리텐다드(Pretendard), 고운바탕(Gowun Batang): SIL Open Font License 1.1. 파일과 라이선스는 `vendor/fonts/`에 있다.
- 물건 아이콘: 이 저장소의 `tools/icons/items.py`가 그린다(`python3 tools/icons/items.py`). 결과는 `client/assets/icons/items.svg`.
- 틀 아이콘: Lucide(ISC). 쓰는 것만 `client/game/icons.js`에 옮겼고, 라이선스는 `vendor/icons/`에 있다.

## 홍보물 만들기
`python3 -m http.server 8790`을 켠 뒤 `tools/promo/film.py`로 장면을 찍고 `tools/promo/edit.py`로 엮는다. 쓰는 법은 두 파일 첫머리에 있다.
브라우저 하나가 메모리를 약 4GB 쓰니 한꺼번에 둘까지만 띄운다. 음악은 `tools/promo/music.html`이 게임 작곡 코드로 만든다.
