(() => {
  'use strict';

  const embedded = 'data:video/mp4;base64,';

  function check(ok, message = '无法识别这个练习页，请选择原版 Practice.html 文件。') {
    if (!ok) throw new Error(message);
  }

  // Only accept the literal arrays written by the two practice players.
  function readArray(text, name, optional = false) {
    const line = new RegExp('^\\s*const\\s+' + name + '\\s*=\\s*(.*)$', 'm').exec(text);
    if (!line && optional) return [];
    check(line && line[1].length < 4 * 1024 * 1024);
    let literal = line[1].trim().replace(/;$/, '');
    if (optional) {
      // Group titles in the original long-form player use simple single quotes.
      literal = literal.replace(/'([^'\\\r\n]*)'/g, (_, title) => JSON.stringify(title));
    }
    try {
      const rows = JSON.parse(literal);
      if (Array.isArray(rows) && rows.length <= 8192) return rows;
    } catch { /* Reject non-JSON content, including JavaScript expressions. */ }
    throw new Error('练习页里的分句或分段数据不完整。');
  }

  function safeText(s, n = 240) {
    return typeof s === 'string' && s.length <= n && !/[<>\x00-\x1f]/.test(s);
  }

  function readVideo(text) {
    const tag = /<video\b[^>]{0,2048}?\s+src=(["'])/i.exec(text);
    check(tag);
    const start = tag.index + tag[0].length;
    const end = text.indexOf(tag[1], start);
    check(end > start);
    const src = text.slice(start, end);
    if (!src.startsWith(embedded)) {
      let name;
      try { name = decodeURIComponent(src); } catch { name = ''; }
      check(safeText(name, 512) && /^(?:\.\/)?[^/\\:?#]+\.mp4$/i.test(name),
        '仅支持练习页内嵌的 MP4 或同一文件夹中的 MP4 文件。');
      return { videoName: name.replace(/^\.\//, ''), videoBlob: null };
    }

    const data = src.slice(embedded.length);
    const chunks = [];
    try {
      if (!data.length || data.length % 4) throw new Error();
      for (let i = 0; i < data.length; i += 65536) {
        const part = atob(data.slice(i, i + 65536));
        if (i === 0 && part.slice(4, 8) !== 'ftyp') throw new Error();
        const bytes = new Uint8Array(part.length);
        for (let j = 0; j < part.length; j++) bytes[j] = part.charCodeAt(j);
        chunks.push(bytes);
      }
    } catch {
      throw new Error('内嵌的 MP4 数据损坏，请重新选择完整的练习页。');
    }
    return { videoName: '', videoBlob: new Blob(chunks, { type: 'video/mp4' }) };
  }

  window.ScoreReader = {
    async read(htmlFile) {
      check(htmlFile && typeof htmlFile.text === 'function', '请选择 HTML 练习页。');
      check(htmlFile.size <= 128 * 1024 * 1024, '练习页超过 128 MB，请改用单独的视频和谱件。');
      let text;
      try { text = await htmlFile.text(); } catch { throw new Error('无法读取练习页，请重新选择文件。'); }
      const timing = /^\s*const\s+start\s*=\s*(\d+(?:\.\d+)?)\s*,\s*len\s*=\s*(\d+(?:\.\d+)?)\s*[,;]/m.exec(text);
      check(timing);
      const offset = Number(timing[1]), duration = Number(timing[2]);
      check(Number.isFinite(offset + duration) && duration > 0);
      const rows = readArray(text, 'phrases');
      const width = rows[0]?.length;
      check(width === 2 || width === 5);
      let count = 0, last = -1;
      const phrases = rows.map((row, i) => {
        check(Array.isArray(row) && row.length === width);
        const [time, title, num = i + 1, tip = '', approx = false] = row;
        check(Number.isFinite(time) && time > last && time < duration && (i || time === 0));
        check(safeText(title) && title.trim() && safeText(tip, 1024) && typeof approx === 'boolean');
        if (num !== 0) check(num === ++count);
        last = time;
        return [time, title, num, tip, approx];
      });
      check(count > 0);
      const groups = readArray(text, 'groups', true);
      let previous = 0;
      for (const row of groups) {
        check(Array.isArray(row) && row.length === 2 && safeText(row[0]) && row[0].trim());
        check(Number.isInteger(row[1]) && row[1] > previous && row[1] <= count);
        previous = row[1];
      }
      return { phrases, groups, offset, duration, ...readVideo(text) };
    }
  };
})();
