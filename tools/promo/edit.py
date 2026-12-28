"""홍보 영상 편집: film.py가 뽑은 프레임 + cards.html 글자판 + music.html 음악 → mp4.
쓰는 법: python3 tools/promo/edit.py PORT 프레임폴더 음악.wav 결과.mp4 [wide|tall]
REUSE=1이면 앞서 만든 장면을 다시 쓴다(결과.mp4.tmp에 남아 있다).
장면 길이는 음악 마디에 맞춘다(앞 76bpm, 싸움 114bpm). 12장으로 찍은 장면은 사이 장을 지어 24장으로 만든다.
"""
import asyncio, glob, os, subprocess, sys
from urllib.parse import urlencode
from playwright.async_api import async_playwright

PORT, SRC, WAV, OUT = sys.argv[1:5]
KIND = sys.argv[5] if len(sys.argv) > 5 else 'wide'
W, H = (1920, 1080) if KIND == 'wide' else (1080, 1920)
FAST = 24
A, B = 240 / 76, 240 / 114  # 마디 길이(초)
END = {'p': '섬이 당신을 기다린다', 'small': 'PC 웹 브라우저에서 플레이 · 실제 게임 화면'}
# (장면, 길이, 자막). 같은 자막이 이어지면 한 번만 뜨고 진다
WIDE = [
    ('dawn', A, '지도에 없는 섬에 떠밀려 왔다'), ('beach', A, '첫걸음은 표류목 줍기부터'),
    ('pick', A / 2, '줍고'), ('craft', A / 2, '만들고'), ('talk', A, '섬사람들과 이야기하고'),
    ('leaf', A, '숲을 헤치고'), ('town', A, '마을을 일으킨다'), ('map', A * 2, '섬 전체에서 발밑까지, 지도 한 장'),
    ('camp', B * 2, '검은 돛 약탈단'), ('ride', B, '달리고'), ('snow', B, '눈 덮인 등불탑'), ('imugi', B * 2, '늪의 이무기'),
    ('ember', B, '불의 파수꾼'), ('ship', B, '안개 너머로'), ('heart', A, '그리고, 안개의 심장'), ('night', A * 2 + 1.2, END),
]
TALL = [
    ('dawn', B, '지도에 없는 섬에 떠밀려 왔다'), ('ride', B, '달리고'), ('camp', B * 2, '맞서 싸우고'), ('imugi', B * 2, '늪의 이무기를 넘어'),
    ('heart', B, '안개의 심장으로'), ('night', 4.6, END),
]
CUTS = WIDE if KIND == 'wide' else TALL
TMP = OUT + '.tmp'
os.makedirs(TMP, exist_ok=True)

async def cards():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/opt/pw-browsers/chromium'))
        pg = await b.new_page(viewport={'width': W, 'height': H})
        for i, (name, _, t) in enumerate(CUTS):
            q = {'logo': 1, 'top': 7 if KIND == 'wide' else 11, **t} if isinstance(t, dict) else {'line': t, **({'up': 1} if name in ('beach', 'craft', 'map') else {})}  # 게임 단추가 보이는 장면은 자막을 위로
            await pg.goto(f'http://127.0.0.1:{PORT}/tools/promo/cards.html?{urlencode(q)}')
            await pg.evaluate('document.fonts.ready')
            await pg.screenshot(path=f'{TMP}/c{i:02d}.png', omit_background=True)
        await b.close()

def run(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)

def clip(i):
    name, sec, text = CUTS[i]
    if os.environ.get('REUSE') and os.path.exists(f'{TMP}/v{i:02d}.mp4'): return  # REUSE=1: 이미 만든 장면은 다시 쓰고 이어 붙이기만 한다
    files = sorted(glob.glob(f'{SRC}/{name}/*.jpg'))
    fps = FAST if name in ('pick', 'camp', 'ride', 'imugi', 'ember') else 12  # 움직임이 큰 장면만 24장으로 찍었다
    n = round(sum(c[1] for c in CUTS[:i + 1]) * 24) - round(sum(c[1] for c in CUTS[:i]) * 24)  # 반올림이 쌓이지 않게
    vf = []
    if fps == 12: vf.append('minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1' if name not in ('beach', 'craft') else 'fps=24')
    vf += [f'scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos', f'crop={W}:{H}', 'unsharp=5:5:0.45', 'tpad=stop_mode=clone:stop_duration=3', 'setsar=1']
    first = i == 0 or CUTS[i - 1][2] != text
    last = i == len(CUTS) - 1 or CUTS[i + 1][2] != text
    d = n / 24
    fade = ['format=rgba', 'loop=-1:1:0', 'fps=24']
    logo = isinstance(text, dict)
    if first: fade.append(f'fade=in:st={0.9 if logo else 0.12}:d={1.0 if logo else 0.3}:alpha=1')
    if last and not logo: fade.append(f'fade=out:st={max(0, d - 0.3):.3f}:d=0.25:alpha=1')
    end = ''
    if i == 0: end = ',fade=in:st=0:d=0.8'
    if i == len(CUTS) - 1: end = f',fade=out:st={d - 1.1:.3f}:d=1.1'
    fc = f"[0:v]{','.join(vf)}[v];[1:v]{','.join(fade)}[t];[v][t]overlay=shortest=0:format=auto{end},format=yuv420p[o]"
    run('-framerate', str(fps), '-i', f'{SRC}/{name}/%04d.jpg', '-i', f'{TMP}/c{i:02d}.png', '-filter_complex', fc, '-map', '[o]', '-frames:v', str(n), '-r', '24', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', f'{TMP}/v{i:02d}.mp4')

asyncio.run(cards())
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(3) as ex: list(ex.map(clip, range(len(CUTS))))
open(f'{TMP}/list.txt', 'w').write(''.join(f"file 'v{i:02d}.mp4'\n" for i in range(len(CUTS))))
total = round(sum(c[1] for c in CUTS) * 24) / 24
start = 0 if KIND == 'wide' else A * 8 - B  # 세로 영상은 싸움 음악이 드는 데부터 쓴다
run('-f', 'concat', '-safe', '0', '-i', f'{TMP}/list.txt', '-ss', f'{start:.3f}', '-i', WAV, '-map', '0:v', '-map', '1:a', '-t', f'{total:.3f}',
    '-af', f'afade=in:st=0:d=0.15,afade=out:st={total - 1.6:.3f}:d=1.6,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000', '-c:v', 'libx264', '-crf', '22', '-maxrate', '12M', '-bufsize', '24M', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', OUT)
print(OUT, f'{total:.1f}초')
