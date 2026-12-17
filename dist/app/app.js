'use strict';
const $ = (q, parent = document) => parent.querySelector(q);
const app = $('#app'), modal = $('#modal'), toast = $('#toast');
const pad = (n, len=2) => String(n).padStart(len,'0');
const esc = str => String(str ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const clock = t => pad(Math.floor(t/60)) + ':' + pad(Math.floor(t%60));
const bytes = size => size >= 1048576 ? (size/1048576).toFixed(1)+' MB' : Math.ceil(size/1024)+' KB';
function icon(name, size=18) {
  const children = (window.ICONS[name] || ICONS.Music).map(([tag,attrs]) =>
    '<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('');
  return '<svg width="'+size+'" height="'+size+'" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" stroke="currentColor">'+children+'</svg>';
}
document.querySelectorAll('[data-icon]').forEach(i => i.outerHTML = icon(i.dataset.icon));
const presets = window.FRETROOM_CATALOG || window.FRETROOM_EXAMPLE || [];
let songs = presets.slice(), player, query = '', focusId, timer, page = 0;
let libraryMode = 'library', current, localURL;
const songById = id => songs.find(s=>s.id===id);
const storageKey = 'fretroom.v1';
let state = {};
try { state = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
state.progress ||= {};
state.hearts ||= [];
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
}
const last = s => state.progress[s.id];
const favorite = s => state.hearts.includes(s.id);
const recent = () => songs.filter(last).sort((a,b) => last(b).at - last(a).at);
const isAlbum = s => s.id==='holy-mother' || s.id==='no-alibis';
const video = s => s.files.find(f=>f.kind==='video');
const count = s => s.phrases.filter(r=>r[2]).length;
const pct = s => Math.min(100,100*(last(s)?.time||0)/(s.duration||1));
const resume = s => last(s) && last(s).time > .01 && last(s).time < s.duration-.3;
const art = (s,wide=false) => {
  const path=(wide && s.banner) || s.art;
  return path ? '<img alt="" src="'+esc(path)+'">' : '<span class="blank">'+icon('Guitar',wide?100:28)+'</span>';
};
function pop(msg){
  toast.textContent=msg;
  toast.classList.add('show');
  clearTimeout(timer);
  timer=setTimeout(()=>toast.classList.remove('show'),2700);
}
function dialog(title, body, wide=false) {
  player?.pause();
  modal.className = wide?'wide':'';
  modal.innerHTML = '<div class="doc-head"><h2 id="modal-name">'+esc(title)+'</h2>'+tool('close','X','关闭')+'</div>'+body;
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
}
modal.addEventListener('click',e=>{
  const r=modal.getBoundingClientRect();
  if(!modal.querySelector('button[type=submit]:disabled') && e.target===modal&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))modal.close();
});
modal.addEventListener('close',()=>{if(!modal.open)modal.replaceChildren()});
const act = (name,id) => ' data-act="'+name+'"'+(id?' data-id="'+id+'"':'');
function tool(action, glyph, title, id, cls=''){
  return '<button type="button" class="tool '+cls+'"'+act(action,id)+' aria-label="'+esc(title)+'" title="'+esc(title)+'">'+icon(glyph,19)+'</button>';
}
const heart=s=>tool('heart','Heart',(favorite(s)?'取消收藏':'收藏')+' '+s.title,s.id,favorite(s)?'loved':'');
function hero(s) {
  if(!s)return '';
  const prev=last(s), play=!!video(s), alt=play && s.cards;
  const tag = prev ? '最近练习' : '精选曲谱';
  const label = play ? (resume(s)?'继续练习':'开始练习'):'查看曲谱';
  const who = [s.artist,s.version,prev && resume(s)?'练到 '+clock(prev.time+(s.offset||0)):null].filter(Boolean);
  const features=presets.slice();
  if(!features.includes(s))features.push(s);
  return '<section class="hero '+(s.custom?'custom':s.id)+'" aria-label="'+tag+'">'+
    '<div class="artwork">'+art(s,true)+'</div><div class="cue">'+icon(prev?'History':'AudioLines',20)+tag+'</div>'+
    '<h1>'+esc(s.title)+'</h1><div class="byline">'+who.map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>'+
    '<div class="controls"><button class="btn solid"'+act('play',s.id)+'>'+icon(play?'Play':'BookOpen',17)+label+'</button>'+
    '<button class="btn soft"'+act(alt?'score':'files',s.id)+'>'+icon(alt?'BookOpen':'FolderOpen')+(alt?'浏览全谱':'相关文件')+'</button></div>'+
    '<div class="dots">'+features.map(d=>'<button '+act('feature',d.id)+' aria-label="展示 '+esc(d.title)+'" aria-pressed="'+(d===s)+'" class="'+(d===s?'active':'')+'"><b></b></button>').join('')+'</div></section>';
}
function entry(s){
  const style = s.style || (video(s)?'跟弹视频':'吉他谱');
  const track = s.version || s.category || '本地曲谱';
  const preview = s.files.find(f=>['pdf','text'].includes(f.kind));
  const detail = s.duration ? clock(s.duration) : (preview?.kind.toUpperCase()||'GP');
  return '<article class="song '+(s.custom?'custom':s.id)+'"><button class="hit"'+act('play',s.id)+' aria-label="'+esc((video(s)?'练习 ':'打开 ')+s.title)+'"></button>'+
    '<div class="who"><div class="cover">'+art(s)+'<span class="solid thumb-play">'+icon(video(s)?'Play':'BookOpen',21)+'</span>'+
    (resume(s)?'<span class="line" style="width:'+pct(s)+'%"></span>':'')+'</div>'+
    '<div class="names"><h3>'+esc(s.title)+'</h3><p>'+esc(track)+'</p></div></div>'+
    '<div class="cell clip artist">'+esc(s.artist||'未标注')+'</div><span class="genre">'+esc(style)+'</span>'+
    '<div class="cell count">'+(count(s)? count(s)+' 句':'—')+'</div><div class="cell duration">'+detail+'</div>'+
    '<div class="right">'+heart(s)+tool('files','MoreHorizontal','查看 '+s.title+' 的文件',s.id)+'</div></article>';
}
function empty(glyph,title,label,action){
  return '<div class="empty">'+icon(glyph,34)+'<h3>'+esc(title)+'</h3><button class="btn soft"'+act(action)+'>'+label+'</button></div>';
}
function list(){
  const base=libraryMode==='favorites'?songs.filter(favorite):libraryMode==='recent'?recent():songs;
  const clean=v=>v.toLowerCase().replace(/[\s·\-]/g,'');
  const items=base.filter(s=>clean([s.title,s.version,s.artist,s.style,s.category,...(s.tags||[])].join(' ')).includes(clean(query)));
  $('#total').textContent=items.length;
  const grid=state.layout==='grid';
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===(grid?'grid':'list'))));
  $('#results').innerHTML=!items.length?
    query?empty('SearchX','没有匹配的曲谱','清空搜索','clear'):
      libraryMode==='library'?empty('Guitar','导入一份谱或跟弹视频，开始练习','添加曲谱','add'):
      empty(libraryMode==='favorites'?'Heart':'History',libraryMode==='favorites'?'点曲目旁的爱心即可收藏':'练习过的曲子会出现在这里','去曲谱库','home'):
    (grid?'':'<div class="cols"><span>曲名</span><span>演奏者</span><span>风格</span><span>乐句</span><span>时长</span><span>操作</span></div>')+
      '<section aria-label="曲目" class="'+(grid?'grid':'rows')+'">'+items.map(entry).join('')+'</section>';
}
function library(mode) {
  const names={library:'全部曲谱',favorites:'我的收藏',recent:'最近练习'};
  if(libraryMode!==mode) query='';
  libraryMode=mode;
  document.title=names[mode]+' · Fretroom';
  app.innerHTML=(mode==='library'?hero(songById(focusId)||recent()[0]||songs[0]):'')+
    '<div class="heading"><h2>'+names[mode]+'<span class="total" id="total"></span></h2>'+
    '<div class="toolbar"><label class="field">'+icon('Search',17)+'<input id="search" type="search" aria-label="搜索曲谱" placeholder="搜索曲名、演奏者或风格" value="'+esc(query)+'"><kbd>/</kbd></label>'+
    '<div class="tabs"><button data-view="list" class="tool" aria-label="列表视图" title="列表视图">'+icon('List',19)+'</button><button data-view="grid" class="tool" title="网格视图" aria-label="网格视图">'+icon('LayoutGrid',17)+'</button></div></div></div>'+
    '<div id="results" aria-live="polite"></div>';
  $('#search').oninput=e=>{query=e.target.value;list()};
  list();
}
function switcher(s,mode){
  return '<div class="subnav"><div class="cover">'+art(s)+'</div><div class="names"><h1>'+esc(s.title)+'</h1><p>'+
    [s.artist,s.version,s.category].filter(Boolean).map(esc).join(' · ')+'</p></div>'+heart(s)+
    '<div class="sub"><label class="switch">'+icon('ListMusic')+'换曲'+icon('ChevronDown',15)+'<select aria-label="切换歌曲" id="switcher">'+
    songs.map(d=>'<option value="'+d.id+'" '+(s===d?'selected':'')+'>'+esc(d.title)+'</option>').join('')+'</select></label>'+
    (s.cards?'<button class="btn soft"'+act(mode==='play'?'score':'play',s.id)+'>'+icon(mode==='play'?'BookOpen':'MonitorPlay')+(mode==='play'?'浏览全谱':'视频跟弹')+'</button>':'')+
    '<button class="btn soft"'+act('files',s.id)+'>'+icon('FolderOpen')+'谱件</button></div></div>';
}
function handClips(song) {
  const extras = song.files.filter(file => file.kind === 'extra');
  return extras.map((file, index) => {
    const config = song[index ? 'hands' + (index + 1) : 'hands'];
    if (config) return config;
    // The original Neo-Soul package predates the hands descriptor.
    if (song.id === 'neo-soul' && index === 0) {
      return {first:34, last:42, label:'激进派', hint:'半速练习。小号数字为建议指序，时间对应原片。'};
    }
    return null;
  });
}
function handButton(s){
  if (!s.fingering) return '';
  const clips = handClips(s);
  const listen=s.listening?.length?'<button class="hand-btn"'+act('listen',s.id)+'>'+icon('AudioLines',17)+'原声与吉他对照</button>':'';
  return listen+clips.map((clip,n)=>clip ? '<button class="hand-btn"'+act('hands',s.id)+' data-take="'+n+'">'+icon('Film',17)+esc(clip.label||'演奏特写')+' · 半速看手</button>' : '').join('');
}
function showListening(s){
  const f=s.files.find(file=>file.kind==='comparison');
  const clips=s.listening;
  if(!f || !clips?.length)return;
  const t=app.querySelector('video')?.currentTime;
  const initial=clips.findIndex(q=>t>=q.source && t<q.right/30);
  dialog('原声与吉他对照','<div class="hands-box"><video playsinline controls aria-label="原声与吉他对照视频" src="'+esc(f.url)+'?v='+esc(s.revision)+'"></video>'+
    '<div class="hands-list comparison-parts" aria-label="对照乐句">'+clips.map((q,j)=>'<button type="button" data-clip="'+j+'">'+pad(q.first,3)+(q.last===q.first?'':'–'+pad(q.last,3))+'</button>').join('')+'</div>'+
    '<div class="hands-copy"></div><div class="listen-actions"><button class="hand-btn" data-mix="original">A　'+(isAlbum(s)?'专辑原声':'现场原声')+'</button><button class="hand-btn" data-mix="guitar">B　突出吉他</button><button class="hand-btn listen-back">回到全曲练这段</button></div>'+
    '<p class="note">两遍均为原音高 0.75 倍速。B 用软件突出吉他，仍可能听到另一把琴和其他乐器。</p></div>',true);
  modal.classList.add('hands-modal');
  if(s.id==='november-rain')modal.classList.add('goldtop-media');
  const movie=$('video',modal);
  const parts=Array.from(modal.querySelectorAll('[data-clip]'));
  const mixes=Array.from(modal.querySelectorAll('[data-mix]'));
  let i=-1;
  const show=(j,pass)=>{
    if(i!==j){
      i=j;
      parts.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===j)));
      if (parts[j].parentElement.scrollHeight > parts[j].parentElement.clientHeight) {
        const grid=parts[j].parentElement;
        const pos=parts[j].getBoundingClientRect(), bounds=grid.getBoundingClientRect();
        if(pos.top<bounds.top || pos.bottom>bounds.bottom)
          grid.scrollTop+=pos.top-bounds.top-(grid.clientHeight-pos.height)/2;
      }
      $('.hands-copy',modal).innerHTML='<strong>'+clock(clips[j].source+(s.offset||0))+'　</strong>'+esc(clips[j].note);
    }
    mixes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mix===pass)));
  };
  const jump=(j,pass='original')=>{
    show(j,pass);
    movie.currentTime=clips[j][pass];
    movie.play().catch(()=>{});
  };
  parts.forEach((b,j)=>b.onclick=()=>jump(j));
  mixes.forEach(b=>b.onclick=()=>jump(i,b.dataset.mix));
  movie.ontimeupdate=()=>{
    if(!modal.open || movie.seeking)return;
    let j=0;
    while(j+1<clips.length && clips[j+1].original<=movie.currentTime+.0001)j++;
    show(j,movie.currentTime+.0001>=clips[j].guitar?'guitar':'original');
  };
  $('.listen-back',modal).onclick=()=>{
    const time=clips[i].source;
    movie.pause(); modal.close(); go('play/'+s.id,{start:true,time});
  };
  modal.addEventListener('close',()=>{
    movie.ontimeupdate=null;
    movie.pause();movie.removeAttribute('src');movie.load();
  },{once:true});
  jump(Math.max(0,initial));
}
function showHands(s, take=0){
  const f=s.files.filter(f=>f.kind==='extra')[take];
  if(!s.fingering||!f)return;
  const t=app.querySelector('video')?.currentTime || 0;
  const config = handClips(s)[take];
  if (!config) return;
  const parts=s.phrases.filter(r=>r[2]>=config.first&&r[2]<=config.last);
  if (!parts.length) return;
  const start=parts[0][0];
  const pick=t>=start&&t<(config.end||s.phrases.at(-1)[0])?parts.filter(p=>p[0]<=t).at(-1):parts[0];
  dialog(esc(config.label||'演奏特写')+' · 双手慢练','<div class="hands-box"><video playsinline controls aria-label="半速双手特写" src="'+esc(f.url)+(s.revision?'?v='+esc(s.revision):'')+'"></video>'+
    '<div class="hands-list" aria-label="特写选句">'+parts.map(([time,title,n])=>'<button type="button" data-phrase="'+n+'" title="'+esc(title)+'" aria-label="'+esc(n+' '+title)+'">'+pad(n,3)+'</button>').join('')+'</div>'+
    '<div class="hands-copy"></div><p class="note">'+esc(config.hint)+'</p>'+
    (s.hands2?'<button type="button" class="hand-btn resume-phrase">回到全曲练这句</button>':'')+'</div>',true);
  modal.classList.add('hands-modal');
  const movie=$('.hands-box video',modal);
  let active;
  const buttons=[...modal.querySelectorAll('.hands-list button')];
  if(s.id==='november-rain')modal.classList.add('goldtop-media');
  else $('.hands-list',modal).style.gridTemplateColumns='repeat('+parts.length+',1fr)';
  const show=n=>{
    if(active===n)return;
    active=n;
    const note=s.fingering[n] || {};
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.phrase===n)));
    $('.hands-copy',modal).innerHTML='<strong>'+esc(parts.find(p=>p[2]===n)[1])+'</strong>　'+esc(note.detail)+(note.reason?'<small>仍需听辨 · '+esc(note.reason)+'</small>':'');
  };
  const present=seconds=>{
    const frame=Math.floor(seconds*30+.0001);
    const activePart=parts.filter(p=>Math.floor((p[0]-start)*60+.0001)<=frame).at(-1);
    if(activePart&&modal.open&&movie.isConnected)show(activePart[2]);
  };
  const jump=n=>{
    show(n);
    movie.currentTime=Math.max(0,(parts.find(p=>p[2]===n)[0]-start)*2);
    movie.play().catch(()=>{});
  };
  buttons.forEach(b=>b.onclick=()=>jump(+b.dataset.phrase));
  const resumePhrase = $('.resume-phrase',modal);
  if(resumePhrase)resumePhrase.onclick=()=>{
    const line=parts.find(p=>p[2]===active);
    if(!line)return;
    movie.pause();
    modal.close();
    go('play/'+s.id,{start:true,time:line[0]});
  };
  let callback;
  const paint=(_,metadata)=>{
    if(!movie.isConnected || !modal.open)return;
    if(!movie.seeking)present(metadata.mediaTime);
    callback=movie.requestVideoFrameCallback(paint);
  };
  if(movie.requestVideoFrameCallback)callback=movie.requestVideoFrameCallback(paint);
  else movie.ontimeupdate=()=>{if(!movie.seeking)present(movie.currentTime)};
  modal.addEventListener('close',()=>{
    if(callback!=null)movie.cancelVideoFrameCallback?.(callback);
    movie.pause();movie.removeAttribute('src');movie.load();
  },{once:true});
  jump(pick[2]);
}
function scoreView(s, section){
  const parts = s.phrases.filter(r=>r[2]);
  const n = parts.findLast?.(r=>r[0]<=(last(s)?.time || 0))?.[2] || 1;
  const sections = s.groups?.length && s.revision ? '<div class="section-links" role="group" aria-label="乐段索引">'+
    s.groups.map(([name,num])=>'<button data-card="'+num+'"><b>'+pad(num,2)+'</b>'+esc(name)+'</button>').join('')+handButton(s)+'</div>' : '';
  section.innerHTML='<div class="mode paper"><label class="switch">'+icon('ListMusic')+'跳到乐句'+icon('ChevronDown',15)+'<select aria-label="跳到乐句" id="goto">'+parts.map(([t,title,j])=>'<option value="'+j+'">'+pad(j,3)+' · '+esc(title)+'　'+clock(t+s.offset)+'</option>').join('')+'</select></label>'+
    (n>1?'<button data-card="'+n+'">上次练到 '+pad(n,3)+'</button>':'')+
    (s.files.some(f=>f.kind==='pdf') ? '<button class="seek"'+act('pdf',s.id)+'>'+icon('Download',16)+'下载 PDF</button>' : '')+'</div>'+sections+
    '<p class="hint">点击任意一行，播放这一句的同步视频。'+esc(s.info)+'</p><div class="card-stack">'+
    parts.map(([t,title,j])=>'<button id="phrase-'+j+'" class="sheet"'+act('cue',s.id)+' data-time="'+t+'" aria-label="跟弹第 '+j+' 句 '+esc(title)+'"><img loading="'+(j<=2?'eager':'lazy')+'" width="1280" height="426" alt="'+esc(title)+'" src="media/'+s.id+'/cards/card-'+pad(j,3)+'.png'+(s.revision?'?v='+s.revision:'')+'"></button>').join('')+'</div>';
  $('#goto').onchange = ev => scrollCard(ev.target.value);
}
function scrollCard(n){
  $('#goto').value=n;
  $('#phrase-'+n)?.scrollIntoView({block:'start'});
}
const getFile=(song,f)=> f.url?Promise.resolve(f.url):Vault.file(song.id,f.key);
async function practice(s,mode,opts,token){
  const clip=video(s);
  if(s.cards && mode==='score')document.title = s.title+' · 全谱 · Fretroom';
  else document.title = s.title+' · Fretroom';
  app.innerHTML=switcher(s,mode)+'<div id="stage"></div><div class="meta">'+
    (mode==='play'?handButton(s):'')+(s.tuning?'<span>'+esc(s.tuning)+' · '+esc(s.strings||'E A D G B e')+'</span>':'')+(s.bpm?'<span>'+s.bpm+' BPM</span>':'')+
    (mode==='play' && clip && s.id==='no-alibis'?'<div class="lrc-tools"><input hidden type="file" accept=".lrc" aria-label="选择本地 LRC 歌词">'+
      '<button type="button" class="hand-btn" data-lrc-open title="仅在本页读取本地歌词，刷新后清空">导入 LRC 歌词</button>'+
      '<button type="button" data-lrc-clear hidden>移除歌词</button></div>':'')+
    (s.source?'<a href="'+esc(s.source)+'" target="_blank" rel="noopener noreferrer">'+icon('ExternalLink',15)+(isAlbum(s)?'原专辑':'原视频')+'</a>':'')+
    (mode!=='score'&&clip?'<button class="doclink" data-act="keys">'+icon('Keyboard',18)+'　快捷键</button>':'')+'</div>';
  $('#switcher').onchange=ev=>go((mode==='score'&&songById(ev.target.value).cards?'score':'play')+'/'+ev.target.value);
  const host=$('#stage');
  if(s.cards && mode==='score'){scoreView(s,host);return}
  if(clip) {
    const src=clip.url ? clip.url+(s.revision?'?v='+s.revision:'') : await getFile(s,clip);
    if(token!==page)return;
    player=mountPlayer(host,s,src,{
      part:opts.part,time:opts.time??(resume(s)?last(s).time:(s.defaultPhrase?s.phrases.find(r=>r[2]===s.defaultPhrase)?.[0]:s.startTime??null)),rate:last(s)?.rate||1,autoplay:!!opts.start,
      onProgress(time,rate){
        state.progress[s.id]={time,rate,at:Date.now(),revision:s.revision};
        persist();
      },onError:pop
    });
  } else {
    const doc=s.files.find(f=>['pdf','text'].includes(f.kind));
    state.progress[s.id]={at:Date.now(),time:0};persist();
    if(!doc){host.innerHTML=downloadList(s);return}
    const blob=doc.url ? null : await getFile(s,doc);
    if(token!==page)return;
    if(doc.kind==='text'){
      const pre=document.createElement('pre');pre.textContent=doc.content??await blob.text();host.replaceChildren(pre);
    } else {
      localURL=doc.url ? null : URL.createObjectURL(blob);
      host.innerHTML='<p class="hint">若浏览器未显示 PDF，可从「谱件」下载。</p><iframe title="PDF 曲谱" src="'+esc(doc.url||localURL)+'"></iframe>';
    }
  }
}
function route(opts={}) {
  const token=++page;
  player?.destroy();
  player=null;
  if(localURL){URL.revokeObjectURL(localURL);localURL=null;}
  if(modal.open)modal.close();
  const [name,id,phrase,part]=location.hash.slice(1).split('/');
  current=['play','score'].includes(name)?songById(id):null;
  if(name==='play' && current && /^[0-9]+$/.test(phrase) && Number(phrase)>0 && opts.time==null){
    const version = new URLSearchParams(location.search).get('v');
    const requested = Number(phrase);
    let oldNumber = version === '28' ? current.previousNumbers?.[requested] : null;
    // The 132-phrase edition included two backing replies. Links to those
    // replies now cue the following lead entry, including its preparation.
    if (current.id === 'wonderful-tonight' && current.revision === 'wt-3' &&
        ['29','30','31'].includes(version) && requested <= 132) {
      oldNumber = requested - Number(requested > 5) - Number(requested > 7);
    }
    const cue=current.phrases?.find(row=>row[2]===(oldNumber ?? Number(phrase)));
    if(cue){
      const selected=current.partLabel && (current.strumPhrases?.includes(cue[2]) ? 'arpeggio' : 'lead');
      opts={...opts,time:cue[0],part:part===selected ? part : undefined};
    }
  }
  app.classList.toggle('practice',!!current);
  document.body.dataset.theme = current?.theme || 'library';
  const view=['favorites','recent'].includes(name)?name:'library';
  document.querySelectorAll('[data-nav]').forEach(link=>{
    const on=!current && link.dataset.nav===view;
    link.classList.toggle('on',on);
    if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
  if(current){
    focusId=null;
    practice(current,name,opts,token).catch(e=>{if(token===page)pop(e.message)});
  }else library(view);
  window.scrollTo(0,0);
}
function go(dest,opts={}) {
  if('#'+dest!==location.hash){
    try{history.pushState(null,'','#'+dest)}catch{location.hash=dest;return}
  }
  route(opts);
}
window.addEventListener('popstate',()=>route());
function downloadList(s) {
  const icons={audio:'AudioLines',subtitle:'FileText',pdf:'FileText',text:'FileText',video:'FileVideo',extra:'FileVideo',comparison:'FileVideo',gp:'FileMusic'};
  return s.files.map((f,i)=>'<div class="dl">'+icon(icons[f.kind],23)+'<div class="names"><h3 title="'+esc(f.name)+'">'+esc(f.label)+'</h3><p>'+esc(f.name.split('.').pop().toUpperCase())+'　'+bytes(f.size)+'</p></div>'+
    (s.listening && f.kind==='comparison'?'<button class="btn soft" '+act('listen',s.id)+'>播放</button>':'')+
    (s.fingering && f.kind==='extra'?'<button class="btn soft" '+act('hands',s.id)+' data-take="'+s.files.slice(0,i).filter(file=>file.kind==='extra').length+'">播放</button>':'')+
    (f.kind==='text'?'<button class="btn soft" '+act('text',s.id)+' data-index="'+i+'">预览</button>':'')+
    '<button class="tool" title="下载 '+esc(f.name)+'" aria-label="下载 '+esc(f.name)+'" '+act('download',s.id)+' data-index="'+i+'">'+icon('Download')+'</button></div>').join('');
}
async function download(s,f) {
  const data=await getFile(s,f), a=document.createElement('a');
  a.href=f.url||URL.createObjectURL(data);
  a.download=f.name;
  document.body.appendChild(a);a.click();a.remove();
  if(!f.url)setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function files(s) {
  dialog(s.title,downloadList(s)+(s.custom?'<div class="actions"><button class="btn soft" '+act('edit',s.id)+'>'+icon('Pencil',15)+'修改信息</button><button class="btn soft" '+act('remove',s.id)+'>'+icon('Trash2',15)+'移除曲谱</button></div>':''));
}
function guide() {
  if(current?.cards && current.id==='november-rain'){
    const s=current;
    // Look up the phrase containing each gesture, keeping rests in the timeline.
    const at=t=>s.phrases.find((row,i,rows)=>row[0]<=t && t<(rows[i+1]?.[0]??s.duration));
    const clips=[...new Set([278.2,357.5,402.4,404.5,414.8,450.5,481.3,483.4,552.5,616.6,635.2,672.4]
      .map(at).filter(row=>row?.[2]))];
    const bend=at(402.4);
    const signs=[
      ['C · Dm','和弦按指型写，C 指型的实音是 B。第 116、118 句字母表示八度手型的根音'],
      ['let ring','换弦时保留前一个音。上下对齐的数字一起弹'],
      ['↓ · ↑','和弦旁的短箭头指示下扫或上扫。x 表示闷音，> 表示重音'],
      ['full · ½','沿弯箭头推全音或半音，向下弯时放回。¼ 和 ¾ 表示四分之一音和四分之三音'],
      ['↑ full','品位正上方的竖直箭头表示预推弦。先推到标出的音高，再拨响'],
      ['─┬─','高位横线表示保持推弦，短竖线表示在高处再拨。第 057、059、063 句换行时推弦仍须保持'],
      ['H · P','沿弧线击弦或勾弦，右手只拨起音'],
      ['sl.','沿斜线滑弦，有连弧时滑到目标品不另拨'],
      ['(8) · ∿∿','括号表示延音，不用再拨。波浪线表示揉弦'],
      ['节奏','看六线谱下方的符干和符杠。附点让原时值延长一半']
    ];
    dialog('识谱指南 · November Rain','<p class="hint">六根弦都降半音，从六弦到一弦依次为 Eb Ab Db Gb Bb Eb。一弦在最上方，数字写实际品位，照谱按即可。</p>'+
      (bend?.[2]?'<img class="primer" src="media/'+s.id+'/cards/card-'+pad(bend[2],3)+'.png?v='+esc(s.revision)+'" alt="第 '+pad(bend[2],3)+' 句，'+esc(bend[1])+'">':'')+
      '<p class="note">练 06:42 的第一段独奏时，先拨二弦 10 品记住音高。再回到 8 品，推到刚才的音高，稳住再补拨。</p>'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">「只练分解」包含分解和弦和扫弦。「只播主音」跳到独奏与填句。标为「近似」的地方可以打开「原声与吉他对照」，再听一次现场的起音和收音。</p>'+
      '<div class="section-links" role="group" aria-label="跟弹示例">'+clips.map(([t,title,n])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+t+'">'+pad(n,3)+'　'+esc(title)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='wonderful-tonight'){
    const s=current;
    // Keep the intervals intact, including rests. An example can be near the end of a phrase.
    const clips=[...new Set([84.3,94.56,114.28,130.34,201.86,227.02,264.8,269.6,307.58,330.9,494.8,517.74]
      .map(t=>s.phrases.find((row,i,rows)=>row[0]<=t && t<(rows[i+1]?.[0]??s.duration)))
      .filter(row=>row?.[2]))];
    const first=clips[0];
    const signs=[
      ['D/F#','和弦名写在谱线上方，斜杠后是和弦低音。只弹谱中列出的弦'],
      ['let ring','前一个音继续响，换和弦时再收住。上下对齐的数字同时弹'],
      ['full · ½ · ¾','沿曲线推全音、半音或四分之三音，曲线向下时放回'],
      ['(10)','延续二弦 10 品的音，不用重新拨弦'],
      ['H · P','沿弧线击弦、勾弦，右手只拨起音'],
      ['sl.','沿斜线滑弦，有连弧时到目标品不另拨'],
      ['∿∿∿','揉弦，让同一个音持续起伏']
    ];
    dialog('识谱指南 · Wonderful Tonight','<p class="hint">标准调弦 E A D G B E，一弦在上。主题先拨三弦 7 品，再把二弦 10 品的 A 推到 B。曲线降到 ½ 时只松半音，再推回 B，最后放回 A。</p>'+
      (first?'<img class="primer" src="media/'+s.id+'/cards/card-'+pad(first[2],3)+'.png?v='+esc(s.revision)+'" alt="第 '+pad(first[2],3)+' 句，'+esc(first[1])+'">':'')+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">「只练分解」可跟着和弦名练换弦。「只播主音」跳过分解和休止段。尾奏 08:14 的一弦 18 品，先全推到 C，回到降 B 再推半音到 B。</p>'+
      '<div class="section-links" role="group" aria-label="跟弹示例">'+clips.map(([t,title,n])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+t+'">'+pad(n,3)+'　'+esc(title)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='no-alibis'){
    const s=current, rows=s.phrases.filter(r=>r[2]);
    // Find the current cards again after a revised transcription moves phrase numbers.
    const clips=[...new Set([7.8,20.78,29.6,138.1,204.88,262].map(t=>
      rows.reduce((a,b)=>Math.abs(t-a[0])<=Math.abs(t-b[0])?a:b)))];
    const first=clips[0];
    const signs=[
      ['full · ½ · ¼','沿弯箭头推全音、半音或四分之一音，曲线向下时放松'],
      ['↑ full','品位上方的直箭头表示先推到位再拨响'],
      ['H · P','弧线内击弦、勾弦，只拨第一个音'],
      ['sl.','沿斜线滑弦，有连弧时落到目标品不另拨'],
      ['∿∿∿','揉弦，保持尾音起伏'],
      ['↓ · ↑','和弦旁的短箭头表示下扫、上扫，> 表示重音']
    ];
    dialog('识谱指南 · No Alibis','<p class="hint">标准调弦 E A D G B E，一弦在上。前奏从一弦 12 品的 E 推到升 F，后两次只松约半音再推回。最后沿下行曲线放回 E。</p>'+
      '<img class="primer" src="media/'+s.id+'/cards/card-'+pad(first[2],3)+'.png?v='+esc(s.revision)+'" alt="'+esc(first[1])+'">'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">推弦顶端的横线表示稳住音高，短竖线表示再拨一次。回落到 ½ 时，音高仍比原品高半音。括号里的品位不用重拨。</p>'+
      '<p class="note">唱段自带双语歌词，英文随演唱逐词点亮。器乐段显示和弦与指法。导入的本地 LRC 仅在本页临时替换原字幕，移除后恢复视频原有画面。</p>'+
      '<div class="section-links" role="group" aria-label="跟弹示例">'+clips.map(([t,title,n])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+t+'">'+pad(n,3)+'　'+esc(title)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='holy-mother' && count(current)>=97){
    const s=current;
    const clips=[[1,'前奏分解'],[2,'四弦击弦'],[13,'和弦展开'],[29,'切分扫弦'],[43,'慢推放回'],[61,'独奏起句'],[65,'半放再推'],[82,'预推放回'],[97,'勾弦滑出']];
    const signs=[
      ['H · P','弧线内击弦、勾弦，右手只拨第一个音'],
      ['↓ · ↑','和弦下扫、上扫，短箭头轻扫'],
      ['>','重音，略加重这一拨或这次扫弦'],
      ['full · ½ · ¼','推高全音、半音或四分之一音'],
      ['sl.','顺斜线滑弦，连弧内不另拨'],
      ['∿∿∿','连续揉弦，保持尾音']
    ];
    dialog('识谱指南 · Holy Mother','<p class="hint">标准调弦 E A D G B E，一弦在上。第 002 句先拨五弦 7 品，再拨四弦 4 品，用无名指击到 6 品。接三弦 4 品，低音换回六弦 7 品。</p>'+
      '<img class="primer" src="media/'+s.id+'/cards/card-002.png?v='+esc(s.revision)+'" alt="第 002 句，四弦 4 品击到 6 品">'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">第 043 句的一弦 9 品沿弯箭头慢推全音，稳住后揉弦，再沿曲线放回。品位上方的直箭头表示先推后拨。高位横线表示保持推弦，短竖线表示再拨一次。</p>'+
      '<p class="note">第 061 句从四弦 11 品接到三弦 13 品。二弦 14 品推到 full 后，曲线落到 ½ 表示仍比原品高半音。此时只松到 D，再推回升 D。括号里的品位不用重拨。</p>'+
      '<div class="section-links" role="group" aria-label="跟弹示例">'+clips.map(([n,label])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+s.phrases.find(r=>r[2]===n)[0]+'">'+pad(n,3)+'　'+esc(label)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='with-or-without-you' && count(current)>=71){
    const s=current;
    const clips=[[1,'渐强与延音'],[4,'滑到十八品'],[9,'往返连滑'],[10,'八度泛音'],[11,'两拍三音'],[12,'隔弦主句'],[21,'换到十三品'],[37,'低八度回应'],[41,'上下扫弦'],[45,'泛音转实音'],[51,'尾奏双音'],[56,'同音换弦'],[63,'高把位滑出'],[71,'尾和弦分解']];
    const signs=[
      ['<','渐强，拨响后慢慢增大音量'],
      ['(13)','沿连线保持原音，括号处不再拨'],
      ['∿∿∿','揉弦，让音高轻微起伏'],
      ['A.H.','八度人工泛音，数字写左手按的品位'],
      ['let ring','换弦时让前一个音继续响'],
      ['sl.','沿连弧下的斜线换品，目标音不另拨'],
      ['sl. ↘','只有起点时，朝琴头滑出并收音'],
      ['3','第 011 句符干下的括线内两拍弹三下'],
      ['↓ · ↑','下扫、上扫，小箭头表示轻扫'],
      ['>','重音，突出这一拨或这次扫弦']
    ];
    dialog('识谱指南 · The Edge','<p class="hint">现场原调 D♭，标准调弦从低到高为 E A D G B E。最上面是一弦。第 012 句先交替拨三弦 11 品和一弦 9 品，共三轮。三弦换到 10 品保持两拍，最后两列各把两个音一起拨响。</p>'+
      '<img class="primer" alt="第 012 句，三弦与一弦交替，末尾并拨二弦和一弦" src="media/'+s.id+'/cards/card-012.png?v='+esc(s.revision)+'">'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">第 010 句用人工泛音模拟高八度。左手依次按一弦 16、15、16 品，右手食指轻触按弦处与琴桥之间的中点，拨响后马上移开食指。第 045 句后半回到一弦 16 品实音。</p>'+
      '<div class="section-links" role="group" aria-label="跟弹示例">'+clips.map(([n,label])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+s.phrases.find(r=>r[2]===n)[0]+'">'+pad(n,3)+'　'+esc(label)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='stairway-to-heaven' && count(current)>=123){
    const s=current;
    const clips=[[8,'宽揉放回'],[37,'两全音推弦'],[42,'连续推回'],[47,'推住再拨'],[48,'续推'],[91,'高音交替'],[97,'低三弦同滑'],[108,'十二弦分解'],[123,'长滑收尾']];
    const signs=[['full','推全音，相当于两品'],['½ · ¼','半音或四分之一音'],['¾','四分之三音'],['1½ · 2','三个或四个半音'],['H · P','击弦、勾弦'],['∿∿∿','揉弦'],['sl.','按斜线滑动，连弧内不重拨'],['(7)','原品放回或延音，不重拨'],['x · >','闷音、重音'],['↓ · ↑','和弦下扫、上扫，小箭头轻扫']];
    dialog('识谱指南 · Jimmy Page','<p class="hint">第 047 句把一弦 15 品的 G 推高到 A。高处横线表示继续推住，每道短竖线表示重新拨响。最后一次沿曲线放回。</p>'+
      '<img class="primer" alt="第 047 句，保持推弦高度并连拨" src="media/'+s.id+'/cards/card-047.png?v='+esc(s.revision)+'">'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">第 048、049 句的「续推」从括号里的 15 品开始。左手借上一音放回后的余音再推，右手等高位短竖线出现时才拨。十二弦按六组主弦记谱。</p>'+
      '<div class="section-links">'+clips.map(([n,label])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+s.phrases.find(r=>r[2]===n)[0]+'">'+pad(n,3)+'　'+esc(label)+'</button>').join('')+'</div>',true);
    return;
  }
  if(current?.cards && current.id==='concerto-for-electric-guitar' && count(current)>=329){
    const s=current;
    const clips=[[98,'预推接下滑'],[246,'连续滑弦'],[34,'预推半音'],[149,'保持后再拨'],[329,'双弦上滑']];
    const signs=[['↑','从品位直上，先推到位再拨'],['sl.','沿斜线滑到目标品，弧线内不再拨'],['full','推高全音，相当于两品'],['½ · ¼','半音或四分之一音'],['¾','推高四分之三音'],['1½ · 2','三个或四个半音'],['H · P','击弦或勾弦'],['∿∿∿','揉弦'],['(17)','延音或回落，不重复拨弦'],['x · >','闷音或重音'],['/　\\','向高品滑或向低品滑']];
    dialog('识谱指南 · Clapton','<p class="hint">第 098 句中，二弦 17 品先预推全音，拨响后沿曲线放回。接着滑到 15 品，再拨一次并揉弦。</p>'+
      '<img class="primer" src="media/'+s.id+'/cards/card-098.png?v='+esc(s.revision)+'" alt="第 098 句，二弦 17 品预推后滑到 15 品">'+
      '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
      '<p class="note">弯箭头从拨响后开始推。推住后再拨时，上方横线继续，短竖线表示新的音头。尾声 A 和弦上方单独的短直箭头表示扫向。</p>'+
      '<div class="section-links">'+clips.map(([n,label])=>'<button class="hand-btn" '+act('cue',s.id)+' data-time="'+s.phrases.find(r=>r[2]===n)[0]+'">'+pad(n,3)+'　'+esc(label)+'</button>').join('')+'</div>',true);
    return;
  }
  const signs=[
    ['full','弯箭头表示推弦，full 推高全音'],['½ · ¼','半音或四分之一音'],
    ['↑','从品位竖直向上，预推到位再拨'],['sl.','沿斜线滑到目标品，连弧内不重复拨'],
    ['H · P','击弦和勾弦'],['∿∿∿','连续的波浪线表示揉弦'],
    ['(8)','延音或回落，不重复拨弦'],['x · >','闷音和重音'],
    ['¾','推高四分之三音'],['1½ · 2','推高三个或四个半音']
  ];
  const sample=songById('first-light');
  const hasExample=sample?.cards && sample.phrases.some(p=>p[2]===3);
  const primer=hasExample ? '<img class="primer" src="media/first-light/cards/card-003.png" alt="预推后放弦与下滑的谱例">' : '';
  const action=hasExample?'<div class="actions"><button class="btn solid" '+act('cue',sample.id)+' data-time="'+sample.phrases.find(p=>p[2]===3)[0]+'">'+icon('Play',15)+'练习预推与回落</button></div>':'';
  dialog('识谱指南','<p class="hint">一弦在上，数字表示实际品位。弦线下方的符干和符杠表示节奏。</p>'+primer+
    '<div class="legend">'+signs.map(([a,b])=>'<p><b>'+esc(a)+'</b>'+esc(b)+'</p>').join('')+'</div>'+
    '<p class="note">向下的曲线表示放回原音。高位横线表示保持推弦，高位的短竖线表示再拨。和弦上方单独的短箭头表示扫弦方向。</p>'+action,true);
}
function keys(){
  const lines=[['Space','播放或暂停'],[',　.','上一句或下一句'],['R','重播本句'],['L','单句循环'],['A　B','依次设置循环起点和终点'],['Esc','清除循环'],['左右键','前后移动 0.25 秒，按住 Shift 移动 2 秒'],['F　M','全屏或静音']];
  dialog('练习快捷键',lines.map(([a,b])=>'<div class="dl"><strong style="min-width:64px;color:var(--accent)">'+a+'</strong>'+b+'</div>').join(''));
}
async function actOn(el){
  const {id,act:action,index,view,card,nav}=el.dataset;
  const s=songById(id);
  if(nav){query='';focusId=null;go(nav);return}
  if(view){state.layout=view;persist();list();return}
  if(card){scrollCard(card);return}
  switch(action) {
    case 'home':query='';focusId=null;go('library');break;
    case 'feature':focusId=id;$('.hero').outerHTML=hero(s);break;
    case 'play':case 'cue':go('play/'+id,{start:true,time:action==='cue'?Number(el.dataset.time):null});break;
    case 'score':go('score/'+id);break;
    case 'guide':guide();break;
    case 'keys':keys();break;
    case 'listen':showListening(s);break;
    case 'hands':showHands(s,Number(el.dataset.take)||0);break;
    case 'close':modal.close();break;
    case 'files':files(s);break;
    case 'text':{
      const f=s.files[index], content=f.content??await (await getFile(s,f)).text();
      dialog(s.title+' · 文字谱','<pre>'+esc(content)+'</pre>',true);break;
    }
    case 'pdf':await download(s,s.files.find(f=>f.kind==='pdf'));break;
    case 'download':await download(s,s.files[index]);break;
    case 'clear':query='';$('#search').value='';$('#search').focus();list();break;
    case 'heart':{
      state.hearts=favorite(s)?state.hearts.filter(k=>k!==id):state.hearts.concat(id);
      persist();
      if(current)el.outerHTML=heart(s);else list();
      pop(favorite(s)?'已加入我的收藏':'已取消收藏');break;
    }
    case 'edit':case 'add':openImport(s);break;
    case 'remove':removeCustom(s);break;
  }
}
document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-act],[data-view],[data-card],[data-nav]');
  if(!el||ev.metaKey||ev.ctrlKey||ev.altKey||ev.shiftKey)return;
  ev.preventDefault();
  actOn(el).catch(err=>modal.open?$('#modal').append(Object.assign(document.createElement('p'),{className:'error',textContent:err.message})):pop(err.message));
});
document.addEventListener('keydown',ev=>{
  if(ev.key==='/' && !modal.open && $('#search') && ev.target!==$('#search') && !ev.isComposing){
    ev.preventDefault();$('#search').focus();
  }
});
// Another tab can change a song's practice time without replacing this tab's other entries.
window.addEventListener('storage', e=>{
  if(e.key!==storageKey||!e.newValue)return;
  try {
    const incoming=JSON.parse(e.newValue);
    for(const [id,record] of Object.entries(incoming.progress||{})){
      if(record.at>(state.progress[id]?.at||0))state.progress[id]=record;
    }
    state.hearts=incoming.hearts || [];
    if(!current&&!modal.open)list();
  } catch {}
});
async function init(){
  try { songs=presets.concat(await Vault.all()); }
  catch { /* Built-in scores also work in storage-restricted browser windows. */ }
  route();
}
init();
