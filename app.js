"use strict";
const BASE="https://qeojcknzxqroxiaeamsg.supabase.co";
const KEY="sb_publishable_OLdnU9qeUQ5_8k1_wuoX4w_3fiEWfVL";
const $=id=>document.getElementById(id);
const categories=[
  {id:"home",name:"首頁",icon:"⌂"},
  {id:"memories",name:"記憶館",icon:"▤",desc:"生活、偏好與過往紀錄"},
  {id:"diary",name:"私人書房",icon:"▱",desc:"日記、手記與思緒"},
  {id:"worlds",name:"故事世界",icon:"✧",desc:"角色與虛構情節"},
  {id:"relationship",name:"收藏室",icon:"♡",desc:"相處與理解"},
  {id:"studio",name:"創作閣樓",icon:"✎",desc:"自由創作"},
  {id:"all",name:"時間長廊",icon:"◷",desc:"所有記憶與資料"},
  {id:"core",name:"核心與守則",icon:"⚿",desc:"當前理解、索引及守則"}
];
let access=null,refreshToken=null,files=[],view="home",generation=0,loading=false,readFailures=0,refreshing=null;
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const group=p=>p.startsWith("collection")?"relationship":p.includes("/")?(p.split("/")[0]==="index"?"core":p.split("/")[0]):"core";
const category=p=>categories.find(x=>x.id===group(p))?.name||"其他";
function name(f){return f.title||f.path.split("/").pop().replace(/\.md$|\.txt$/g,"");}
function date(f){return f.path.match(/\d{4}-\d{2}-\d{2}/)?.[0]||"";}
const sorted=()=>[...files].sort((a,b)=>date(b).localeCompare(date(a))||a.path.localeCompare(b.path,"zh-Hant"));
function setNotice(s){$("error").textContent=s;}
async function auth(grant,body){
 const r=await fetch(BASE+"/auth/v1/token?grant_type="+grant,{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
 if(!r.ok)throw Error("登入失敗或已過期，請確認帳號密碼。");
 const s=await r.json();access=s.access_token;refreshToken=s.refresh_token;
}
async function api(action,args={},retried=false){
 if(!access)throw Error("請先登入");
 const r=await fetch(BASE+"/functions/v1/world-reader",{method:"POST",headers:{apikey:KEY,authorization:"Bearer "+access,"Content-Type":"application/json"},body:JSON.stringify({action,...args}),cache:"no-store"});
 if(r.status===401&&!retried&&refreshToken){
  if(!refreshing)refreshing=auth("refresh_token",{refresh_token:refreshToken}).finally(()=>refreshing=null);
  await refreshing;return api(action,args,true);
 }
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(r.status===403?"此帳號沒有小世界的讀取權限。":r.status===404?"後端尚未部署（world-reader）。":d.error||"讀取失敗 ("+r.status+")");
 return d;
}
function empty(el,text){el.replaceChildren(node("div","empty",text));}
function row(f){const b=node("button","file");const left=node("div");left.append(node("strong","",name(f)),node("small","",[category(f.path),date(f)].filter(Boolean).join(" · ")));b.append(left,node("span","arrow","→"));b.onclick=()=>openFile(f);return b;}
function renderNav(){const n=$("nav");n.replaceChildren();for(const c of categories){const b=node("button","navbtn"+(view===c.id?" active":""));b.append(node("span","glyph",c.icon),node("span","",c.name));b.onclick=()=>navigate(c.id);n.append(b);}}
function navigate(id){view=id;$("search").value="";document.querySelector(".sidebar").classList.remove("open");render();}
function render(){
 const q=$("search").value.trim().toLocaleLowerCase();const home=view==="home"&&!q;
 $("home").hidden=!home;$("listing").hidden=home;renderNav();
 $("breadcrumb").textContent="小世界 / "+(q?"搜尋":categories.find(c=>c.id===view)?.name||"首頁");
 $("count").textContent=files.length+" 份文字";
 $("rooms").replaceChildren();
 for(const c of categories.filter(c=>!["home","core"].includes(c.id))){const b=node("button","room");const n=c.id==="all"?files.length:files.filter(f=>group(f.path)===c.id).length;b.append(node("span","glyph",c.icon),node("strong","",c.name),node("small","",c.desc+" · "+n+" 份"));b.onclick=()=>navigate(c.id);$("rooms").append(b);}
 const recent=sorted().filter(f=>date(f)).slice(0,5);$("recent-files").replaceChildren(...recent.map(row));if(!recent.length)empty($("recent-files"),"尚無日期化紀錄");
 const latest=sorted().find(f=>group(f.path)==="diary");$("latest").disabled=!latest;$("latest").onclick=()=>latest&&openFile(latest);
 if(!home){
  const subset=sorted().filter(f=>q?([f.path,name(f),f.text||""].join(" ").toLocaleLowerCase().includes(q)):view==="all"||group(f.path)===view);
  $("list-title").textContent=q?"搜尋結果":categories.find(c=>c.id===view)?.name||"全部";
  $("list-count").textContent=subset.length+" 份"+(q&&loading?" · 全文載入中":"")+(q&&readFailures?" · 部分全文未載入":"");
  $("files").replaceChildren(...subset.map(row));if(!subset.length)empty($("files"),loading?"正在讀取，請稍候…":"尚無符合的紀錄");
 }
}
async function load(){
 const g=++generation;loading=true;readFailures=0;setNotice("");$("refresh").disabled=true;
 try{
  const data=await api("list");if(g!==generation)return;
  const old=new Map(files.map(f=>[f.path,f]));files=data.files.map(f=>old.get(f.path)?.sha===f.sha?old.get(f.path):f);
  render();
  api("recent").then(d=>{if(g!==generation)return;const a=$("activity");a.replaceChildren();for(const c of d.commits){const e=node("div","activity",c.message);e.append(node("time","",new Date(c.date).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",dateStyle:"medium",timeStyle:"short"})));a.append(e);}}).catch(()=>{if(g===generation)empty($("activity"),"更新紀錄暫時無法讀取");});
  const pending=files.filter(f=>!f.text&&f.size<=500000);let i=0;
  await Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{while(i<pending.length&&g===generation){const f=pending[i++];try{const d=await api("read",{path:f.path});if(g!==generation)return; f.text=d.text;f.title=d.text.match(/^#\s+(.+)$/m)?.[1];f.sha=d.sha;}catch{readFailures++;}if(g===generation)render();}}));
  if(g===generation&&readFailures)setNotice("部分文件未能讀取，可重新整理後重試。");
 }catch(e){if(g===generation)setNotice(e.message);}
 finally{if(g===generation){loading=false;$("refresh").disabled=false;render();}}
}
async function openFile(f){
 const g=generation;const dlg=$("reader");$("doc").textContent="讀取中…";$("doc-category").textContent=category(f.path);$("doc-path").textContent=f.path;if(!dlg.open)dlg.showModal();
 try{
  if(f.text===undefined){const d=await api("read",{path:f.path});if(g!==generation||!dlg.open)return;f.text=d.text;f.title=d.text.match(/^#\s+(.+)$/m)?.[1];}
  if(g!==generation||!dlg.open)return;
  const article=$("doc");article.replaceChildren();
  // Plain DOM nodes only; archived Markdown cannot execute scripts or inject HTML.
  for(const line of f.text.split("\n")){const m=line.match(/^(#{1,3})\s+(.+)$/);article.append(m?node("h"+m[1].length,"",m[2]):node("div","",line||" "));}
 }catch(e){if(g===generation&&dlg.open)$("doc").textContent=e.message;}
}
$("login-form").addEventListener("submit",async e=>{e.preventDefault();$("login-submit").disabled=true;$("login-error").textContent="";
 try{await auth("password",{email:$("email").value,password:$("password").value});$("password").value="";$("login").hidden=true;$("world").hidden=false;render();await load();}catch(err){$("login-error").textContent=err.message;}finally{$("login-submit").disabled=false;}});
$("refresh").onclick=load;
$("logout").onclick=()=>{generation++;access=null;refreshToken=null;files=[];view="home";$("world").hidden=true;$("login").hidden=false;$("reader").close();$("doc").replaceChildren();$("doc-path").textContent="";$("doc-category").textContent="";$("activity").replaceChildren();$("search").value="";setNotice("");render();};
$("search").oninput=render;$("all").onclick=()=>navigate("all");$("menu").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");$("close-reader").onclick=()=>$("reader").close();$("reader").addEventListener("click",e=>{if(e.target===$("reader"))$("reader").close();});document.querySelector(".brand").onclick=e=>{e.preventDefault();navigate("home");};
render();
