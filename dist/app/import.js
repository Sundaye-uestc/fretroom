'use strict';
function videoLength(file){
  return new Promise((resolve,reject)=>{
    const tag=document.createElement('video'), url=URL.createObjectURL(file);
    const done=()=>{
      clearTimeout(timer);
      const d=tag.duration;
      tag.onloadedmetadata=tag.onerror=null;
      tag.removeAttribute('src');tag.load();URL.revokeObjectURL(url);
      if(Number.isFinite(d)&&d>0)resolve(d);
      else reject(new Error('读不到视频时长，请选择可播放的 MP4 或 WebM 文件。'));
    };
    const timer=setTimeout(done,12000);
    tag.onloadedmetadata=tag.onerror=done;
    tag.preload='metadata';tag.src=url;
  });
}
async function prepareImport(title,artist,files){
  const ext=f=>f.name.split('.').pop().toLowerCase();
  const html=files.filter(f=>/^html?$/.test(ext(f)));
  const pics=files.filter(f=>/^(png|jpg|jpeg|webp)$/.test(ext(f)));
  const vids=files.filter(f=>/^(mp4|webm|m4v)$/.test(ext(f)));
  if(html.length>1||pics.length>1||(!html.length&&vids.length>1))throw new Error('每首曲子可选一份练习页、一段跟弹视频和一张封面。');
  const spec=html.length ? await ScoreReader.read(html[0]):null;
  const clip=spec?.videoBlob||vids.find(f=>f.name===spec?.videoName)||vids[0];
  if(spec&&!clip)throw new Error('请将练习页与配套的 '+spec.videoName+' 一起选择。');
  if(spec?.videoName&&clip.name!==spec.videoName)throw new Error('未选到这张练习页的配套视频 '+spec.videoName);
  const data={}, docs=[];
  const add=(file,kind,label,name=file.name)=>{
    const key='asset'+docs.length;
    data[key]=file;docs.push({key,kind,label,name,size:file.size});
  };
  let duration=0,art='';
  if(clip) {
    duration=await videoLength(clip);
    if(spec&&Math.abs(duration-spec.duration)>.6)throw new Error('练习页和视频时长不一致，请检查所选文件。');
    add(clip,'video',spec?'同步跟弹视频':'练习视频',clip.name||title+'.mp4');
    for(const f of vids)if(f!==clip)add(f,'extra',f.name);
  }
  for(const f of files){
    const ex=ext(f);
    if(ex==='pdf')add(f,'pdf',f.name);
    else if(ex==='txt')add(f,'text',f.name);
    else if(/^(gp[345]?|gpx)$/.test(ex))add(f,'gp',f.name);
    else if(!pics.includes(f)&&!html.includes(f)&&!vids.includes(f))throw new Error('暂不支持该文件格式 '+f.name);
  }
  if(!docs.length)throw new Error('请至少选择一份曲谱、视频或练习页。');
  if(pics[0]){
    const url=URL.createObjectURL(pics[0]);
    try{
      const photo=new Image();photo.src=url;await photo.decode();
      const canvas=document.createElement('canvas'), k=Math.min(1,960/Math.max(photo.width,photo.height));
      canvas.width=Math.max(1,Math.floor(k*photo.width));canvas.height=Math.max(1,Math.floor(k*photo.height));
      canvas.getContext('2d').drawImage(photo,0,0,canvas.width,canvas.height);
      art=canvas.toDataURL('image/jpeg',.86);
    }catch{throw new Error('无法读取封面图片。')}finally{URL.revokeObjectURL(url)}
  }
  return [{id:'local-'+(crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')),custom:true,title,artist,art,duration,files:docs,
    offset:spec?.offset||0,phrases:spec?.phrases||(clip?[[0,'完整练习',1,'',false]]:[]),groups:spec?.groups||[]}, data];
}
function openImport(s){
  if(s&&!s.custom)return;
  dialog(s?'修改曲谱信息':'添加曲谱','<form class="form" id="import">'+
    (s?'':'<div class="drop" id="drop">'+icon('FolderPlus',29)+'选择文件或拖到这里，可多选<small>练习页 HTML、MP4、PDF、TXT、Guitar Pro<br>可附带一张 JPG、PNG 或 WebP 封面</small>'+
    '<input type="file" accept=".html,.htm,.mp4,.m4v,.webm,.gp,.gpx,.gp3,.gp4,.gp5,.pdf,.txt,.jpg,.jpeg,.png,.webp" multiple aria-label="添加本地文件" id="attachment"></div>'+
    '<div class="chosen"></div>')+
    '<label for="title">曲名</label><input id="title" maxlength="120" required placeholder="输入曲名" value="'+esc(s?.title)+'">'+
    '<label for="artist">演奏者</label><input id="artist" maxlength="100" placeholder="选填" value="'+esc(s?.artist)+'">'+
    '<p class="note">'+(s?'修改只对这份本地曲谱生效。':'可将已有的 Practice.html 和对应视频一起导入，保留乐句。导入会保留文件原版式，仅保存在当前浏览器。清除网站数据会移除导入的文件，请保留原件。')+'</p>'+
    '<div class="error" role="alert"></div><div class="actions"><button type="button" class="btn soft" data-act="close">取消</button><button class="btn" type="submit">'+(s?'保存':'加入曲谱库')+'</button></div></form>');
  const form=$('#import'),field=$('#title'),input=$('#attachment'),drop=$('#drop');
  let selected=[];
  if(input){
    const pick=list=>{
      selected=Array.from(list);
      const first=selected.find(f=>!/\.(jpg|jpeg|png|webp)$/i.test(f.name));
      if(first&&!field.value.trim())field.value=first.name.replace(/\.[^.]+$/,'').replace(/([ -]+)(TAB|Practice|Follow Along|Lead TAB)$/i,'').slice(0,120);
      $('.chosen',form).textContent=selected.map(f=>f.name).join(' · ');
    };
    input.onchange=()=>pick(input.files);
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')};
    drop.ondragleave=()=>drop.classList.remove('drag');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');pick(e.dataTransfer.files)};
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const error=$('.error',form),submit=$('button[type="submit"]',form);
    const title=field.value.trim(),artist=$('#artist').value.trim(),label=submit.textContent;
    if(!title){error.textContent='请填写曲名。';field.focus();return}
    submit.disabled=true;submit.textContent='保存中…';error.textContent='';
    const cancel=$('[data-act="close"]',form), close=$('.doc-head .tool',modal);
    cancel.disabled=close.disabled=true;
    modal.oncancel=e=>e.preventDefault();
    try{
      if(s)Object.assign(s,await Vault.update({id:s.id,title,artist}));
      else{
        const [meta,blobs]=await prepareImport(title,artist,selected);
        const result=await Vault.add(meta,blobs);songs.push(result);
      }
      modal.close();
      if(s)route();else {query='';focusId=null;go('library')}
      pop(s?'曲谱信息已更新':'已将 '+title+' 加入曲谱库');
    }catch(err){error.textContent=err.message}
    finally{modal.oncancel=null;cancel.disabled=close.disabled=submit.disabled=false;submit.textContent=label}
  };
}
function removeCustom(s){
  if(!s?.custom)return;
  dialog('移除曲谱','<p>从本浏览器的曲谱库移除《'+esc(s.title)+'》及其练习记录？电脑里的原文件会保留。</p>'+
    '<div class="actions"><button class="btn soft" data-act="close">取消</button><button id="delete" class="btn danger">确认移除</button></div>');
  $('#delete').onclick=async e=>{
    e.target.disabled=true;
    try{
      await Vault.remove(s.id);
      if(current===s){player?.destroy();player=null;}
      state.hearts=state.hearts.filter(id=>id!==s.id);delete state.progress[s.id];
      songs=songs.filter(v=>v!==s);persist();modal.close();query='';go('library');pop('已移除曲谱');
    }catch(err){e.target.disabled=false;$('.doc-head',modal).after(document.createTextNode(err.message))}
  };
}
