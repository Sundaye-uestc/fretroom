(() => {
  'use strict';

  // Local to this page, so navigating to a card and back doesn't discard a chosen file.
  let alibisLyrics = [];
  function parseLrc(text) {
    const offset = Number(text.match(/\[offset:\s*([+-]?\d{1,7})\s*\]/i)?.[1] || 0);
    const times = new Map();
    for (const line of text.split(/\r\n?|\n/)) {
      const stamps = line.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g);
      const words = line.replace(/[\[<]\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?[\]>]/g, '').trim();
      for (const [, m, s, fraction = ''] of stamps) {
        const ms = (60 * m + Number(s)) * 1000 + Number(fraction.padEnd(3, '0')) - offset;
        if (!times.has(ms)) times.set(ms, new Set());
        if (words) times.get(ms).add(words);
      }
    }
    // English and its translation sometimes appear in separate, unsorted blocks.
    const chinese = line => /[\u3400-\u9fff]/.test(line);
    return Array.from(times, ([ms, lines]) => ({
      t: ms / 1000, lines: [...lines].sort((a,b) => chinese(a) - chinese(b))
    })).sort((a,b) => a.t - b.t);
  }

  function mountLyrics(host, controls, on, notify, now, signal) {
    const picker = controls.querySelector('input');
    const open = controls.querySelector('[data-lrc-open]');
    const clear = controls.querySelector('[data-lrc-clear]');
    const panel = host.querySelector('.pr-lyric-area');
    const strip = panel.querySelector('.pr-lyrics');
    let shown = -1, request = 0, motion;
    function update(t) {
      const cues = alibisLyrics;
      let lo = 0, hi = cues.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].t <= t) lo = mid + 1;
        else hi = mid;
      }
      // Blank timestamps and long instrumental gaps reveal the original chord panel.
      const cue = cues[lo - 1];
      const index = cue?.lines.length && t - cue.t < 10 ? lo - 1 : -1;
      if (index === shown) return;
      const scroll = shown >= 0 && index === shown + 1;
      shown = index;
      motion?.cancel();
      panel.hidden = index < 0;
      strip.replaceChildren();
      if (panel.hidden) return;
      for (let i = index - 2; i <= index + 1; ++i) {
        const row = document.createElement('div');
        const other = cues[i];
        if (other && Math.abs(other.t - cue.t) <= 10) {
          for (const text of other.lines.slice(0, 2)) {
            const line = document.createElement('span');
            line.textContent = text;
            row.append(line);
          }
        }
        strip.append(row);
      }
      if (scroll && strip.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        motion = strip.animate([{transform:'translateY(33.333%)'}, {transform:'translateY(0)'}],
          {duration:270, easing:'ease-out'});
      }
    }
    function apply(cues) {
      alibisLyrics = cues;
      open.textContent = cues.length ? '更换 LRC 歌词' : '导入 LRC 歌词';
      clear.hidden = !cues.length;
      shown = -2;
      update(now());
    }
    on(open, 'click', () => picker.click());
    on(clear, 'click', () => { ++request; apply([]); notify('已移除歌词'); });
    on(picker, 'change', async () => {
      const file = picker.files[0];
      if (!file) return;
      picker.value = '';
      const id = ++request;
      if (file.size > 1024 * 1024) return notify('请选择 1 MB 以内的 LRC 文件');
      try {
        const bytes = await file.arrayBuffer();
        if (signal.aborted || id !== request) return;
        const bom = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
        const encoding = bom[0] === 255 && bom[1] === 254 ? 'utf-16le' :
          bom[0] === 254 && bom[1] === 255 ? 'utf-16be' : 'utf-8';
        let text;
        try { text = new TextDecoder(encoding, {fatal:true}).decode(bytes); }
        catch { text = new TextDecoder('gb18030').decode(bytes); }
        const cues = parseLrc(text);
        if (!cues.some(c => c.lines.length)) return notify('未找到带时间戳的歌词，请检查 LRC 文件');
        apply(cues);
        notify('已载入本地歌词，唱段开始时显示');
      } catch {
        if (!signal.aborted && id === request) notify('无法读取歌词，请检查文件');
      }
    });
    apply(alibisLyrics);
    return update;
  }

  // Times stay relative to the local clip. Only labels use the source offset.
  window.mountPlayer = (host, song, src, opts = {}) => {
    const rows = song.phrases?.length ? song.phrases : [[0, '完整练习', 1, '', false]];
    const active = rows.flatMap((p, i) => p[2] ? [i] : []);
    const groups = (song.groups || []).map(([title, n]) => [title, active[n - 1]]);
    const mixed = Array.isArray(song.strumPhrases) && song.strumPhrases.length > 0;
    const strums = new Set(mixed ? song.strumPhrases : []);
    const parts = rows.map(([, , n]) => !n ? 'rest' : strums.has(n) ? 'strum' : 'lead');
    const alibis = song.id === 'no-alibis';
    const album = song.id === 'holy-mother' || alibis;
    const lyricTools = alibis && host.parentElement?.querySelector('.lrc-tools');
    const original = album ? '专辑原声' : '现场原声';
    const partNames = {strum:song.partLabel || (album ? '伴奏' : '扫弦'), lead:album && !alibis ? '独奏' : '主音'};
    const modes = [
      ['all', '全部'],
      ['lead', album ? '只练' + partNames.lead : '只播主音'],
      ['strum', song.partLabel ? '只练' + song.partLabel : alibis ? '只练伴奏' : album ? '唱段伴奏' : '只练扫弦']
    ];
    let sections = groups;
    const focusTrack = song.files?.find(f => f.kind === 'audio' && f.url && f.role === 'guitar-focus');
    const hasRests = active.length > 0 && active.length < rows.length;
    const fullNeo = song.id === 'neo-soul' && !!song.revision;
    const startAtZero = song.startAtZero === true || fullNeo || album;
    let mode = !mixed && hasRests && opts.time == null && !startAtZero ? 'lead' : 'all';
    if(mixed && song.partLabel && opts.part==='arpeggio') mode='strum';
    if(mixed && song.partLabel && opts.part==='lead') mode='lead';
    const visible = j => mode === 'all' || parts[j] === mode;
    const firstLead = parts.indexOf('lead');
    let length = song.duration || 0;
    let pending = opts.time != null && opts.time >= 0 && (!length || opts.time < length - .02)
      ? +opts.time : startAtZero ? 0 : rows[firstLead >= 0 ? firstLead : active[0] ?? 0][0];
    let i = -1, frame = 0, tipTimer, used = false, destroyed = false, saved = -Infinity;
    let loop = '', a = null, b = null;
    const stamp = (t, precise = false) => {
      const cs = Math.floor(100 * ((song.offset || 0) + t) + (precise ? .500001 : .00001));
      const pad = n => String(n).padStart(2, '0');
      return pad(Math.floor(cs / 6000)) + ':' + pad(Math.floor(cs / 100) % 60)
        + (precise ? '.' + pad(cs % 100) : '');
    };
    const btn = (id, title, body) => '<button type="button" class="pr-' + id +
      '" title="' + title + '" aria-label="' + title + '">' + body + '</button>';
    const speeds = (startAtZero || song.hands) ? [.35, .5, .65, .75, .85, 1] : [.5, .65, .75, .85, 1];
    const optionList = options => options.map(([title, value]) =>
      '<option value="' + value + '">' + esc(title) + '</option>').join('');
    const select = (name, title, options) => '<label class="pr-select"><select class="pr-' +
      name + '" aria-label="' + title + '" title="' + title + '">' + optionList(options) +
      '</select>' + icon('ChevronDown', 15) + '</label>';
    const filters = mixed ? '<div class="pr-modes" role="group" aria-label="练习范围">' +
      modes.map(([id, title]) => btn(id, esc(title), esc(title))).join('') + '</div>'
      : hasRests ? btn('only', startAtZero ? '跳过休止段' : '自动跳过主音休止段',
        startAtZero ? '只播吉他' : '只播主音') : '';

    host.innerHTML = '<div class="pr-layout">' +
      '<section class="pr-deck" aria-label="跟弹播放器">' +
        '<div class="pr-screen"><video class="pr-film" playsinline preload="auto" aria-label="' +
          esc(song.title) + '"></video>' +
          (lyricTools ? '<div class="pr-lyric-area" hidden><div class="pr-lyric-frame"><div class="pr-lyric-mask"><div class="pr-lyrics"></div></div></div></div>' : '') +
          '<span class="pr-notice" role="status" hidden></span></div>' +
        '<div class="pr-controls"><div class="pr-track">' +
          (focusTrack ? btn('focus', '吉他增强', icon('AudioLines', 16) + '吉他增强') : '') +
          '<time class="pr-clock"></time>' +
          '<div class="pr-rail"><span class="pr-zone" hidden></span>' +
            '<input aria-label="视频进度" class="pr-scrub" type="range" min="0" step="any"></div>' +
          '<time class="pr-total"></time></div>' +
          '<div class="pr-actions"><div class="pr-set">' +
            btn('prev', '上一句  ,', icon('SkipBack', 19)) +
            btn('play', '播放  Space', icon('Play', 19)) +
            btn('next', '下一句  .', icon('SkipForward', 19)) +
            btn('restart', '重播本句  R', icon('RotateCcw', 17)) + '</div>' +
          '<div class="pr-set pr-tools">' + select('speed', '播放速度', speeds.map(r => [r + '×', r])) +
            btn('loop', '单句循环  L', icon('Repeat1', 18) + '<span>单句循环</span>') +
            '<div class="pr-pair">' + btn('a', '设定循环起点  A', 'A') +
              '<span></span>' + btn('b', '设定循环终点  B', 'B') + '</div>' +
            btn('clear', '清除循环  Esc', icon('X', 16)) +
          '</div><div class="pr-set">' + btn('mute', '静音  M', icon('Volume2', 18)) +
            btn('expand', '全屏  F', icon('Maximize', 18)) + '</div></div></div>' +
      '</section>' +
      '<aside class="pr-side' + (mixed ? ' pr-mixed' : '') + '" aria-label="分句练习"><div class="pr-inside">' +
        '<div class="pr-header"><strong>' + icon('ListMusic', 20) + '乐句</strong><span class="pr-count">' +
        active.length + '</span>' + filters +
        '</div>' + (groups.length ? '<div class="pr-groups">' +
          select('group', '跳到段落', (rows[0][2] ? [] : [['开场', 0]]).concat(groups)) +
          btn('begin', '从视频开头播放', '从头播放') + '</div>' : '') +
        '<div class="pr-list">' + rows.map(([t, title, num, , approx], j) =>
          '<button type="button" class="pr-row' + (num ? '' : ' pr-rest') + '" data-i="' + j + '">' +
            '<span class="pr-no">' + (num ? String(num).padStart(song.partLabel ? 3 : 2, '0') : '·') + '</span>' +
            (mixed && num ? '<span class="pr-part pr-part-' + parts[j] + '">' +
              esc(partNames[parts[j]]) + '</span>' : '') +
            '<span class="pr-name">' + esc(title) + '</span>' +
            (approx ? '<span class="pr-approx">近似</span>' : '') +
            '<time>' + stamp(t, true) + '</time></button>').join('') +
        '</div><div class="pr-hint">' + icon('Guitar', 19) +
          '<span class="pr-tip"></span></div></div></aside></div>';

    const $ = name => host.querySelector('.pr-' + name);
    const film = $('film'), rail = $('rail'), scrub = $('scrub'), list = $('list');
    const deck = $('deck'), zone = $('zone'), clock = $('clock');
    const abort = new AbortController();
    const on = (target, type, cb) => target.addEventListener(type, cb, { signal: abort.signal });
    const click = (name, fn) => on($(name), 'click', fn);
    const press = (name, value) => $(name).setAttribute('aria-pressed', String(value));
    const setIcon = (name, glyph, title) => {
      const el = $(name);
      el.innerHTML = icon(glyph, 19);
      el.title = title;
      el.setAttribute('aria-label', title);
    };
    function notify(message) {
      clearTimeout(tipTimer);
      $('notice').textContent = message;
      $('notice').hidden = false;
      tipTimer = setTimeout(() => $('notice').hidden = true, 2300);
    }
    // The concert movie is the master clock, including speed and loop changes.
    let focus = null, soundOff = false, enhanced = false;
    function alignFocus(force = false) {
      if (!enhanced || !focus || focus.readyState < 1) return;
      if (Math.abs(focus.currentTime-film.currentTime) > (force ? .012 : .075))
        focus.currentTime = Math.min(film.currentTime, focus.duration);
    }
    function setSound() {
      film.muted = soundOff || enhanced;
      if (focus) focus.muted = soundOff;
      setIcon('mute', soundOff ? 'VolumeX' : 'Volume2', soundOff ? '取消静音  M' : '静音  M');
    }
    function useFocus(active) {
      enhanced = active;
      press('focus', active);
      $('focus').title = active ? '切回'+original : '突出吉他，仍含乐队串音';
      if (active) {
        if (!focus) {
          focus = new Audio();
          focus.preload = 'auto';
          focus.preservesPitch = true;
          on(focus, 'error', fallback);
          on(focus, 'loadedmetadata', () => alignFocus(true));
          const trackURL = new URL(focusTrack.url, document.baseURI);
          if (song.revision) trackURL.searchParams.set('v', song.revision);
          focus.src = trackURL.href;
        }
        alignFocus(true);
      } else focus?.pause();
      setSound();
      if (active && !film.paused) startFocus();
    }
    function fallback() {
      if (!enhanced || destroyed) return;
      useFocus(false);
      notify('增强音频无法播放，已恢复'+original);
    }
    function startFocus() {
      if (!enhanced || !focus || film.paused || destroyed) return;
      alignFocus(true);
      focus.defaultPlaybackRate = focus.playbackRate = film.playbackRate;
      focus.play().catch(error => { if (error.name !== 'AbortError') fallback(); });
    }
    if (focusTrack) {
      useFocus(false);
      click('focus', () => {
        useFocus(!enhanced);
        notify(enhanced ? '吉他增强 · 仍含乐队串音' : original);
      });
      on(film, 'play', startFocus);
      on(film, 'playing', startFocus);
      on(film, 'seeking', () => { focus?.pause(); alignFocus(true); });
      on(film, 'seeked', () => { alignFocus(true); startFocus(); });
      on(film, 'ratechange', () => { if (focus) focus.playbackRate = film.playbackRate; });
      on(film, 'timeupdate', () => { if (!film.seeking) alignFocus(); });
      for (const type of ['waiting', 'pause', 'ended']) on(film, type, () => focus?.pause());
    }
    const now = () => pending ?? film.currentTime;
    const syncLyrics = lyricTools ? mountLyrics(host, lyricTools, on, notify, now, abort.signal) : null;
    const locate = t => {
      let lo = 0, hi = rows.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (rows[mid][0] <= t + .000001) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    const adjacent = (at, step) => {
      for (let j = at + step; rows[j]; j += step) {
        if (visible(j)) return j;
      }
      return -1;
    };
    function save(force = false) {
      const tick = performance.now();
      if (!used || destroyed || (!force && tick - saved < 1400)) return;
      saved = tick;
      opts.onProgress?.(now(), film.playbackRate);
    }
    function sync() {
      const t = now(), index = locate(t);
      syncLyrics?.(t);
      if (i !== index) {
        list.children[i]?.removeAttribute('aria-current');
        i = index;
        const row = list.children[i];
        row.setAttribute('aria-current', 'true');
        const note = song.fingering?.[rows[i][2]];
        $('tip').textContent = note?.detail || rows[i][3] || '';
        if(note?.reason){
          const doubt=document.createElement('small');
          doubt.className='pr-doubt';
          doubt.textContent='仍需听辨 · '+note.reason;
          $('tip').append(doubt);
        }
        $('hint').hidden = !$('tip').textContent;
        const y = row.offsetTop - list.scrollTop;
        if (y < 0 || y + row.offsetHeight > list.clientHeight) {
          list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
        }

        $('prev').disabled = adjacent(i, -1) === -1;
        $('next').disabled = adjacent(i, 1) === -1;
        if (groups.length) {
          const group = sections.filter(([, j]) => j <= i).pop();
          $('group').value = group?.[1] ?? 0;
        }
      }
      const display = stamp(t);
      if (clock.textContent !== display) {
        clock.textContent = display;
        scrub.setAttribute('aria-valuetext', display);
      }
      scrub.value = t;
      rail.style.setProperty('--pr-pos', 100 * t / (length || 1) + '%');
    }
    function range(mode = '', start = null, end = null) {
      loop = mode; a = start; b = end;
      const ab = mode === 'ab';
      press('loop', mode === 'phrase');
      press('a', ab || mode === 'mark');
      press('b', ab);
      $('clear').hidden = !(ab || mode === 'mark');
      $('a').title = a != null ? '起点 ' + stamp(a, true) : '设定循环起点  A';
      $('b').title = b != null ? '终点 ' + stamp(b, true) : '设定循环终点  B';
      zone.hidden = !mode;
      zone.style.left = 100 * a / (length || 1) + '%';
      zone.style.width = 100 * Math.max(0, b - a) / (length || 1) + '%';
    }
    function phrase(j) {
      range('phrase', rows[j][0], rows[j + 1]?.[0] ?? length);
    }
    function seek(t, keep = false) {
      t = Math.max(0, Math.min(length || Infinity, t));
      if (mixed && mode !== 'all' && !visible(locate(t))) {
        const j = locate(t), next = adjacent(j, 1), prev = adjacent(j, -1);
        if (prev >= 0 && (next < 0 || t < now())) {
          t = Math.max(rows[prev][0], rows[prev + 1][0] - .25);
        } else t = rows[next][0];
      }
      if (!keep) {
        if (loop === 'phrase') phrase(locate(t));
        if (loop === 'ab' && (t < a || t >= b)) range();
      }
      if (!film.readyState) pending = t;
      else { pending = null; film.currentTime = t; }
      sync();
    }
    function play() {
      if (destroyed || film.error) return;
      if (film.ended || (length && now() >= length - .008)) seek(a ?? 0, true);
      if (!loop && !visible(i)) {
        const next = adjacent(i, 1);
        seek(rows[next < 0 ? active.find(visible) : next][0]);
      }
      film.play()?.catch(e => {
        if (!destroyed && e.name !== 'AbortError') notify('点击播放继续练习');
      });
    }
    function pause() { if (!destroyed) film.pause(); }
    function toggle() { if (film.paused) play(); else pause(); }
    function jump(j) {
      if (!rows[j] || !visible(j)) return;
      if (loop === 'phrase') phrase(j);
      else if (loop) range();
      seek(rows[j][0], true);
      play();
    }
    function filter(value) {
      mode = value;
      const selected = active.filter(visible);
      if (mixed) {
        for (const [id] of modes) {
          press(id, mode === id);
          $(id).disabled = id !== 'all' && !parts.includes(id);
        }
        $('count').textContent = selected.length;
        if (groups.length) {
          // A section can contain both parts. Land on its first visible phrase.
          sections = groups.flatMap(([title, start], k) => {
            const end = groups[k + 1]?.[1] ?? rows.length;
            const first = selected.find(j => j >= start && j < end);
            return first == null ? [] : [[title, first]];
          });
          if (mode === 'all' && !rows[0][2]) sections.unshift(['开场', 0]);
          $('group').innerHTML = optionList(sections);
        }
      } else press('only', mode !== 'all');
      rows.forEach((p, k) => { list.children[k].hidden = !visible(k); });
      if (i >= 0) list.children[i].removeAttribute('aria-current');
      i = -1;
      const current = locate(now());
      if (visible(current)) sync();
      else seek(rows[selected.find(j => j > current) ?? selected[0]][0]);
    }
    function tick() {
      if (destroyed) return;
      if (!film.paused && !film.seeking && pending === null) {
        const t = film.currentTime;
        if (b != null && t >= b - .005) seek(a, true);
        else if ((mixed || !loop) && !visible(locate(t))) {
          const j = adjacent(locate(t), 1);
          if (b != null && (j < 0 || rows[j][0] >= b)) seek(a, true);
          else {
            if (j < 0) pause();
            seek(rows[j < 0 ? active.find(visible) : j][0], true);
          }
        }
      }
      sync();
      save();
    }
    function animate() {
      if (film.paused || destroyed) return;
      tick();
      frame = requestAnimationFrame(animate);
    }
    function setSpeed(rate) {
      $('speed').value = rate;
      film.defaultPlaybackRate = film.playbackRate = rate;
      film.preservesPitch = true;
    }
    function fullscreen() {
      const active = document.fullscreenElement || document.webkitFullscreenElement;
      const promise = active ? (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
        : deck.requestFullscreen ? deck.requestFullscreen()
        : deck.webkitRequestFullscreen ? deck.webkitRequestFullscreen()
        : film.webkitEnterFullscreen ? film.webkitEnterFullscreen() : notify('此浏览器不支持全屏');
      promise?.catch(() => notify('无法切换全屏'));
    }
    function screenIcon() {
      const full = document.fullscreenElement === deck || document.webkitFullscreenElement === deck;
      setIcon('expand', full ? 'Minimize' : 'Maximize', full ? '退出全屏  F' : '全屏  F');
    }
    on(document, 'fullscreenchange', screenIcon);
    on(document, 'webkitfullscreenchange', screenIcon);
    click('expand', fullscreen);
    click('play', toggle);
    click('prev', () => jump(adjacent(i, -1)));
    click('next', () => jump(adjacent(i, 1)));
    click('restart', () => { seek(b != null ? a : rows[i][0], true); play(); });
    click('loop', () => {
      if (loop === 'phrase') return range();
      phrase(i);
      if (film.paused) { seek(a, true); play(); }
    });
    click('a', () => {
      if (length - now() < .2) return notify('请先往回移一点');
      range('mark', now());
      notify('起点 ' + stamp(a, true) + ' · 按 B 设置终点');
    });
    click('b', () => {
      if (loop !== 'mark' && loop !== 'ab') return notify('先按 A 设置起点');
      if (now() - a < .2) return notify('终点需晚于起点至少 0.2 秒');
      range('ab', a, now());
      notify('循环 ' + stamp(a, true) + ' – ' + stamp(b, true));
      seek(a, true);
      play();
    });
    click('clear', () => range());
    click('mute', () => {
      if (!focusTrack) film.muted = !film.muted;
      else { soundOff = !soundOff; setSound(); }
    });
    if (!focusTrack) on(film, 'volumechange', () => setIcon('mute', film.muted ? 'VolumeX' : 'Volume2', film.muted ? '取消静音  M' : '静音  M'));
    if (mixed) {
      for (const [id] of modes) click(id, () => {
        if (id === mode) return;
        range();
        filter(id);
      });
    } else if (hasRests) click('only', () => { range(); filter(mode === 'all' ? 'lead' : 'all'); });
    if (groups.length) {
      click('begin', () => { if (mixed || hasRests) filter('all'); jump(0); });
      on($('group'), 'change', e => {
        const j = +e.target.value;
        if (!visible(j)) filter('all');
        jump(j);
      });
    }
    on(list, 'click', e => {
      const row = e.target.closest('[data-i]');
      if (row) jump(+row.dataset.i);
    });
    on($('speed'), 'change', e => { setSpeed(+e.target.value); save(true); });
    on(scrub, 'input', () => seek(+scrub.value));
    on(scrub, 'change', () => save(true));
    on(film, 'click', toggle);
    on(film, 'dblclick', fullscreen);
    on(film, 'loadedmetadata', () => {
      if (Number.isFinite(film.duration)) length = film.duration;
      scrub.max = length;
      $('total').textContent = stamp(length);
      if (pending !== null) seek(pending, true);
      if (loop === 'phrase') phrase(i);
    });
    on(film, 'timeupdate', tick);
    on(film, 'play', () => {
      setIcon('play', 'Pause', '暂停  Space');
      cancelAnimationFrame(frame);
      animate();
    });
    on(film, 'playing', () => { used = true; save(); });
    on(film, 'pause', () => {
      setIcon('play', 'Play', '播放  Space');
      cancelAnimationFrame(frame);
      save(true);
    });
    on(film, 'ended', () => { if (b != null) { seek(a, true); play(); } });
    on(film, 'error', () => {
      const msg = '视频加载失败，请检查文件和浏览器的播放支持。';
      notify(msg);
      opts.onError?.(msg);
    });
    on(window, 'pagehide', () => save(true));
    const keys = {' ': 'play', ',': 'prev', '.': 'next', r: 'restart', l: 'loop', a: 'a',
      b: 'b', escape: 'clear', f: 'expand', m: 'mute'};
    on(document, 'keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.isComposing || e.defaultPrevented ||
          document.querySelector('dialog[open]') || e.target.isContentEditable ||
          e.target.closest?.('select, textarea, input:not([type=range])')) return;
      const key = e.key.toLowerCase();
      if (key === ' ' && e.target.closest?.('button, a') && !host.contains(e.target)) return;
      if (key === 'arrowleft' || key === 'arrowright') {
        seek(now() + (key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 2 : .25));
      } else if (Object.hasOwn(keys, key)) {
        if (!e.repeat) $(keys[key]).click();
      } else return;
      e.preventDefault();
    });
    scrub.max = length || 1;
    $('total').textContent = stamp(length);
    range();
    if (mixed || hasRests) filter(mode); else sync();
    const blobURL = src instanceof Blob ? URL.createObjectURL(src) : null;
    film.src = blobURL || src;
    setSpeed(speeds.includes(+opts.rate) ? +opts.rate : 1);
    if (opts.autoplay) play();
    return {
      play, pause,
      destroy() {
        if (destroyed) return;
        save(true);
        destroyed = true;
        abort.abort();
        if (focus) { focus.pause(); focus.removeAttribute('src'); focus.load(); }
        clearTimeout(tipTimer);
        cancelAnimationFrame(frame);
        film.pause();
        film.removeAttribute('src');
        film.load();
        if (blobURL) URL.revokeObjectURL(blobURL);
        host.replaceChildren();
      }
    };
  };
})();
