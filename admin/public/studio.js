const $=id=>document.getElementById(id);
const kinds={original:"Ide original",book:"Lexis Book",insight:"Lexis Insight",knowledge:"Lexis Knowledge",research:"Sumber riset",repo:"Aset repo /task",external:"Link eksternal"};
const statusLabels={planned:"Belum mulai",production:"Produksi",review:"Review",ready:"Siap post",published:"Published",cancelled:"Dibatalkan"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const safe=v=>{try{const u=new URL(v);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}};
const anchor=(v,label)=>safe(v)?`<a href="${esc(safe(v))}" ${new URL(safe(v)).pathname==="/admin/calendar.html"&&new URL(safe(v)).hostname==="fareader.vercel.app"?"data-source-preview":'target="_blank" rel="noopener noreferrer"'}>${esc(label)} ↗</a>`:"";
const dollars=new Intl.NumberFormat("id-ID");
const number=v=>dollars.format(Number(v)||0);
const d=v=>v?String(v).slice(0,10):"Belum dijadwalkan";
const state={ideas:[],master:{},formats:{},metricKeys:{},selected:null,modal:null,source:null,searchToken:0,loading:0,loaded:false};
const dialog=$("studioDialog"), form=$("studioForm");
let timer;
const field=n=>form.elements.namedItem(n);
const input=(name,label,value="",attrs="")=>`<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const area=(name,label,value="",rows=4)=>`<label>${esc(label)}<textarea name="${name}" rows="${rows}" maxlength="8000">${esc(value)}</textarea></label>`;
const options=(o,selected)=>Object.entries(o).map(([k,v])=>`<option value="${esc(k)}" ${k===selected?"selected":""}>${esc(v)}</option>`).join("");
const checks=(prefix,keys,values={})=>Object.entries(keys).map(([k,l])=>`<label class="checkline"><input type="checkbox" name="${prefix}${k}" ${values?.[k]?"checked":""}>${esc(l)}</label>`).join("");
const readChecks=(prefix,keys)=>Object.fromEntries(Object.keys(keys).map(k=>[k,!!field(prefix+k)?.checked]));
const progress=(done,total)=>{const p=total?Math.round(done/total*100):0;return `<div class="progress-head"><span class="studio-caption">${done}/${total} tahap selesai</span><strong>${p}%</strong></div><div class="studio-progress" role="progressbar" aria-label="Kesiapan" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p}%"></span></div>`};
const done=(values,keys)=>Object.keys(keys).filter(k=>values?.[k]===true).length;
const tag=(label,cls="")=>`<span class="studio-tag ${esc(cls)}">${esc(label)}</span>`;
function api(action,params={},opts={}){
 const password=sessionStorage.getItem("fa-reader-admin-password");
 if(!password){location.replace("/admin/");return Promise.reject(new Error("Sesi admin diperlukan."))}
 const query=new URLSearchParams({resource:"studio",action,...params});
 return fetch("/api/admin/books?"+query,{...opts,cache:"no-store",headers:{"X-Admin-Password":password,...(opts.body?{"Content-Type":"application/json"}:{})}}).then(async r=>{
  if(r.status===401){sessionStorage.removeItem("fa-reader-admin-password");location.replace("/admin/");throw Error("Sesi berakhir.")}
  const data=await r.json().catch(()=>({error:"Server mengembalikan "+r.status}));
  if(!r.ok)throw Error(data.error||"Permintaan gagal.");return data;
 });
}
const getIdea=()=>state.ideas.find(i=>i.id===state.selected);
function tab(which){$("ideasView").hidden=which!=="ideas";$("calendarView").hidden=which==="ideas";$("ideasTab").setAttribute("aria-pressed",String(which==="ideas"));$("calendarTab").setAttribute("aria-pressed",String(which!=="ideas"));if(which!=="ideas")document.dispatchEvent(new Event("studio:refresh-calendar"));}
function setStatus(t){$("studioStatus").textContent=t}
function renderList(){
 const q=$("ideaSearch").value.toLowerCase().trim(),filter=$("ideaFilter").value;
 const list=state.ideas.filter(i=>(filter==="all"||i.archived===(filter==="archived"))&&[i.title,i.category,i.source_title].join(" ").toLowerCase().includes(q));
 const active=state.ideas.filter(i=>!i.archived),assets=active.flatMap(i=>i.assets.filter(a=>a.status!=="cancelled"));
 $("ideaStats").innerHTML=[["Ide aktif",active.length],["Kartu konten",assets.length],["Siap post",assets.filter(a=>a.status==="ready").length],["Published",assets.filter(a=>a.status==="published").length]].map(([l,v])=>`<div class="stat"><small>${l}</small><strong>${number(v)}</strong></div>`).join("");
 $("ideaList").innerHTML=list.length?list.map(i=>`<button class="idea-row" type="button" data-idea-id="${esc(i.id)}" aria-pressed="${i.id===state.selected}"><strong>${esc(i.title)}</strong><small>${esc(kinds[i.source_kind]||i.source_kind)} · ${i.active} kartu · ${esc(i.status)}</small>${progress(i.done,i.total)}</button>`).join(""):'<p class="empty">Belum ada ide yang cocok.</p>';
}
function renderAsset(a,i){
 const f=state.formats[a.asset_type],keys=f?.checks||{},metricEntries=Object.entries(a.metrics||{}).filter(([k])=>Object.hasOwn(state.metricKeys,k));
 return `<article class="asset-card"><div class="asset-head"><div><div class="asset-platform">${esc(a.channel)} · ${esc(a.format)}</div><h3>${esc(a.title)}</h3></div>${tag(statusLabels[a.status]||a.status,a.status)}</div>
  ${progress(done(a.checklist,keys)+(a.artifact_url?1:0),Object.keys(keys).length+1)}
  <div class="master-list">${Object.entries(keys).map(([k,l])=>`<span class="master-chip ${a.checklist?.[k]?"done":""}">${a.checklist?.[k]?"✓ ":"○ "}${esc(l)}</span>`).join("")}<span class="master-chip ${a.artifact_url?"done":""}">${a.artifact_url?"✓ ":"○ "}Link hasil</span></div>
  <div class="asset-meta"><span>Jadwal: ${esc(d(a.planned_date))}</span><span>PIC: ${esc(a.assignee||"—")}</span></div>
  ${a.brief?`<p class="brief-text">${esc(a.brief)}</p>`:""}<div class="asset-links">${anchor(a.artifact_url,"File hasil")}${anchor(a.published_url,"Post live")}</div>
  ${metricEntries.length?`<div class="metrics-grid">${metricEntries.map(([k,v])=>`<div class="metric"><small>${esc(state.metricKeys[k])}</small><strong>${number(v)}</strong></div>`).join("")}</div><p class="studio-caption">Diukur: ${esc(d(a.measured_date))}</p>`:'<p class="studio-caption">Engagement belum dicatat.</p>'}
  <div class="asset-actions"><button type="button" data-asset-id="${esc(a.id)}" ${i.archived?"disabled":""}>Detail &amp; edit</button></div></article>`;
}
function renderDetail(){
 const i=getIdea();
 if(!i){$("ideaDetail").innerHTML='<div class="studio-placeholder"><h2>Mulai dari satu ide</h2><p>Pilih ide dari bank ide atau ambil aset yang sudah ada dari Lexis dan repo.</p><button type="button" class="primary" data-new-idea>＋ Buat ide</button></div>';return}
 $("ideaDetail").innerHTML=`<div class="detail-title"><div><div class="studio-caption">${esc(i.category||"Tanpa pilar")} · ${esc(kinds[i.source_kind]||i.source_kind)}</div><h2>${esc(i.title)}</h2>${tag(i.status,i.status==="Published"?"published":i.status==="Siap post"?"ready":"production")}</div><button type="button" data-edit-idea>Edit ide</button></div>
 <div class="idea-summary">${progress(i.done,i.total)}<p class="studio-caption">Kesiapan total = checklist master + seluruh kartu aktif. Kartu dibatalkan tidak dihitung.</p><div class="master-list">${Object.entries(state.master).map(([k,l])=>`<span class="master-chip ${i.master_checks?.[k]?"done":""}">${i.master_checks?.[k]?"✓ ":"○ "}${esc(l)}</span>`).join("")}</div>
 <div class="source-line"><strong>Sumber: ${esc(i.source_title||"Ide original")}</strong>${anchor(i.source_url,"Buka sumber asli")}${i.objective?`<p class="studio-caption">Tujuan: ${esc(i.objective)}</p>`:""}${i.brief?`<p class="brief-text">${esc(i.brief)}</p>`:'<p class="studio-caption">Master brief belum diisi.</p>'}<p class="studio-caption">Dibuat ${esc(d(i.created_at))} · Diperbarui ${esc(d(i.updated_at))}</p></div></div>
 <div class="section-head"><div><h3>Turunan konten</h3><p class="studio-caption">${i.active} aktif · ${i.published} published</p></div><button class="primary" type="button" data-add-asset ${i.archived?"disabled":""}>＋ Kartu konten</button></div>
 <div class="assets-grid">${i.assets.length?i.assets.map(a=>renderAsset(a,i)).join(""):'<p class="empty">Belum ada kartu; tambahkan format pertama.</p>'}</div>`;
}
function render(){renderList();renderDetail();}
async function loadIdeas(select=null){
 const token=++state.loading;setStatus("Memuat bank ide…");
 try{const data=await api("list");if(token!==state.loading)return;Object.assign(state,data,{loaded:true});if(select)state.selected=select;if(!getIdea())state.selected=state.ideas.find(i=>!i.archived)?.id||state.ideas[0]?.id||null;render();setStatus("");}
 catch(e){if(token===state.loading){setStatus("Gagal memuat studio: "+e.message);$("ideaDetail").innerHTML='<p class="empty">Bank ide belum berhasil dimuat. Coba Muat ulang.</p>';}}
}
function openDialog(title,sub,html,mode){state.modal=mode;$("studioDialogTitle").textContent=title;$("studioDialogSub").textContent=sub;$("studioFormBody").innerHTML=html;$("studioFormStatus").textContent="";$("studioSave").disabled=false;dialog.showModal();}
function sourceUI(){
 const kind=field("source_kind").value,box=$("sourceFields");
 if(kind==="original"){box.innerHTML='<p class="studio-caption">Ide dibuat dari nol; link sumber tidak diperlukan.</p>';return;}
 if(kind==="external"){box.innerHTML=input("source_title","Nama sumber",state.source?.kind==="external"?state.source.title:"","required maxlength=500")+input("source_url","Direct link sumber",state.source?.kind==="external"?state.source.url:"","type=url required maxlength=2048");return;}
 box.innerHTML=`<div id="sourceSelected"></div><label>Cari sumber <input type="search" id="sourceSearch" placeholder="Judul, penulis, atau kategori" maxlength="160"></label><div id="sourceResults" role="region" aria-label="Hasil pencarian sumber"></div>`;
 renderSource();$("sourceSearch").addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(searchSources,250)});searchSources();
}
function renderSource(){const box=$("sourceSelected");if(!box)return;const kind=field("source_kind").value,s=state.source;box.innerHTML=s?.kind===kind?`<div class="source-selected"><strong>${esc(s.title)}</strong><div>${anchor(s.url,"Buka sumber")} <button type="button" id="clearSource">Ganti</button></div></div>`:'<p class="studio-caption">Pilih satu sumber untuk menjaga direct link.</p>';$("clearSource")?.addEventListener("click",()=>{state.source=null;renderSource()})}
async function searchSources(){
 const kind=field("source_kind")?.value,box=$("sourceResults");if(!box)return;
 const token=++state.searchToken;box.textContent="Mencari…";
 try{const {items}=await api("sources",{kind,q:$("sourceSearch").value});if(token!==state.searchToken||!dialog.open||field("source_kind")?.value!==kind)return;
 box.innerHTML=items.length?items.map((s,index)=>`<div class="source-result"><strong>${esc(s.title)}</strong><small>${esc(s.subtitle)}</small><div>${anchor(s.url,"Sumber asli")}${s.preview_url&&s.preview_url!==s.url?anchor(s.preview_url,"Preview di Lexis"):""}<button type="button" data-source-index="${index}">Pilih</button></div></div>`).join(""):'<p class="empty">Tidak ada hasil.</p>';
 box.querySelectorAll("[data-source-index]").forEach(b=>b.addEventListener("click",()=>{state.source=items[Number(b.dataset.sourceIndex)];if(!field("title").value.trim())field("title").value=state.source.title;renderSource()}));
 }catch(e){if(token===state.searchToken)box.textContent=e.message;}
}
function editIdea(i=null){
 if(!state.loaded)return;
 state.source=i&&i.source_kind!=="original"?{kind:i.source_kind,id:i.source_id,title:i.source_title,url:i.source_url}:null;
 openDialog(i?"Edit ide induk":"Buat ide induk","Pilih sumber siap pakai atau mulai dari ide original.",`
 <label>Asal ide <select name="source_kind">${options(kinds,i?.source_kind||"original")}</select></label><fieldset id="sourceFields"></fieldset>
 ${input("title","Judul ide",i?.title,"required maxlength=500")}
 <div class="formGrid">${input("category","Pilar konten",i?.category,"maxlength=100")}${input("objective","Tujuan",i?.objective,"maxlength=300")}</div>
 ${area("brief","Master brief / angle / audiens",i?.brief)}
 <fieldset><legend>Checklist master ide</legend>${checks("m_",state.master,i?.master_checks)}</fieldset>
 ${i?`<label class="checkline"><input type="checkbox" name="archived" ${i.archived?"checked":""}>Arsipkan ide (kartu tetap tersimpan)</label>`:`<fieldset><legend>Buat kartu awal (opsional)</legend><div class="format-picks">${checks("f_",Object.fromEntries(Object.entries(state.formats).map(([k,f])=>[k,f.label])))}</div><div class="studio-caption">Kartu dimulai dari 0%, tanpa tanggal posting.</div></fieldset>`}`,
 {type:"idea",id:i?.id,version:i?.version});
 field("source_kind").addEventListener("change",()=>{state.source=null;++state.searchToken;sourceUI()});sourceUI();
}
function assetGates(values={}){
 const key=field("asset_type").value,f=state.formats[key];$("assetChecks").innerHTML=checks("c_",f.checks,values);$("assetCheckHelp").textContent=Object.keys(f.checks).length+" tahap wajib. Status siap membutuhkan semua tahap, link hasil, dan master brief siap.";
}
function editAsset(i,a=null){
 if(!i||i.archived)return;
 const fmt=a?.asset_type||"threads";
 openDialog(a?"Edit kartu konten":"Tambah kartu konten",i.title,`
 <label>Format konten <select name="asset_type" ${a?"disabled":""}>${options(Object.fromEntries(Object.entries(state.formats).map(([k,f])=>[k,f.label])),fmt)}</select></label>
 ${input("title","Judul versi platform",a?.title||i.title,"required maxlength=500")}
 <div class="formGrid">${input("planned_date","Target / jadwal publikasi",a?.planned_date,"type=date min=2000-01-01 max=2099-12-31")}${input("assignee","PIC / agent",a?.assignee,"maxlength=150")}<label>Status <select name="status">${options(statusLabels,a?.status||"planned")}</select></label>${input("cta","CTA",a?.cta,"maxlength=500")}</div>
 ${area("brief","Brief khusus format",a?.brief)}
 <fieldset><legend>Kesiapan produksi</legend><p id="assetCheckHelp" class="studio-caption"></p><div id="assetChecks"></div></fieldset>
 ${input("artifact_url","Link hasil (draft / desain / video / folder)",a?.artifact_url,"type=url maxlength=2048")}
 ${area("production_notes","Catatan produksi / revisi",a?.production_notes,3)}
 <fieldset><legend>Publikasi</legend>${input("published_url","Direct link post live",a?.published_url,"type=url maxlength=2048")}${input("published_date","Tanggal nyata publikasi",a?.published_date,"type=date min=2000-01-01 max=2099-12-31")}</fieldset>
 <fieldset><legend>Engagement (input manual, opsional)</legend><p class="studio-caption">Kosong = belum ada data, bukan nol. Masukkan snapshot dari analytics platform.</p>${input("measured_date","Tanggal pengukuran",a?.measured_date,"type=date min=2000-01-01 max=2099-12-31")}<div class="formGrid">${Object.entries(state.metricKeys).map(([k,l])=>input("metric_"+k,l,a?.metrics?.[k],"type=number min=0 max=1000000000000 step=1")).join("")}</div></fieldset>`,
 {type:"asset",id:a?.id,version:a?.version,ideaId:i.id});
 assetGates(a?.checklist);field("asset_type").addEventListener("change",()=>assetGates());
}
form.addEventListener("submit",async e=>{
 e.preventDefault();const m=state.modal;if(!m||$("studioSave").disabled)return;const b=Object.fromEntries(new FormData(form));
 try{
  if(m.type==="idea"){
   const kind=b.source_kind;b.master_checks=readChecks("m_",state.master);b.archived=!!field("archived")?.checked;b.initial_formats=Object.keys(state.formats).filter(k=>field("f_"+k)?.checked);
   if(!["original","external"].includes(kind)){if(!state.source||state.source.kind!==kind)throw Error("Pilih sumber dari hasil pencarian.");b.source_id=state.source.id;}
  }else{b.idea_id=m.ideaId;b.asset_type=field("asset_type").value;b.checklist=readChecks("c_",state.formats[b.asset_type].checks);b.metrics=Object.fromEntries(Object.keys(state.metricKeys).map(k=>[k,field("metric_"+k).value]));}
  if(m.id)b.version=m.version;
  $("studioSave").disabled=true;$("studioFormStatus").textContent="Menyimpan…";
  const result=await api(m.type,m.id?{id:m.id}:{},{method:m.id?"PATCH":"POST",body:JSON.stringify(b)});
  dialog.close();await loadIdeas(m.type==="idea"?result.id:m.ideaId);setStatus("Tersimpan.");document.dispatchEvent(new Event("studio:refresh-calendar"));
 }catch(err){$("studioFormStatus").textContent=err.message;}
 finally{$("studioSave").disabled=false;}
});
async function openSource(kind,id){
 const sourceDialog=$("sourceDialog");$("sourceTitle").textContent="Memuat sumber…";$("sourceSub").textContent="";$("sourceBody").textContent="Memuat…";sourceDialog.showModal();
 try{const s=await api("source",{kind,id});$("sourceTitle").textContent=s.title;$("sourceSub").textContent=[kinds[s.kind],s.subtitle].filter(Boolean).join(" · ");$("sourceBody").innerHTML=`${anchor(s.original_url,"Buka publikasi / sumber asal")}${s.kind==="repo"?anchor(s.url,"Buka file GitHub"):""}${s.body?`<pre>${esc(s.body)}</pre>`:'<p class="studio-caption">Tidak ada cuplikan teks di bank sumber.</p>'}`;}
 catch(e){$("sourceBody").textContent=e.message;}
}
$("closeSource").addEventListener("click",()=>$("sourceDialog").close());
$("closeStudioDialog").addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>{++state.searchToken;clearTimeout(timer)});
$("ideasTab").addEventListener("click",()=>tab("ideas"));$("calendarTab").addEventListener("click",()=>tab("calendar"));
$("newIdea").addEventListener("click",()=>editIdea());$("refreshIdeas").addEventListener("click",()=>loadIdeas());$("ideaFilter").addEventListener("change",renderList);$("ideaSearch").addEventListener("input",renderList);
$("ideaList").addEventListener("click",e=>{const t=e.target.closest("[data-idea-id]");if(t){state.selected=t.dataset.ideaId;render();}});
$("ideaDetail").addEventListener("click",e=>{const i=getIdea();if(e.target.closest("[data-new-idea]"))editIdea();else if(e.target.closest("[data-edit-idea]"))editIdea(i);else if(e.target.closest("[data-add-asset]"))editAsset(i);else{const t=e.target.closest("[data-asset-id]");if(t)editAsset(i,i.assets.find(a=>a.id===t.dataset.assetId));}});
document.addEventListener("click",e=>{const t=e.target.closest("a[data-source-preview]");if(!t)return;const q=new URL(t.href).searchParams;if(q.has("sourceType")&&q.has("sourceId")){e.preventDefault();openSource(q.get("sourceType"),q.get("sourceId"));}});
document.addEventListener("studio:edit-asset",async e=>{tab("ideas");await loadIdeas(e.detail.ideaId);const i=getIdea(),a=i?.assets.find(a=>a.id===e.detail.assetId);if(a)editAsset(i,a);else setStatus("Kartu tidak ditemukan di bank ide.");});
if(sessionStorage.getItem("fa-reader-admin-password")){tab("ideas");loadIdeas();const q=new URLSearchParams(location.search);if(q.has("sourceType")&&q.has("sourceId"))openSource(q.get("sourceType"),q.get("sourceId"));}
