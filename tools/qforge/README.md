# qforge — Quaternius 캐릭터를 게임 묶음으로 (v3.51)

Quaternius의 CC0 무료판 두 팩을 게임 캐릭터 묶음(`client/assets/char/qt_*`)으로 바꾼다.
원본 zip은 저장소에 넣지 않는다. quaternius.itch.io에서 받는다.

- Universal Base Characters [Standard]: Superhero 남·여 몸(머리만 씀), 머리 모양 6·눈썹
- Modular Character Outfits - Fantasy [Standard]: 농부(Peasant)·레인저(Ranger) 남·여 옷(손 피부 포함)

무료판에는 Regular·Teen 몸과 나머지 옷 10벌이 없다(유료 Source판).

## 하는 일

1. glTF를 정지 자세(T자, UE 마네킹 65뼈)로 입힌다(`gltf.py`).
2. 몸통·목 마디 방향을 옛 몸(`pioneer_m|f.json`)의 쉼자세에 맞추고, 목·머리를 뒤로 14°·12° 젖힌다.
   동작(clips.json)은 옛 몸 기준이라 그대로 두면 서 있을 때 고개가 푹 숙는다.
3. 팔·다리를 옛 몸의 뼈 방향으로 내리고, 오른손 주먹·왼손 반쯤 쥔 손을 만든다. 65뼈 선형 혼합 스키닝.
4. 무게를 게임 뼈 19개로 모은다(손가락→손, ball→발, spine_02·03→가슴).
5. 머리는 Superhero 몸에서 머리·목 무게가 0.5 넘는 면만 떼어 옷 위에 얹는다(머리·척추 관절 자리가 같다).
6. 질감은 webp로 줄인다. 게임 질감 읽개가 그림을 뒤집어 올려 uv의 v를 뒤집는다. 법선 지도는 DirectX 방식(초록 반전)이다.

## 결과

| 묶음 | 내용 |
| --- | --- |
| `qt_m`·`qt_f` | 뼈 19, 머리(skin)·눈썹·눈알, 기본 옷(농부: chest_base·손·legs_base), 기본 머리카락 |
| `qt_*-light` | 레인저(head_light 두건·chest_light·손·legs_light) |
| `qt_*-hair-*` | 머리 모양(남: 짧은 가르마·스포츠·긴 머리·수염, 여: 긴 머리·번·짧은 머리·가르마) |

갑옷 종류 대응(무료판 한도): 경갑·로브 → 레인저, 마을 겉옷 → 농부, 중갑 몸통 → 기존 전신 갑옷(knight).

## 실행

```
python3 tools/qforge/qforge.py 'Universal Base Characters[Standard]' 'Modular Character Outfits - Fantasy[Standard]' client/assets/char [m|f]
```

두 몸 합쳐 약 10초. 환경 변수 `QF_NECK`·`QF_HEAD`(젖히는 각도, 도), `QF_TORSO=0`(몸통 맞춤 끄기).
줄 세우기 확인: `python3 -m http.server 8765` 뒤 `tools/qforge/look.html?set=outfits|hairs|hats|close&i=0`.
게임에서 옛 몸으로 견주려면 주소에 `?mhchar`를 붙인다.
