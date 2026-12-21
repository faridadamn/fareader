const $ = id => document.getElementById(id);
const sessionKey = "fa-reader-admin-password";
const endpoint = "/api/admin/books?resource=calendar";
const statuses = {planned:"Planned", production:"Produksi", review:"Review", ready:"Siap post", published:"Sudah post", cancelled:"Dibatalkan"};
const dateFmt = new Intl.DateTimeFormat("id-ID", {dateStyle:"full", timeZone:"UTC"});
const monthFmt = new Intl.DateTimeFormat("id-ID", {month:"long", year:"numeric", timeZone:"UTC"});
const jakartaToday = () => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Jakarta", year:"numeric", month:"2-digit", day:"2-digit"}).formatToParts(new Date()).filter(p=>p.type!=="literal").reduce((a,p)=>(a[p.type]=p.value,a),{});
const todayParts=jakartaToday();
const today = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
const state = {month:today.slice(0,7), day:today, items:[], backlog:{draft:0,ready:0}, view:"calendar", edit:null, draft:null, request:0, search:0, loading:false};
const form = $("planForm"), editor = $("editor");
let searchTimer;
const field = key => form.elements.namedItem(key);
const escape = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const toDate = d => new Date(`${d}T00:00:00Z`);
const fmtDate = d => dateFmt.format(toDate(d));
const statusClass = s => Object.hasOwn(statuses,s)?s:"planned";
const find = id => state.items.find(i=>i.id===id);
const dateForDay = day => `${state.month}-${String(day).padStart(2,"0")}`;

async function api(query="", options={}) {
  const pass=sessionStorage.getItem(sessionKey);
  if(!pass){location.replace("/admin/");throw new Error("Sesi admin diperlukan.");}
  const headers = new Headers(options.headers || {});
  headers.set("X-Admin-Password",pass);
  if(options.body)headers.set("Content-Type","application/json");
  const response=await fetch(`${endpoint}${query}`,{...options,headers,cache:"no-store"});
  if(response.status===401){sessionStorage.removeItem(sessionKey);location.replace("/admin/");throw new Error("Sesi admin berakhir.");}
  const data=await response.json().catch(()=>({error:`Server mengembalikan ${response.status}.`}));
  if(!response.ok)throw new Error(data.error||"Permintaan gagal.");
  return data;
}

function showError(message="") {$("errorBox").hidden=!message;$("errorBox").textContent=message;}
function visibleItems(){const channel=$("channelFilter").value,status=$("statusFilter").value;return state.items.filter(x=>(channel==="all"||x.channel===channel)&&(status==="all"?x.status!=="cancelled":x.status===status));}
function itemButton(item,detail=false){return `<button type="button" class="entry ${statusClass(item.status)}" data-edit="${escape(item.id)}" aria-label="Edit ${escape(item.title)}"><strong>${escape(item.title)}</strong><small>${detail?escape(item.planned_date.slice(8))+" · ":""}${escape(item.channel)}${" · "+escape(statuses[item.status]||item.status)}</small></button>`;}
function renderStats(){let active=state.items.filter(i=>i.status!=="cancelled");const stats=[["Rencana bulan ini",active.length],["Dalam produksi",active.filter(i=>i.status==="production").length],["Perlu review",active.filter(i=>i.status==="review").length],["Siap post",active.filter(i=>i.status==="ready").length],["Bank draft Insight",state.backlog.draft]];$("calendarStats").innerHTML=stats.map(([label,value])=>`<div class="stat"><small>${label}</small><strong>${Number(value||0).toLocaleString("id-ID")}</strong></div>`).join("");}
function renderCalendar(items){
  const start=toDate(`${state.month}-01`), offset=(start.getUTCDay()+6)%7, days=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate(), total=Math.ceil((offset+days)/7)*7;
  let html=["Sen","Sel","Rab","Kam","Jum","Sab","Min"].map(d=>`<div class="weekday">${d}</div>`).join("");
  for(let i=0;i<total;i++){
    const n=i-offset+1;
    if(n<1||n>days){html+='<div class="day outside" aria-hidden="true"></div>';continue;}
    const date=dateForDay(n), list=items.filter(x=>x.planned_date===date);
    html+=`<div class="day${date===state.day?" current":""}"><div class="dayHead"><button type="button" class="dayNumber" data-day="${date}" aria-pressed="${date===state.day}" aria-label="Lihat ${escape(fmtDate(date))}">${n}</button><button type="button" class="addDay" data-add="${date}" aria-label="Rencanakan pada ${escape(fmtDate(date))}">+</button></div>${list.slice(0,3).map(x=>itemButton(x)).join("")}${list.length>3?`<button type="button" class="more" data-day="${date}">+${list.length-3} lagi</button>`:""}</div>`;
  }
  $("calendar").innerHTML=html;
}
function renderPipeline(items){let lanes=$("statusFilter").value==="cancelled"?["cancelled"]:["planned","production","review","ready","published"];$("pipeline").innerHTML=lanes.map(s=>{let cards=items.filter(x=>x.status===s);return `<section class="lane"><h3>${statuses[s]} <small>${cards.length}</small></h3>${cards.length?cards.map(x=>itemButton(x,true)).join(""):'<p class="laneEmpty">Belum ada rencana</p>'}</section>`;}).join("");}
function renderDay(items){const list=items.filter(i=>i.planned_date===state.day);$("dayDetail").innerHTML=`<div class="detail-head"><div><h3>${escape(fmtDate(state.day))}</h3><p class="empty">${list.length} rencana konten</p></div><button type="button" data-add="${state.day}">+ Tambah pada tanggal ini</button></div>${list.map(x=>`<div class="detail-row"><div><strong>${escape(x.title)}</strong><p>${escape(x.channel)} · ${escape(statuses[x.status]||x.status)}${x.category?" · "+escape(x.category):""}${x.draft_id?" · Insight terhubung: "+escape(x.draft_status||"status belum tersedia"):" · Belum ada insight terhubung"}</p></div><button type="button" data-edit="${escape(x.id)}">Lihat / edit</button></div>`).join("")||'<p class="empty">Belum ada konten pada tanggal ini. Buat ide baru atau hubungkan draft Insight yang sudah ada.</p>'}`;}
function render(){
  $("monthTitle").textContent=monthFmt.format(toDate(`${state.month}-01`));renderStats();
  const items=visibleItems();$("resultText").textContent=`${items.length} rencana ditampilkan`;
  renderCalendar(items);renderPipeline(items);renderDay(items);
  $("calendar").hidden=state.view!=="calendar";$("pipeline").hidden=state.view!=="pipeline";
  $("viewCalendar").setAttribute("aria-pressed",String(state.view==="calendar"));$("viewPipeline").setAttribute("aria-pressed",String(state.view==="pipeline"));
  $("prevMonth").disabled=state.month==="2000-01";$("nextMonth").disabled=state.month==="2099-12";
}
async function load(){
  let request=++state.request;state.loading=true;showError();$("resultText").textContent="Memuat…";$("reload").disabled=true;$("newPlan").disabled=true;
  try{const data=await api(`&month=${encodeURIComponent(state.month)}`);if(request!==state.request)return;state.items=data.items;state.backlog=data.backlog;$("studio").hidden=false;$("loading").hidden=true;render();}
  catch(err){if(request!==state.request)return;state.items=[];$("studio").hidden=false;$("loading").hidden=true;render();showError(`Kalender belum dapat dimuat: ${err.message}`);$("resultText").textContent="Gagal memuat data";}
  finally{if(request===state.request){state.loading=false;$("reload").disabled=false;$("newPlan").disabled=false;}}
}
function moveMonth(delta){let d=toDate(`${state.month}-01`);d.setUTCMonth(d.getUTCMonth()+delta);state.month=d.toISOString().slice(0,7);state.day=state.month===today.slice(0,7)?today:`${state.month}-01`;state.items=[];render();load();}

function renderDraft(){const container=$("selectedDraft");container.replaceChildren();if(!state.draft)return;const btn=document.createElement("button");btn.type="button";btn.textContent="Lepas";btn.addEventListener("click",()=>{state.draft=null;renderDraft();});const span=document.createElement("span");span.textContent=`${state.draft.title} · ${state.draft.status||"status tidak diketahui"}`;const wrapper=document.createElement("div");wrapper.className="draft-picked";wrapper.append(span,btn);container.append(wrapper);}
async function searchDrafts(){let token=++state.search;const results=$("draftResults");results.textContent="Mencari draft…";try{const data=await api(`&action=drafts&q=${encodeURIComponent($("draftSearch").value.trim())}`);if(token!==state.search||!editor.open)return;results.replaceChildren();if(!data.items.length){results.textContent="Tidak ada draft yang cocok.";return;}for(const draft of data.items){const button=document.createElement("button");button.type="button";button.className="draft-row";const title=document.createElement("span");title.textContent=draft.title;const status=document.createElement("small");status.textContent=draft.status;button.append(title,status);button.addEventListener("click",()=>{state.draft=draft;if(!field("title").value.trim())field("title").value=draft.title;if(!field("format").value.trim())field("format").value=draft.format||"";renderDraft();});results.append(button);}}
  catch(err){if(token===state.search&&editor.open)results.textContent=err.message;}}
function openEditor(item=null,date=state.day){
  if(item?.idea_id){document.dispatchEvent(new CustomEvent("studio:edit-asset",{detail:{ideaId:item.idea_id,assetId:item.id}}));return;}
  state.edit=item;state.draft=item?.draft_id?{id:item.draft_id,title:item.draft_title||"Insight terhubung",status:item.draft_status}:null;form.reset();
  $("editorTitle").textContent=item?"Edit rencana konten":"Rencanakan konten";
  const defaults={title:"",planned_date:date,channel:"Threads",category:"",format:"",objective:"",brief:"",cta:"",assignee:"",status:"planned"};
  for(const key of Object.keys(defaults))field(key).value=item?.[key]??defaults[key];
  $("draftSearch").value="";$("formStatus").textContent="";$("savePlan").disabled=false;renderDraft();editor.showModal();searchDrafts();
}
form.addEventListener("submit",async ev=>{
  ev.preventDefault();if($("savePlan").disabled)return;const body=Object.fromEntries(new FormData(form));body.draft_id=state.draft?.id??null;if(state.edit)body.version=state.edit.version;
  const id=state.edit?.id;$("savePlan").disabled=true;$("formStatus").textContent="Menyimpan…";
  try{const item=await api(id?`&id=${encodeURIComponent(id)}`:"",{method:id?"PATCH":"POST",body:JSON.stringify(body)});editor.close();state.month=item.planned_date.slice(0,7);state.day=item.planned_date;$("channelFilter").value="all";$("statusFilter").value=item.status==="cancelled"?"cancelled":"all";await load();}
  catch(err){$("formStatus").textContent=err.message;}
  finally{$("savePlan").disabled=false;}
});
$("closeEditor").addEventListener("click",()=>editor.close());editor.addEventListener("close",()=>{++state.search;clearTimeout(searchTimer);});
$("draftSearch").addEventListener("input",()=>{clearTimeout(searchTimer);++state.search;searchTimer=setTimeout(searchDrafts,300);});
$("studio").addEventListener("click",e=>{const target=e.target.closest("[data-day],[data-add],[data-edit]");if(!target)return;if(target.dataset.day){state.day=target.dataset.day;renderDay(visibleItems());renderCalendar(visibleItems());$("dayDetail").scrollIntoView({block:"nearest"});}else if(target.dataset.add){openEditor(null,target.dataset.add);}else{const item=find(target.dataset.edit);if(item){state.day=item.planned_date;renderDay(visibleItems());openEditor(item);}}});
$("newPlan").addEventListener("click",()=>openEditor());$("prevMonth").addEventListener("click",()=>moveMonth(-1));$("nextMonth").addEventListener("click",()=>moveMonth(1));$("today").addEventListener("click",()=>{state.month=today.slice(0,7);state.day=today;state.items=[];render();load();});$("reload").addEventListener("click",load);
$("channelFilter").addEventListener("change",render);$("statusFilter").addEventListener("change",render);
$("viewCalendar").addEventListener("click",()=>{state.view="calendar";render();});$("viewPipeline").addEventListener("click",()=>{state.view="pipeline";render();});
document.addEventListener("studio:refresh-calendar",load);
if(!sessionStorage.getItem(sessionKey))location.replace("/admin/");else load();

