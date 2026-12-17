"""Build the offline JS index. The optional local index is ignored by Git."""
import argparse
import json
import math
import re
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / 'dist'
DEMO = 'first-light'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def score_package(path):
    song = json.loads(path.read_text(encoding='utf-8'))
    folder = path.parent.resolve()
    key = song['id']
    require(re.fullmatch('[a-z0-9-]+', key) and key == path.parent.name, 'Check song ID')
    require(folder.parent == (DIST / 'media').resolve(), 'Song folder must be inside media')
    require(isinstance(song['title'], str) and song['title'].strip(), 'Missing title')
    require(song['notation'] and song['theme'], 'Specify the notation and the theme')
    duration = song['duration']
    require(math.isfinite(duration) and duration > 0, 'Missing duration')

    def asset(relative):
        file = (DIST / relative).resolve()
        require(file.is_relative_to(folder) and file.is_file(), f'Bad asset {relative}')
        return file

    for name in ['art', 'banner']:
        relative = song.get(name)
        if not relative:
            continue
        # Release ZIPs keep their cover and banner in a shared art directory.
        if re.fullmatch(r'art/[A-Za-z0-9_-]+\.jpg', relative):
            image = (DIST / relative).resolve()
            require(image.parent == DIST.resolve() / 'art' and image.is_file(),
                    f'Bad asset {relative}')
        else:
            asset(relative)
    for item in song['files']:
        file = asset(item['url'])
        item['size'] = file.stat().st_size
        if item['kind'] == 'text':
            item['content'] = file.read_text(encoding='utf-8')
    require(sum(item['kind'] == 'video' for item in song['files']) == 1,
            'Select one main video')
    prev, count = -1, 0
    for t, title, num, tip, approximate in song['phrases']:
        require(prev < t < duration and (prev != -1 or t == 0), 'Invalid phrase time')
        require(isinstance(approximate, bool) and isinstance(tip, str) and title, 'Invalid phrase')
        if num:
            count += 1
            require(num == count, 'Number playable phrases consecutively')
            if song.get('cards'):
                asset(f'media/{key}/cards/card-{num:03d}.png')
        prev = t
    require(count, 'At least one playable phrase is needed')
    prev = 0
    for _, num in song.get('groups', []):
        require(prev < num <= count, 'Invalid group index')
        prev = num
    return song


def bundle(demo_only=False):
    paths = sorted((DIST / 'media').glob('*/score.json'))
    if demo_only:
        paths = [DIST / 'media' / DEMO / 'score.json']
    songs = [score_package(p) for p in paths]
    if demo_only:
        target = DIST / 'app' / 'example.js'
        var = 'FRETROOM_EXAMPLE'
    else:
        target = DIST / 'app' / 'catalog.js'
        var = 'FRETROOM_CATALOG'
    data = json.dumps(songs, ensure_ascii=False, indent=2)
    target.write_text(f'window.{var} = {data};\n', encoding='utf-8')
    if not demo_only:
        index = (DIST / 'index.html').read_text(encoding='utf-8')
        (DIST / 'local.html').write_text(index.replace('app/example.js', 'app/catalog.js'),
                                         encoding='utf-8')
    print(f'{target.name}: {len(songs)} package(s)')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--example', action='store_true', help='Only rebuild the tracked example')
    bundle(cli.parse_args().example)
