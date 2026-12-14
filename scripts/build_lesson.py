"""Engrave and synthesize a self-contained, four-bar guitar exercise.

The score is original. Rendering uses only ReportLab's built-in text faces,
the Pillow default font, a synthesized string and vector drawing commands.
"""
import json
import math
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from bundle import DIST, DEMO, bundle
from engraving import Canvas, Ink, bends, isbend, isleg, legato, size, slide, stems, y

WIDTH, HEIGHT, TOP = 1280, 426, 648
SR, FPS = 48000, 30
OPEN = (0, 64, 59, 55, 50, 45, 40)
STRINGS = 'eBGDAE'
BG, INK, MINT, AMBER = '#0c2228', '#fcfbef', '#8af1d0', '#ffb47a'
OUTPUT = DIST / 'media' / DEMO
ROOT = DIST.parent
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')


def events(phrase, bar, step):
    if not math.isfinite(step) or step <= 0:
        raise ValueError('Use a positive finite tempo')
    if len(phrase['notes']) != 8:
        raise ValueError('This example uses eight eighth notes per bar')
    row = []
    for j, (string, fret, fx) in enumerate(phrase['notes']):
        if not (1 <= string <= 6 and 0 <= fret <= 12):
            raise ValueError('Note outside the example neck')
        if fx not in ('', '~', 'h', 'p', '/', '↓', 'rb1', 'b1r'):
            raise ValueError(f'Unknown example technique {fx}')
        if fx in ('h', 'p', '/', '↓'):
            if not j or row[-1]['ns'][0][0] != string:
                raise ValueError('A slur must connect notes on one string')
            diff = fret - row[-1]['ns'][0][1]
            if diff == 0 or (diff > 0) != (fx in ('h', '/')):
                raise ValueError('Slur direction does not match frets')
        x = 110 + 142*j
        start = (bar*8 + 4 + j)*step
        row.append(dict(index=bar*8+j, ns=[(string, fret)], fx=fx, x=x, xend=x+142,
                        t=start, stop=start+step, time=j/2, k=1, dot=0,
                        triplet=None, pre=fx.startswith('rb'), **{'next': x+142}))
    return row


def draw_tab(canvas, row, title, number, bpm, white=False):
    g = Ink(canvas, white)
    g.rect(0, 0, WIDTH, HEIGHT)
    g.rect(0, 0, WIDTH, 48, g.band)
    g.text(33, 24, f'{number:02d}    /    {title}', 22, 'D', g.ink, 'l')
    g.text(1247, 24, f'E STANDARD      /      {bpm} BPM      /      4/4', 18, 'D', g.tag, 'r')
    for st, label in enumerate(STRINGS, 1):
        g.line(66, y(st), 1246, y(st), 1.4, g.staff)
        g.text(33, y(st), label, 21, 'N', g.dim)
    for x in (66, 1246):
        g.line(x, y(1), x, y(6), 2, g.staff)
    stems(g, row)
    for j, e in enumerate(row):
        if isbend(e) or e['fx'].startswith('rb'):
            e['returnx'] = bends(g, row, j, number)
        if isleg(e):
            legato(g, row, j)
        if e['fx'] in ('/', '↓'):
            slide(g, row, j)
        if e['fx'] == '~':
            g.wave(e['x']-8, e['xend']-20, 87)
    for e in row:
        st, fret = e['ns'][0]
        w = size(e, st)+1
        g.rect(e['x']-w, y(st)-14, 2*w, 28, g.bg)
        g.text(e['x'], y(st), str(fret), 28)
    g.text(32, 403, 'FIRST LIGHT    /    FRETROOM', 14, 'D', g.dim, 'l')
    g.text(1247, 403, 'SLIDE   sl.       HAMMER   H       PULL   P       PRE-BEND   vertical arrow',
           14, 'D', g.dim, 'r')


def position(row, j, phase):
    """Return finger position and bend in semitones, shared by video and audio."""
    st, fret = row[j]['ns'][0]
    fx = row[j]['fx']
    v = np.zeros_like(phase, dtype=float)
    f = v + fret
    if j+1 < len(row) and row[j+1]['fx'] in ('/', '↓'):
        target = row[j+1]['ns'][0][1]
        a = np.clip((phase-.54)/.46, 0, 1)
        f = fret + (target-fret)*a*a*(3-2*a)
    if fx == 'rb1':
        v = np.interp(phase, [0, .16, .54, 1], [2, 2, 0, 0])
    elif fx == 'b1r':
        v = np.interp(phase, [0, .29, .58, .91], [0, 2, 2, 0])
    elif fx == '~':
        v = .23*np.sin(2*np.pi*phase)**2*np.sin(4*np.pi*phase)
    return st, f, v


def sound(rows, step, path):
    """Damped partials, lighter legato attacks and two quiet count-in clicks."""
    length = round(SR*step*(4+8*len(rows)))
    audio = np.zeros(length)
    click_t = np.arange(round(SR*.055))/SR
    for i in (0, 2):
        start = round(i*step*SR)
        click = .14*np.sin(2*np.pi*1260*click_t)*np.exp(-90*click_t)
        audio[start:start+len(click)] += click
    for row in rows:
        carry = 0
        for j, e in enumerate(row):
            start, stop = round(SR*e['t']), round(SR*e['stop'])
            t = np.arange(stop-start)/SR
            st, f, v = position(row, j, t/step)
            hz = 440*2**((OPEN[st]+f+v-69)/12)
            slurred = e['fx'] in ('h', 'p', '/', '↓')
            nxt = j+1 < len(row) and row[j+1]['fx'] in ('/', '↓', 'h', 'p')
            phase = np.cumsum(hz)*(2*np.pi/SR) + (carry if slurred else 0)
            carry = phase[-1]
            wavelet = np.zeros_like(t)
            for k in range(1, 15):
                decay = np.exp(-(2.9+.31*k)*t)
                wavelet += math.sin(k*.79)*k**(-1.2)*decay*np.sin(k*phase)
            attack = 1 - (.68 if slurred else 1)*np.exp(-t/.002)
            release = 1 if nxt else np.minimum(1, (step-t)/.022)
            audio[start:stop] = wavelet*attack*release*(.72 if slurred else 1)
    # Small room reflections, then a peak limit before integer conversion.
    for delay, gain in ((.031, .10), (.067, .05), (.127, .035)):
        k = int(SR*delay)
        audio[k:] += gain*audio[:-k]
    audio[-2400:] *= np.linspace(1, 0, 2400)
    with wave.open(str(path), 'wb') as out:
        out.setparams((1, 2, SR, 0, 'NONE', ''))
        out.writeframes(np.rint(audio*.84*32767/np.max(np.abs(audio))).astype('<i2').tobytes())


def font(size):
    return ImageFont.load_default(size=size)


def x_at(fret):
    return 112+1090*(1-2**(-fret/12))/.5


def neck(name, number, total):
    im = Image.new('RGB', (WIDTH, TOP), '#07191e')
    pen = ImageDraw.Draw(im)
    pen.text((66, 55), 'F R E T R O O M    /    S T U D Y   0 1', font=font(19), fill=MINT)
    pen.text((62, 97), name, font=font(58), fill=INK)
    pen.text((1211, 68), f'{number:02d}   /   {total:02d}', anchor='rm', font=font(25), fill=INK)
    pen.rounded_rectangle((42, 218, 1238, 548), radius=22, fill='#143239')
    for fret in range(13):
        x = x_at(fret)
        pen.line((x, 242, x, 523), fill='#718d90' if fret else '#dcdaca', width=3 if fret else 7)
        center = (x_at(fret-1)+x)/2
        if fret:
            pen.text((center, 573), str(fret), anchor='mm', font=font(21), fill='#b2c8c6')
        if fret in (3, 5, 7, 9, 12):
            for yy in ([304, 461] if fret == 12 else [382]):
                pen.ellipse((center-7, yy-7, center+7, yy+7), fill='#496765')
    for i, label in enumerate(STRINGS):
        yy = 252+52*i
        pen.line((112, yy, 1202, yy), width=i//2+1, fill='#c9d3ca')
        pen.text((75, yy), label, anchor='mm', font=font(22), fill=INK)
    return im


def export(data):
    step = 30/data['bpm']
    rows = [events(p, j, step) for j, p in enumerate(data['phrases'])]
    if not rows:
        raise ValueError('No phrases')
    duration = step*(4+len(rows)*8)
    cards = OUTPUT/'cards'
    cards.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as folder:
        tmp = Path(folder)
        pdf = Canvas(str(OUTPUT/'first-light.pdf'), pagesize=(842, 595), invariant=1)
        pdf.setTitle('First Light | Fretroom')
        pdf.setAuthor('Fretroom')
        tabs, necks, phrases = [], [], []
        text = ['First Light · E A D G B E · 4/4 · '+str(data['bpm'])+' BPM',
                'H 击弦   P 勾弦   sl./ 上滑   sl.\\ 下滑   ~ 揉弦   pre1↓ 预推全音再放回   ⤴1↓ 全音推放', '']
        marks = {'h': 'H', 'p': 'P', '/': 'sl./', '↓': 'sl.\\', 'rb1': 'pre1↓', 'b1r': '⤴1↓'}
        for i, (p, row) in enumerate(zip(data['phrases'], rows)):
            base = tmp/f'line-{i}'
            c = Canvas(str(base)+'.pdf', pagesize=(WIDTH, HEIGHT))
            c.translate(0, HEIGHT)
            draw_tab(c, row, p['name'], i+1, data['bpm'])
            c.save()
            subprocess.run(['pdftoppm', '-singlefile', '-r', '90', '-png',
                            str(base)+'.pdf', str(base)], check=True)
            tab = Image.open(base.with_suffix('.png')).convert('RGB').resize(
                (WIDTH, HEIGHT), Image.Resampling.LANCZOS)
            tab.save(cards/f'card-{i+1:03d}.png')
            tabs.append(tab)
            necks.append(neck(data['title'], i+1, len(rows)))
            pdf.saveState()
            pdf.translate(30, 566-i%2*277)
            pdf.scale(.61, .61)
            draw_tab(pdf, row, p['name'], i+1, data['bpm'], True)
            pdf.restoreState()
            if i%2 or i == len(rows)-1:
                pdf.showPage()
            phrases.append([row[0]['t'] if i else 0, p['title'], i+1, p['hint'], False])
            text.extend([f"{i+1:02d}  {p['title']}", p['hint']])
            text.append(('   '+''.join(marks.get(e['fx'], e['fx']).center(6) for e in row)).rstrip())
            for st, string in enumerate(STRINGS, 1):
                text.append(string+' |'+''.join(str(dict(e['ns']).get(st, '')).center(6, '-')
                                               for e in row)+'|')
            text.append('')
        pdf.save()
        (OUTPUT/'first-light.txt').write_text('\n'.join(text), encoding='utf-8')
        sound(rows, step, tmp/'lesson.wav')
        args = [FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo',
                '-s', f'{WIDTH}x{TOP+HEIGHT}', '-pix_fmt', 'rgb24', '-r', str(FPS),
                '-i', '-', '-i', str(tmp/'lesson.wav'), '-c:v', 'libx264', '-preset',
                'fast', '-crf', '17', '-g', str(FPS), '-pix_fmt', 'yuv420p',
                '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
                str(OUTPUT/'first-light.mp4')]
        with subprocess.Popen(args, stdin=subprocess.PIPE) as ff:
            for frame in range(round(FPS*duration)):
                beat = frame/FPS/step-4
                n = min(max(math.floor(beat+1e-8), 0), 8*len(rows)-1)
                i, j = divmod(n, 8)
                row = rows[i]
                im = Image.new('RGB', (WIDTH, TOP+HEIGHT))
                im.paste(necks[i])
                im.paste(tabs[i], (0, TOP))
                pen = ImageDraw.Draw(im)
                for k in range(8):
                    x = 840+48*k
                    pen.rounded_rectangle((x, 123, x+34, 132), 4, fill=MINT if beat>=0 and k<=j else '#325156')
                if beat < 0:
                    pen.text((1211, 181), f'Ready    {math.ceil(-beat/2)}', anchor='rm',
                             font=font(24), fill=AMBER)
                else:
                    st, f, v = position(row, j, beat-n)
                    x = x_at(max(0, f-.42))
                    yy = 252+52*(st-1)-v*10
                    pen.ellipse((x-22, yy-22, x+22, yy+22), fill=MINT)
                    pen.text((x, yy), str(row[j]['ns'][0][1]), font=font(24), fill=BG, anchor='mm')
                    xx, yy = row[j]['x'], TOP+y(st)
                    pen.rounded_rectangle((xx-21, yy-16, xx+21, yy+16), 4, fill=MINT)
                    pen.text((xx, yy), str(row[j]['ns'][0][1]), font=font(24), fill=BG, anchor='mm')
                pen.line((0, TOP-2, round(WIDTH*frame/(FPS*duration)), TOP-2), fill=MINT, width=3)
                ff.stdin.write(im.tobytes())
            ff.stdin.close()
            if ff.wait():
                raise RuntimeError('FFmpeg could not encode the lesson')
    files = []
    for suffix, kind, label in [('mp4','video','同步指板与 TAB'), ('pdf','pdf','打印谱'),
                                ('txt','text','文字六线谱')]:
        files.append(dict(url=f'media/{DEMO}/first-light.{suffix}', kind=kind,
                          label=label, name=f"First Light.{suffix}"))
    meta = dict(id=DEMO, title=data['title'], artist='Fretroom', version='原创练习 · 01',
                style='Blues', category='单音练习', bpm=data['bpm'], duration=duration, offset=0,
                art=f'media/{DEMO}/cover.svg', notation='fretroom-v1', theme='seafoam',
                revision='1', tuning='标准调弦', strings='E A D G B E', phrases=phrases,
                groups=[[p['title'], i+1] for i,p in enumerate(data['phrases'])],
                files=files, cards=True, info='每句一小节。听两拍预备，跟着指板练滑弦、击勾和推弦。')
    (OUTPUT/'score.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    bundle(demo_only=True)


if __name__ == '__main__':
    export(json.loads((ROOT/'examples'/'first-light.json').read_text(encoding='utf-8')))
