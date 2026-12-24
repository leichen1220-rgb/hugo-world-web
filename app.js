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
  {id:"assessments",name:"占卜與測驗",icon:"✳",desc:"歷次結果、命盤及原文索引"},
  {id:"archive",name:"原文檔案館",icon:"▥",desc:"完整聊天窗口、主線及其他版本"},
  {id:"all",name:"時間長廊",icon:"◷",desc:"所有記憶與資料"},
  {id:"core",name:"核心與守則",icon:"⚿",desc:"當前理解、索引及守則"}
];
let access=null,refreshToken=null,files=[],view="home",generation=0,loading=false,readFailures=0,refreshing=null;
let archive=[],archivePage=0,archiveClass="all",readerSerial=0,archiveError="";
const SESSION_KEY="hugo-world:remember-session:v1",SESSION_MS=24*60*60*1000;
let deadline=0,rememberId=null,authEpoch=0,expiryTimer=null;
function savedSession(){
 try{const v=JSON.parse(localStorage.getItem(SESSION_KEY)||"null");return v&&typeof v.id==="string"&&typeof v.token==="string"&&typeof v.expires==="number"&&Number.isFinite(v.expires)?v:null;}catch{return null;}
}
function removeSaved(id){try{const s=savedSession();if(!id||s?.id===id)localStorage.removeItem(SESSION_KEY);}catch{}}
function saveRemembered(){
 if(!rememberId||!refreshToken)return false;
 try{localStorage.setItem(SESSION_KEY,JSON.stringify({id:rememberId,token:refreshToken,expires:deadline}));return true;}catch{return false;}
}
function armExpiry(){clearTimeout(expiryTimer);if(deadline)expiryTimer=setTimeout(checkExpiry,Math.max(0,deadline-Date.now()));}
function checkExpiry(){
 if(deadline&&Date.now()>=deadline){const token=access;lockPage("登入已滿 24 小時，請重新登入。");if(token)revoke(token);return false;}
 return true;
}
function revoke(token){
 // Local scope only; never sign out other devices. Local state is already cleared.
 return fetch(BASE+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:KEY,authorization:"Bearer "+token},cache:"no-store"}).catch(()=>{});
}
function lockPage(message="",remove=true){
 const id=rememberId;if(remove&&id)removeSaved(id);
 authEpoch++;generation++;readerSerial++;clearTimeout(expiryTimer);expiryTimer=null;deadline=0;rememberId=null;access=null;refreshToken=null;refreshing=null;files=[];archive=[];archivePage=0;archiveClass="all";archiveError="";loading=false;readFailures=0;
 $("archive-list").replaceChildren();$("files").replaceChildren();$("doc-nav").replaceChildren();view="home";$("world").hidden=true;$("login").hidden=false;$("reader").close();$("doc").replaceChildren();$("doc-path").textContent="";$("doc-category").textContent="";$("activity").replaceChildren();$("search").value="";$("refresh").disabled=false;$("password").value="";$("login-error").textContent=message;setNotice("");render();
}
function showWorld(){if(!checkExpiry())return;$("login").hidden=true;$("world").hidden=false;$("login-error").textContent="";render();return load();}
async function withSessionLock(fn){return navigator.locks?.request?navigator.locks.request(SESSION_KEY,fn):fn();}
async function restoreRemembered(){
 const saved=savedSession();
 if(!saved)return;
 if(saved.expires<=Date.now()||saved.expires>Date.now()+SESSION_MS){removeSaved(saved.id);$("login-error").textContent="登入已滿 24 小時，請重新登入。";return;}
 rememberId=saved.id;deadline=saved.expires;refreshToken=saved.token;$("remember-login").checked=true;$("login-submit").disabled=true;$("login-error").textContent="正在恢復登入…";armExpiry();
 try{await refreshSession();if(access&&checkExpiry())await showWorld();}
 catch(e){if(access)return; if(rememberId)lockPage(e.message,false);else $("login-error").textContent=e.message;}
 finally{$("login-submit").disabled=false;}
}
window.addEventListener("storage",e=>{
 if(e.key!==SESSION_KEY||!rememberId)return;
 const s=savedSession();
 if(!s||s.id!==rememberId||s.expires!==deadline){lockPage("此裝置的登入狀態已變更，請重新登入。",false);}
 else refreshToken=s.token;
});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkExpiry();});
window.addEventListener("pageshow",checkExpiry);
const archiveNames={all:"所有分類",hugo:"Hugo 與延續",personal:"Lei 與關係",worlds:"平行故事",studio:"工作與專案",life:"生活與其他","archive-only":"僅存檔"};
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const group=p=>p.startsWith("memories/assessments/")?"assessments":p.startsWith("collection")?"relationship":p.includes("/")?(p.split("/")[0]==="index"?"core":p.split("/")[0]):"core";
const category=p=>categories.find(x=>x.id===group(p))?.name||"其他";
function name(f){return f.title||f.path.split("/").pop().replace(/\.md$|\.txt$/g,"");}
function date(f){return f.path.match(/\d{4}-\d{2}-\d{2}/)?.[0]||"";}
const sorted=()=>[...files].sort((a,b)=>date(b).localeCompare(date(a))||a.path.localeCompare(b.path,"zh-Hant"));
function setNotice(s){$("error").textContent=s;}
async function requestAuth(grant,body){
 const r=await fetch(BASE+"/auth/v1/token?grant_type="+grant,{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
 if(!r.ok){const e=Error(grant==="password"?"登入失敗，請確認帳號密碼。":"登入授權已失效，請重新登入。");e.invalid=r.status===400||r.status===401||r.status===403;throw e;}
 const s=await r.json();if(!s.access_token||!s.refresh_token)throw Error("無法取得登入授權。");return s;
}
async function refreshSession(){
 if(!checkExpiry())throw Error("登入已逾時");
 if(refreshing)return refreshing;
 const epoch=authEpoch,id=rememberId;
 const task=withSessionLock(async()=>{
  if(epoch!==authEpoch||!checkExpiry())throw Error("登入已變更");
  if(id){const s=savedSession();if(!s||s.id!==id||s.expires!==deadline){lockPage("登入已變更，請重新登入。",false);throw Error("登入已變更");}refreshToken=s.token;}
  try{
   const s=await requestAuth("refresh_token",{refresh_token:refreshToken});
   if(epoch!==authEpoch||!checkExpiry())throw Error("登入已變更");
   if(id){const saved=savedSession();if(!saved||saved.id!==id||saved.expires!==deadline){lockPage("登入已變更，請重新登入。",false);throw Error("登入已變更");}}
   access=s.access_token;refreshToken=s.refresh_token;
   if(id&&!saveRemembered()){removeSaved(id);rememberId=null;setNotice("此瀏覽器無法保存登入，關閉後需重新登入。");}
  }catch(e){if(epoch===authEpoch&&e.invalid)lockPage(e.message);throw e;}
 });
 refreshing=task;try{return await task;}finally{if(refreshing===task)refreshing=null;}
}
async function api(action,args={},retried=false){
 if(!checkExpiry()||!access)throw Error("請先登入");
 const epoch=authEpoch,used=access;
 const r=await fetch(BASE+"/functions/v1/world-reader",{method:"POST",headers:{apikey:KEY,authorization:"Bearer "+used,"Content-Type":"application/json"},body:JSON.stringify({action,...args}),cache:"no-store"});
 if(epoch!==authEpoch||!checkExpiry())throw Error("登入已變更");
 if(r.status===401&&!retried&&refreshToken){
  if(access===used)await refreshSession();
  return api(action,args,true);
 }
 if(r.status===401){lockPage("登入授權已失效，請重新登入。");throw Error("請重新登入");}
 const d=await r.json().catch(()=>({}));
 if(epoch!==authEpoch||!checkExpiry())throw Error("登入已變更");
 if(!r.ok)throw Error(r.status===403?"此帳號沒有小世界的讀取權限。":r.status===404?"後端尚未部署（world-reader）。":d.error||"讀取失敗 ("+r.status+")");
 return d;
}
function empty(el,text){el.replaceChildren(node("div","empty",text));}
function row(f){const b=node("button","file");const left=node("div");left.append(node("strong","",name(f)),node("small","",[category(f.path),date(f)].filter(Boolean).join(" · ")));b.append(left,node("span","arrow","→"));b.onclick=()=>openFile(f);return b;}
function renderNav(){const n=$("nav");n.replaceChildren();for(const c of categories){const b=node("button","navbtn"+(view===c.id?" active":""));b.append(node("span","glyph",c.icon),node("span","",c.name));b.onclick=()=>navigate(c.id);n.append(b);}}
function navigate(id){view=id;archivePage=0;$("search").value="";$("search").placeholder=id==="assessments"?"搜尋測驗、命盤、日期或結果…":"搜尋記憶及原文標題…";document.querySelector(".sidebar").classList.remove("open");render();}
function assessmentMatches(q){
 const hits=[];
 for(const f of files.filter(x=>group(x.path)==="assessments"&&x.text)){
  let topic="",block=null;
  const add=()=>{if(!block)return;const s=[block.topic,block.title,...block.lines].join(" ").toLocaleLowerCase();if(s.includes(q)){const match=block.lines.map(l=>l.match(/^來源：(collection\/archive\/[a-z0-9-]+\/(?:main|versions)-\d+\.txt)#([a-z0-9-]+)$/i)).find(Boolean);if(match)hits.push({...block,path:match[1],anchor:match[2]});}};
  for(const line of f.text.split("\n")){
   if(line.startsWith("## ")){add();topic=line.slice(3);block=f.path.endsWith("00-results.md")?{topic,title:topic,lines:[]}:null;}
   else if(line.startsWith("### ")){add();block={topic,title:line.slice(4),lines:[]};}
   else if(block)block.lines.push(line);
  }add();
 }
 return hits;
}
function showAssessmentSearch(q){
 const hits=assessmentMatches(q),host=$("files");host.replaceChildren();$("list-title").textContent="占卜與測驗 · 搜尋";$("list-count").textContent=hits.length+" 筆原文線索"+(loading?" · 索引載入中":"");
 for(const hit of hits.slice(0,100)){const b=node("button","file"),left=node("div");const desc=hit.lines.find(l=>l.startsWith("原文關鍵詞片段："))||hit.lines.find(l=>l&&!l.startsWith("來源："))||"";left.append(node("strong","",hit.topic+" · "+hit.title),node("small","",desc.slice(0,150)));b.append(left,node("span","arrow","→"));b.onclick=()=>openSource(hit.path,hit.anchor);host.append(b);}
 if(hits.length>100)host.append(node("p","archive-hint","顯示前 100 筆，請以更精確的詞縮小範圍。"));
 if(!hits.length)empty(host,loading?"正在載入索引…":"沒有符合的線索。試試測驗名稱、日期或關鍵字。");
 $("archive-list").hidden=true;$("archive-list").replaceChildren();
}
function render(){
 const q=$("search").value.trim().toLocaleLowerCase();const home=view==="home"&&!q;
 $("home").hidden=!home;$("listing").hidden=home;renderNav();
 $("breadcrumb").textContent="小世界 / "+(q?"搜尋":categories.find(c=>c.id===view)?.name||"首頁");
 $("count").textContent=files.length+" 份整理 · "+archive.length+" 個原文窗口";
 $("rooms").replaceChildren();
 for(const c of categories.filter(c=>!["home","core"].includes(c.id))){const b=node("button","room");const n=c.id==="archive"?archive.length:c.id==="all"?files.length:files.filter(f=>group(f.path)===c.id).length;b.append(node("span","glyph",c.icon),node("strong","",c.name),node("small","",c.desc+" · "+n+" 份"));b.onclick=()=>navigate(c.id);$("rooms").append(b);}
 const recent=sorted().filter(f=>date(f)).slice(0,5);$("recent-files").replaceChildren(...recent.map(row));if(!recent.length)empty($("recent-files"),"尚無日期化紀錄");
 const latest=sorted().find(f=>group(f.path)==="diary");$("latest").disabled=!latest;$("latest").onclick=()=>latest&&openFile(latest);
 if(!home){
  if(view==="assessments"&&q){showAssessmentSearch(q);return;}
  const subset=sorted().filter(f=>q?([f.path,name(f),f.text||""].join(" ").toLocaleLowerCase().includes(q)):view==="all"||group(f.path)===view);
  $("list-title").textContent=q?"搜尋結果":categories.find(c=>c.id===view)?.name||"全部";
  $("list-count").textContent=subset.length+" 份"+(q&&loading?" · 全文載入中":"")+(q&&readFailures?" · 部分全文未載入":"");
  $("files").replaceChildren(...subset.map(row));if(!subset.length&&view!=="archive"&&!q)empty($("files"),loading?"正在讀取，請稍候…":"尚無符合的紀錄");
  renderArchive(q);
 }
}
async function load(){
 const g=++generation;loading=true;readFailures=0;setNotice("");$("refresh").disabled=true;
 try{
  const data=await api("list");if(g!==generation)return;
  const old=new Map(files.map(f=>[f.path,f]));files=data.files.filter(f=>!f.path.startsWith("collection/archive/")&&f.path!=="index/archive-catalog.txt").map(f=>old.get(f.path)?.sha===f.sha?old.get(f.path):f);
  archiveError="";
  if(data.files.some(f=>f.path==="index/archive-catalog.txt")){
    try{const d=await api("read",{path:"index/archive-catalog.txt"});if(g!==generation)return;const c=JSON.parse(d.text);archive=Array.isArray(c.conversations)?c.conversations:[];}catch(e){archiveError="原文索引暫時無法讀取： "+e.message;}
  }
  render();
  api("recent").then(d=>{if(g!==generation)return;const a=$("activity");a.replaceChildren();for(const c of d.commits){const e=node("div","activity",c.message);e.append(node("time","",new Date(c.date).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",dateStyle:"medium",timeStyle:"short"})));a.append(e);}}).catch(()=>{if(g===generation)empty($("activity"),"更新紀錄暫時無法讀取");});
  const pending=files.filter(f=>!f.text&&f.size<=500000);let i=0;
  await Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{while(i<pending.length&&g===generation){const f=pending[i++];try{const d=await api("read",{path:f.path});if(g!==generation)return; f.text=d.text;f.title=d.text.match(/^#\s+(.+)$/m)?.[1];f.sha=d.sha;}catch{readFailures++;}if(g===generation)render();}}));
  if(g===generation&&readFailures)setNotice("部分文件未能讀取，可重新整理後重試。");
 }catch(e){if(g===generation)setNotice(e.message);}
 finally{if(g===generation){loading=false;$("refresh").disabled=false;render();}}
}
function renderArchive(q){
 const host=$("archive-list");host.replaceChildren();host.hidden=!(view==="archive"||q);
 if(host.hidden)return;
 if(archiveError){host.append(node("p","notice",archiveError));return;}
 if(q)host.append(node("h2","archive-heading","原文窗口標題"));
 const controls=node("div","archive-controls");
 const select=node("select");select.setAttribute("aria-label","原文分類");
 for(const [k,v] of Object.entries(archiveNames)){const o=node("option","",v);o.value=k;select.append(o);}select.value=archiveClass;
 select.onchange=()=>{archiveClass=select.value;archivePage=0;render();};controls.append(select);
 const filtered=archive.filter(c=>(archiveClass==="all"||c.category===archiveClass)&&(!q||[c.title,c.created,c.updated,c.id,archiveNames[c.category]].join(" ").toLocaleLowerCase().includes(q))).sort((a,b)=>b.updated.localeCompare(a.updated)||a.title.localeCompare(b.title,"zh-Hant"));
 const total=Math.max(1,Math.ceil(filtered.length/25));archivePage=Math.min(archivePage,total-1);
 controls.append(node("span","",filtered.length+" 個窗口 · "+(archivePage+1)+"/"+total+" 頁"));host.append(controls);
 host.append(node("p","archive-hint","原文依窗口分頁。分類僅為閱讀索引；全文可進入窗口內搜尋。"));
 const list=node("div","items");
 for(const c of filtered.slice(archivePage*25,archivePage*25+25)){
  const b=node("button","file");const left=node("div");left.append(node("strong","",c.title),node("small","",[archiveNames[c.category],c.created.slice(0,10),c.main+" 則主線",c.other?c.other+" 則其他版本":""].filter(Boolean).join(" · ")));b.append(left,node("span","arrow","→"));b.onclick=()=>openConversation(c);list.append(b);
 }
 if(!filtered.length)empty(list,"沒有符合的原文窗口");host.append(list);
 if(total>1){const nav=node("div","archive-controls");for(const [label,delta] of [["上一頁",-1],["下一頁",1]]){const b=node("button","quiet",label);b.disabled=archivePage+delta<0||archivePage+delta>=total;b.onclick=()=>{archivePage+=delta;render();host.scrollIntoView({block:"start"});};nav.append(b);}host.append(nav);}
}
function openConversation(c,index=0,anchor=""){
 if(!c.parts.length){readerSerial++;if(!$("reader").open)$("reader").showModal();$("doc").textContent="本窗口沒有可見文字訊息。";$("doc-nav").replaceChildren();return;}
 const p=c.parts[index];openFile({path:p.path},c,index,anchor);
}
function readerNav(c,index){
 const nav=$("doc-nav");nav.replaceChildren();
 const title=node("strong","",c.title);nav.append(title,node("small","",archiveNames[c.category]+" · "+c.main+" 則主線 · "+c.other+" 則其他版本"));
 const controls=node("div","archive-controls");const sel=node("select");sel.setAttribute("aria-label","對話段落");
 c.parts.forEach((p,i)=>{const opt=node("option","",(p.kind==="main"?"主線":"其他版本")+" · 第 "+p.number+" 段");opt.value=String(i);sel.append(opt);});sel.value=String(index);sel.onchange=()=>openConversation(c,Number(sel.value));
 const prev=node("button","quiet","上一段"),next=node("button","quiet","下一段");prev.disabled=index===0;next.disabled=index===c.parts.length-1;prev.onclick=()=>openConversation(c,index-1);next.onclick=()=>openConversation(c,index+1);controls.append(prev,sel,next);nav.append(controls);
 const search=node("div","archive-controls"),input=node("input");input.type="search";input.placeholder="搜尋此窗口全文";input.setAttribute("aria-label","搜尋此窗口全文");const btn=node("button","quiet","搜尋");const results=node("div","archive-results");search.append(input,btn);nav.append(search,results);
 async function run(){const keyword=input.value.trim().toLocaleLowerCase();if(!keyword)return;const seq=readerSerial,g=generation;btn.disabled=true;results.replaceChildren(node("small","","搜尋中…"));
  let hits=0,fail=0;for(let i=0;i<c.parts.length;i++){if(seq!==readerSerial||g!==generation||!$("reader").open)return;try{const d=await api("read",{path:c.parts[i].path});if(seq!==readerSerial||g!==generation||!$("reader").open)return;const match=d.text.toLocaleLowerCase().indexOf(keyword);if(match>=0){if(!hits)results.replaceChildren();hits++;const b=node("button","file", (c.parts[i].kind==="main"?"主線":"其他版本")+" "+c.parts[i].number+" · "+d.text.slice(Math.max(0,match-20),match+keyword.length+45).replace(/\n/g," "));b.onclick=()=>openConversation(c,i,keyword);results.append(b);}}catch{fail++;}}
  if(seq===readerSerial){btn.disabled=false;if(!hits)results.replaceChildren(node("small","","沒有符合的文字"));if(fail)results.append(node("small","","有 "+fail+" 段未能讀取，結果可能不完整。"));}
 }
 btn.onclick=run;input.onkeydown=e=>{if(e.key==="Enter"&&!btn.disabled)run();};
}
function openSource(path,anchor){
 const c=archive.find(c=>c.parts.some(p=>p.path===path));
 if(c){openConversation(c,c.parts.findIndex(p=>p.path===path),anchor);return;}
 openFile({path},null,0,anchor);
}
async function openFile(f,c=null,index=0,anchor=""){
 const g=generation,seq=++readerSerial;const dlg=$("reader");$("doc").textContent="讀取中…";$("doc-category").textContent=c?"原文檔案館":category(f.path);$("doc-path").textContent=f.path;$("doc-nav").replaceChildren();if(c)readerNav(c,index);if(!dlg.open)dlg.showModal();
 try{
  if(f.text===undefined){const d=await api("read",{path:f.path});if(g!==generation||seq!==readerSerial||!dlg.open)return;f.text=d.text;f.title=d.text.match(/^#\s+(.+)$/m)?.[1];}
  if(g!==generation||seq!==readerSerial||!dlg.open)return;
  const article=$("doc");article.replaceChildren();let target=null;
  for(const line of f.text.split("\n")){
   const src=!c&&line.match(/^(?:來源：)?(collection\/archive\/[a-z0-9-]+\/(?:main|versions)-\d+\.txt)(?:#([a-z0-9-]+))?$/i);
   const m=line.match(/^(#{1,3})\s+(.+)$/);
   let e;if(src){e=node("button","source-link","查看原始對話 →");e.onclick=()=>openSource(src[1],src[2]||"");}else e=m?node("h"+m[1].length,"",m[2]):node("div","",line||" ");
   article.append(e);if(anchor&&!target&&line.toLocaleLowerCase().includes(anchor.toLocaleLowerCase())){target=e;e.classList.add("source-highlight");}
  }
  if(target)target.scrollIntoView({block:"center"});else article.scrollIntoView({block:"start"});
 }catch(e){if(g===generation&&seq===readerSerial&&dlg.open)$("doc").textContent=e.message;}
}
$("login-form").addEventListener("submit",async e=>{e.preventDefault();$("login-submit").disabled=true;$("login-error").textContent="";
 try{
  const s=await requestAuth("password",{email:$("email").value,password:$("password").value});
  authEpoch++;access=s.access_token;refreshToken=s.refresh_token;deadline=Date.now()+SESSION_MS;rememberId=null;
  removeSaved(null);
  if($("remember-login").checked){rememberId=crypto.randomUUID();if(!saveRemembered()){rememberId=null;setNotice("此瀏覽器無法保存登入，關閉後需重新登入。");}}
  $("password").value="";armExpiry();await showWorld();
 }catch(err){$("login-error").textContent=err.message;}finally{$("login-submit").disabled=false;}});
$("refresh").onclick=()=>{if(checkExpiry())return load();};
$("logout").onclick=()=>{const token=access;lockPage();if(token)revoke(token);};
$("search").oninput=()=>{archivePage=0;render();};$("all").onclick=()=>navigate("all");$("menu").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");$("close-reader").onclick=()=>$("reader").close();$("reader").addEventListener("close",()=>{readerSerial++;$("doc").replaceChildren();$("doc-nav").replaceChildren();$("doc-path").textContent="";});$("reader").addEventListener("click",e=>{if(e.target===$("reader"))$("reader").close();});document.querySelector(".brand").onclick=e=>{e.preventDefault();navigate("home");};
render();
restoreRemembered();
