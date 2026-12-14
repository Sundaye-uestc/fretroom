const http=require("node:http"), fs=require("node:fs"), path=require("node:path");
const dir=path.resolve(__dirname,"../dist");
const mime={js:"text/javascript",css:"text/css",html:"text/html",txt:"text/plain",jpg:"image/jpeg",png:"image/png",svg:"image/svg+xml",mp4:"video/mp4",m4a:"audio/mp4",webm:"video/webm",json:"application/json",pdf:"application/pdf"};
http.createServer((req,res)=>{
  const end=status=>{res.writeHead(status);res.end()};
  if(!["GET","HEAD"].includes(req.method))return end(405);
  let p;
  try {
    p=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    p=fs.realpathSync(path.join(dir,p==="/"?"index.html":p));
  } catch{return end(404)}
  if(!p.startsWith(dir+path.sep))return end(403);
  const st=fs.statSync(p);
  if(!st.isFile()) return end(404);
  let start=0, stop=st.size-1;
  const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||"");
  res.setHeader("Content-Type",mime[path.extname(p).slice(1)]||"application/octet-stream");
  res.setHeader("Accept-Ranges","bytes");
  res.setHeader("Cache-Control","no-cache");
  if(m){
    if(!m[1] && !m[2])return end(416);
    if(m[1]){ start=+m[1]; if(m[2])stop=Math.min(+m[2],stop); }
    else start=Math.max(0,st.size-Number(m[2]));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(stop)||start>stop){res.setHeader("Content-Range","bytes */"+st.size);return end(416)}
    res.setHeader("Content-Range","bytes "+start+"-"+stop+"/"+st.size);
  }
  res.setHeader("Content-Length",stop-start+1);
  res.writeHead(m?206:200);
  if(req.method==="HEAD")return res.end();
  const stream=fs.createReadStream(p,{start,end:stop});
  res.on("close",()=>stream.destroy());
  stream.on("error",()=>res.destroy());
  stream.pipe(res);
}).listen(Number(process.argv[2]||0),"127.0.0.1",function(){console.log("http://127.0.0.1:"+this.address().port+"/")});
