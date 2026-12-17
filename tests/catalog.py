"""Test portable bundles and the optional local index without touching real media."""
import importlib.util
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('bundle', ROOT/'scripts/bundle.py')
bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundle)


class Packages(unittest.TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.dist = Path(self.folder.name)
        self.original = bundle.DIST
        self.addCleanup(setattr, bundle, 'DIST', self.original)
        bundle.DIST = self.dist
        self.source = self.dist/'media/first-light'
        shutil.copytree(self.original/'media/first-light', self.source)
        (self.dist/'app').mkdir()
        shutil.copyfile(self.original/'index.html', self.dist/'index.html')
        self.score = self.source/'score.json'
        self.song = json.loads(self.score.read_text(encoding='utf-8'))

    def save(self):
        self.score.write_text(json.dumps(self.song), encoding='utf-8')

    def test_release_index(self):
        bundle.bundle(demo_only=True)
        self.assertEqual((self.dist/'app/example.js').read_bytes(),
                         (self.original/'app/example.js').read_bytes())

    def test_private_index_is_separate(self):
        other = self.dist/'media/private-study'
        shutil.copytree(self.source, other)
        score = other/'score.json'
        text = score.read_text(encoding='utf-8')
        score.write_text(text.replace('"first-light"', '"private-study"')
                         .replace('media/first-light/', 'media/private-study/'), encoding='utf-8')
        bundle.bundle()
        bundle.bundle(demo_only=True)
        self.assertIn('private-study', (self.dist/'app/catalog.js').read_text(encoding='utf-8'))
        self.assertNotIn('private-study', (self.dist/'app/example.js').read_text(encoding='utf-8'))
        self.assertIn('app/catalog.js', (self.dist/'local.html').read_text(encoding='utf-8'))

    def test_release_artwork(self):
        art = self.dist/'art'
        art.mkdir()
        (art/'study-wide.jpg').write_bytes(b'cover')
        self.song['banner'] = 'art/study-wide.jpg'
        self.save()
        self.assertEqual(bundle.score_package(self.score)['banner'], self.song['banner'])

    def test_release_artwork_cannot_escape(self):
        art = self.dist/'art'
        art.mkdir()
        (art/'other.jpg').symlink_to(self.source/'first-light.txt')
        for path in ('art/other.jpg', 'art/../media/other/cover.jpg', 'art/missing.jpg'):
            with self.subTest(path=path):
                self.song['art'] = path
                self.save()
                with self.assertRaisesRegex(ValueError, 'Bad asset'):
                    bundle.score_package(self.score)

    def test_invalid_time(self):
        self.song['phrases'][1][0] = 0
        self.save()
        with self.assertRaisesRegex(ValueError, 'time'):
            bundle.score_package(self.score)

    def test_missing_card(self):
        (self.source/'cards/card-001.png').unlink()
        with self.assertRaisesRegex(ValueError, 'asset'):
            bundle.score_package(self.score)

    def test_file_from_different_folder(self):
        self.song['files'][0]['url'] = 'index.html'
        self.save()
        with self.assertRaisesRegex(ValueError, 'asset'):
            bundle.score_package(self.score)


if __name__ == '__main__':
    unittest.main()
