# natforge — Quaternius 자연·마을 팩을 게임 묶음으로 (v3.52)

원본 zip은 저장소에 넣지 않는다. quaternius.itch.io에서 받는다(무료 Standard판, CC0).

- Stylized Nature MegaKit [Standard] → `natforge.py` → `client/assets/nature/`(nature.glb·질감 webp)
  - v3.56: 굽은 나무(TwistedTree_1·3·5)·마른 나무(DeadTree_1·2·4)를 더한다. 줄기는 가까운 판 12cm, 먼 판 50cm 격자로 묶고, 굽은 나무 잎 열쇠는 `leafTwisted`(질감은 leafBush를 함께 씀).
- Medieval Village MegaKit [Standard] → `vtexpack.py` → `client/assets/ter/vk_roof|vk_stone|vk_plaster_{c,n,o}.webp`

## 하는 일
1. 고른 모형만 한 glb에 담는다. 맨 위 노드 = 모형, 아래 노드 이름 끝 `__열쇠` = 게임 재질(natkit.js).
2. 나무는 먼 판(`_far`)도 만든다. 줄기는 0.3m 격자로 꼭짓점을 묶고, 잎 카드는 절반만 남겨 1.35배로 키운다.
3. 질감 색을 차분하게 누른다(반실사 절충, 사용자 결정 2026-12-10). 빨강·파랑 잎은 밝기만 남기고 풀빛으로.
4. 마을 질감은 높이를 색 밝기의 결로 어림해 게임 사진 재질 묶음(c·n·o)으로 쓴다. 노멀은 팩의 `Normals Godot-Unity`(GL).

## 실행
```
python3 -I tools/natforge/natforge.py '<Nature 팩>/glTF' client/assets/nature
python3 -I tools/natforge/vtexpack.py '<Village 팩>/Textures'
```
줄 세우기: `python3 -m http.server 8765` 뒤 `tools/natforge/look.html?set=trees|small&only=bark`.
게임에서 예전 나무로 견주려면 주소에 `?nonat`.

## vkforge.py (v3.53)
Medieval Village MegaKit 무료판의 창틀·덧문·문틀·굴뚝·덩굴·울타리 모듈 27개를 `client/assets/village/village.glb`와 질감(vk*.webp)으로 묶는다.
노드 이름 끝 `__열쇠`가 게임 재질(vkTrim·vkMetal·vkVine·vkStone·vkRock, 유리는 window). 읽개는 `client/game/models/vkit.js`.

    python3 -I tools/natforge/vkforge.py "<팩>/Medieval Village MegaKit[Standard]" client/assets/village

## phtex.py (v3.54)
Poly Haven 질감(CC0)의 diff·nor_gl·rough·ao·disp 1k jpg를 게임 사진 재질 `ter/<이름>_c|n|o.webp`로 바꾼다.

    python3 -I tools/natforge/phtex.py <받은 폴더> cobble 0.8 0.95
