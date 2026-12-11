# shots — 장면 촬영 세트(v3.57)

그래픽 패치마다 같은 장면을 찍어 전후를 견주고 채점한다(그래픽 로드맵 "장면 30곳").

```
python3 -m http.server 8765 --bind 127.0.0.1 &      # 저장소 뿌리에서
python3 tools/shots/shoot.py /tmp/shots/A 8765          # scenes.json 전부(34곳, 약 10분)
python3 tools/shots/shoot.py /tmp/shots/A 8765 tools/shots/scenes.json beach,town
```

- 옛 판과 견줄 땐 `git worktree add /tmp/wt <커밋>` 뒤 거기서 8766으로 서버를 띄워 같은 명령을 돌린다.
- scenes.json: name, x, z, yaw, pitch, dist, wait(ms). x로 섬이 정해진다(0~ 난파 해안, 1000~ 늪 기슭, 2000~ 능선, 3000~ 심장, 4000~ 달무리).
- 아직 없는 장면: 집 안, 전투, 밤 마을.

## v3.59에서 더한 것
- 환경 변수: `GFX`(화질 단계, 기본 high), `VW`·`VH`(창 크기, 기본 960×600), `SHOT_T`(게임 시각 초, 기본 120).
  화질이 높을수록 그리기가 느려 게임 시계가 덜 간다. 시각을 고정해야 빛·안개가 같은 상태로 견줘진다.
- 최고 화질은 swiftshader에서 34곳에 40분 남짓 걸린다.
- `python3 tools/shots/perf.py 8765 [화질] [all]`: 장면마다 그리기 호출·삼각형·기하·질감 수(다섯 섬).
