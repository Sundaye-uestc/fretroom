"""Join a draft release's numbered parts into verified, downloadable ZIPs.
Uses only the GitHub CLI and Python standard library. Run on a GitHub-hosted
runner when uploading a single large asset is unreliable.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time


def gh(*args, timeout=180):
    return subprocess.check_output(['gh', *args], timeout=timeout)


def digest(path):
    h = sha256()
    with path.open('rb') as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b''):
            h.update(chunk)
    return 'sha256:' + h.hexdigest()


def check(ok, message):
    if not ok:
        raise ValueError(message)


def assets(api, release):
    raw = gh('api', '--paginate', f'{api}/releases/{release}/assets?per_page=100',
             '--jq', '.[] | [.name, .id, .state, .digest] | @json')
    return {name: (asset_id, state, checksum)
            for name, asset_id, state, checksum in map(json.loads, raw.splitlines())}


def download(api, attachment, path):
    asset_id, state, checksum = attachment
    check(state == 'uploaded' and checksum, f'Incomplete part {path.name}')
    for attempt in range(4):
        try:
            with path.open('wb') as dst:
                subprocess.run(['gh', 'api', f'{api}/releases/assets/{asset_id}',
                                '-H', 'Accept: application/octet-stream'],
                               stdout=dst, timeout=240, check=True)
            check(digest(path) == checksum, f'Bad digest for {path.name}')
            return
        except (ValueError, subprocess.SubprocessError):
            if attempt == 3:
                raise
            time.sleep(2 ** (attempt+1))


def join(source, target, manifest, repo):
    api = f'repos/{repo}'
    check(source != target, 'Use two separate drafts')
    for rid in (source, target):
        r = json.loads(gh('api', f'{api}/releases/{rid}'))
        check(r['draft'] and r['id'] == rid, 'Requires draft releases in this repository')
    tag = r['tag_name']
    check(re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._-]*', tag), 'Unexpected tag')
    parts, existing = assets(api, source), assets(api, target)
    completed = 0
    for name, (count, checksum) in manifest.items():
        check(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]*\.zip', name), 'Unexpected file name')
        check(isinstance(count, int) and 1 <= count <= 999, 'Invalid part count')
        check(re.fullmatch('[a-f0-9]{64}', checksum), 'Invalid SHA-256')
        wanted = 'sha256:' + checksum
        if name in existing:
            check(existing[name][1:] == ('uploaded', wanted), f'Refusing to replace {name}')
            print('Already verified', name, flush=True)
            completed += 1
            continue
        with tempfile.TemporaryDirectory() as tmp:
            files = [Path(tmp)/f'{name}.{i:03}' for i in range(1, count+1)]
            if any(p.name not in parts or parts[p.name][1] != 'uploaded' for p in files):
                print('Not yet complete', name, flush=True)
                continue
            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(lambda p: download(api, parts[p.name], p), files))
            dest = Path(tmp)/name
            with dest.open('wb') as out:
                for p in files:
                    with p.open('rb') as src:
                        for chunk in iter(lambda: src.read(1024*1024), b''):
                            out.write(chunk)
                    p.unlink()
            check(digest(dest) == wanted, f'Bad combined digest for {name}')
            gh('release', 'upload', tag, str(dest), '--repo', repo, timeout=900)
            remote = assets(api, target)[name]
            check(remote[1:] == ('uploaded', wanted), f'Upload verification failed for {name}')
            print('Uploaded and verified', name, dest.stat().st_size, flush=True)
            completed += 1
    print(f'{completed} of {len(manifest)} files ready. Both releases remain drafts.')
    check(completed > 0, 'No completed transfers')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=int)
    parser.add_argument('target', type=int)
    parser.add_argument('manifest', type=Path)
    args = parser.parse_args()
    join(args.source, args.target, json.loads(args.manifest.read_text()),
         os.environ['GITHUB_REPOSITORY'])
