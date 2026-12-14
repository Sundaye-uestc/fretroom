const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = {};
require('../dist/app/reader.js');
const read = rows => window.ScoreReader.read(new Blob([
  '<video src="study.mp4"></video>\n',
  'const start = 10, len = 12;\n',
  'const phrases = ' + rows + ';\n',
  'const groups = [["A",1]];\n'
]));

test('external MP4, time offset and rest', async () => {
  const score = await read('[[0,"intro",0,"",false],[2,"riff",1,"",false]]');
  assert.equal(score.videoName, 'study.mp4');
  assert.equal(score.offset, 10);
  assert.deepEqual(score.groups, [['A', 1]]);
  assert.equal(score.phrases[1][0], 2);
});
test('invalid timestamps and phrase numbers', async () => {
  for (const value of ['[[1,"A"]]', '[[0,"A"],[0,"B"]]', '[[0,"A",2,"",false]]']) {
    await assert.rejects(read(value));
  }
});
test('import treats embedded scripts as data', async () => {
  await assert.rejects(read('[[0,"A"],[1, (globalThis.wasRun=true)]]'));
  assert.equal(globalThis.wasRun, undefined);
});
