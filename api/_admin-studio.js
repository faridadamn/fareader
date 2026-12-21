import {getSql} from "./_admin-data.js";
import {validateDate} from "./_admin-calendar.js";
import {master,formats,metricKeys,fail,validId,text,link,checkValues,complete,metricValues,ideaSummary} from "./_studio-rules.js";
const kinds=new Set(["book","insight","knowledge","research","repo"]);
const statuses=new Set(["planned","production","review","ready","published","cancelled"]);
const sourceLink=(kind,id)=>"https://fareader.vercel.app/admin/calendar.html?sourceType="+encodeURIComponent(kind)+"&sourceId="+encodeURIComponent(id);
function mapSource(kind,row){
 const original=kind==="book"&&row.book_status==="published"&&row.slug?"https://fareader.vercel.app/b/"+encodeURIComponent(row.slug):safeLink(row.original_url);
 const preview=sourceLink(kind,row.id);
 return {kind,id:String(row.id),title:row.title||"Tanpa judul",subtitle:row.subtitle||"",url:kind==="repo"?link(row.url,true):(original||preview),preview_url:kind==="repo"?null:preview,original_url:original};
}
function safeLink(v){try{return link(v)}catch{return null}}
async function catalogRows(sql,kind,q,id=null){
 const pattern="%"+q+"%";const match=id!==null;
 if(!kinds.has(kind))throw fail("Jenis sumber tidak valid.");
 if(match&&kind!=="knowledge"&&!validId(id))throw fail("ID sumber tidak valid.");
 if(kind==="book")return match?await sql`select id,title,concat_ws(' · ',original_author,status::text) subtitle,description body,slug::text slug,status::text book_status from public.books where id=${id}::uuid`:await sql`select id,title,concat_ws(' · ',original_author,status::text) subtitle,slug::text slug,status::text book_status from public.books where title ilike ${pattern} or original_author ilike ${pattern} order by title,id limit 50`;
 if(kind==="insight")return match?await sql`select id,title,concat_ws(' · ',status,format) subtitle,coalesce(nullif(content_markdown,''),nullif(thesis,''),posts::text) body,case when status='published' then published_url end original_url from public.content_drafts where id=${id}::uuid`:await sql`select id,title,concat_ws(' · ',status,format) subtitle,case when status='published' then published_url end original_url from public.content_drafts where status<>'rejected' and (title ilike ${pattern} or thesis ilike ${pattern}) order by created_at desc,id limit 50`;
 if(kind==="knowledge")return match?await sql`select t.id,t.title,t.keywords subtitle,concat_ws(E'\n\n',t.keywords,(select string_agg(concat_ws(E'\n',f.fact,f.detail,f.source_title),E'\n\n' order by f.position) from (select fact,detail,source_title,position from public.knowledge_facts where topic_id=t.id order by position limit 30) f)) body from public.knowledge_topics t where t.id=${id}`:await sql`select id,title,keywords subtitle from public.knowledge_topics where title ilike ${pattern} or keywords ilike ${pattern} order by position,id limit 50`;
 if(kind==="research")return match?await sql`select id,title,concat_ws(' · ',provider,author) subtitle,coalesce(nullif(body_markdown,''),body_text) body,canonical_url original_url from public.content_sources where id=${id}::uuid`:await sql`select id,title,concat_ws(' · ',provider,author) subtitle,canonical_url original_url from public.content_sources where title is not null and (title ilike ${pattern} or author ilike ${pattern}) order by created_at desc,id limit 50`;
 return match?await sql`select id,title,category subtitle,source_url url from public.content_source_catalog where id=${id}::uuid`:await sql`select id,title,category subtitle,source_url url from public.content_source_catalog where title ilike ${pattern} or category ilike ${pattern} order by title,id limit 50`;
}
async function getSource(sql,kind,id){id=text(id,250,"ID sumber",true);const [row]=await catalogRows(sql,kind,"",id);if(!row)throw fail("Sumber tidak ditemukan.",404);return {...mapSource(kind,row),body:String(row.body||"").slice(0,60000),slug:row.slug||null};}
async function resolveSource(tx,b){
 const kind=b.source_kind;
 if(kind==="original")return {kind,id:null,title:"Ide original",url:null};
 if(kind==="external")return {kind,id:null,title:text(b.source_title,500,"Judul sumber",true),url:link(b.source_url,true)};
 if(!kinds.has(kind))throw fail("Pilih sumber atau ide original.");
 const src=await getSource(tx,kind,b.source_id);
 return {kind,id:src.id,title:src.title,url:src.url};
}
function date(v){return v?validateDate(v):null;}
function version(v){if(!Number.isInteger(v)||v<1)throw fail("Versi tidak valid. Muat ulang studio.");return v;}
async function loadIdeas(sql){
 const ideas=await sql`select * from public.content_ideas order by archived,updated_at desc,id limit 300`;
 const assets=ideas.length?await sql`select *, planned_date::text planned_date,published_date::text published_date,measured_date::text measured_date from public.content_calendar where idea_id in ${sql(ideas.map(i=>i.id))} order by created_at,id`:[];
 const byIdea=new Map();for(const a of assets){if(!byIdea.has(a.idea_id))byIdea.set(a.idea_id,[]);byIdea.get(a.idea_id).push(a);}
 return {ideas:ideas.map(i=>({...i,assets:byIdea.get(i.id)||[],...ideaSummary(i,byIdea.get(i.id)||[])})),master,formats,metricKeys};
}
async function writeIdea(sql,b,id){
 const title=text(b.title,500,"Judul ide",true),category=text(b.category,100,"Pilar"),objective=text(b.objective,300,"Tujuan"),brief=text(b.brief,8000,"Master brief"),checks=checkValues(b.master_checks,master);
 const archived=b.archived===true;
 return sql.begin(async tx=>{
  let src;
  if(id){
   if(!validId(id))throw fail("ID ide tidak valid.");
   const [old]=await tx`select * from public.content_ideas where id=${id}::uuid for update`;
   if(!old||old.version!==version(b.version))throw fail("Ide berubah atau tidak ditemukan. Muat ulang.",409);
   // Retain a verified source even if the original was removed from its catalog.
   if(old.source_kind===b.source_kind&&String(old.source_id||"")===String(b.source_id||"")&&old.source_kind!=="external")src={kind:old.source_kind,id:old.source_id,title:old.source_title,url:old.source_url};
   else src=await resolveSource(tx,b);
   if(!complete(checks,master)){
    const [ready]=await tx`select count(*)::int n from public.content_calendar where idea_id=${id}::uuid and status in ('ready','published')`;
    if(ready.n)throw fail("Master brief diperlukan oleh kartu siap/published. Revisi status kartu lebih dulu.");
   }
   const [r]=await tx`update public.content_ideas set title=${title},category=${category},objective=${objective},brief=${brief},source_kind=${src.kind},source_id=${src.id},source_title=${src.title},source_url=${src.url},master_checks=${tx.json(checks)},archived=${archived},updated_at=now(),version=version+1 where id=${id}::uuid returning *`;return r;
  }
  src=await resolveSource(tx,b);
  const [r]=await tx`insert into public.content_ideas(title,category,objective,brief,source_kind,source_id,source_title,source_url,master_checks,archived) values(${title},${category},${objective},${brief},${src.kind},${src.id},${src.title},${src.url},${tx.json(checks)},${archived}) returning *`;
  const initial=Array.isArray(b.initial_formats)?[...new Set(b.initial_formats)]:[];
  if(initial.length>Object.keys(formats).length||initial.some(k=>!Object.hasOwn(formats,k)))throw fail("Pilihan format tidak valid.");
  for(const k of initial){const f=formats[k];await tx`insert into public.content_calendar(idea_id,asset_type,title,channel,format,category,objective,brief,status) values(${r.id}::uuid,${k},${title},${f.channel},${f.label},${category},${objective},'','planned')`;}
  return r;
 });
}
async function writeAsset(sql,b,id){
 if(!validId(b.idea_id)||!Object.hasOwn(formats,b.asset_type))throw fail("Ide atau format tidak valid.");
 const f=formats[b.asset_type],title=text(b.title,500,"Judul konten",true),status=b.status;
 if(!statuses.has(status))throw fail("Status tidak valid.");
 const checks=checkValues(b.checklist,f.checks),artifact=link(b.artifact_url),published=link(b.published_url),publishedDate=date(b.published_date),planned=date(b.planned_date),measured=date(b.measured_date),metrics=metricValues(b.metrics);
 if(["ready","published"].includes(status)&&(!complete(checks,f.checks)||!artifact))throw fail("Lengkapi checklist dan link hasil sebelum siap / published.");
 if(status==="published"&&(!published||!publishedDate))throw fail("Isi link dan tanggal publikasi.");
 if(Object.keys(metrics).length&&(!measured||status!=="published"))throw fail("Engagement perlu status Published dan tanggal pengukuran.");
 const brief=text(b.brief,8000,"Brief"),cta=text(b.cta,500,"CTA"),assignee=text(b.assignee,150,"PIC"),notes=text(b.production_notes,8000,"Catatan");
 return sql.begin(async tx=>{
  const [idea]=await tx`select * from public.content_ideas where id=${b.idea_id}::uuid for update`;
  if(!idea||idea.archived)throw fail("Ide tidak ditemukan atau diarsipkan.",409);
  if(["ready","published"].includes(status)&&!complete(idea.master_checks,master))throw fail("Selesaikan checklist master ide terlebih dahulu.");
  let r;
  if(!id){
   [r]=await tx`insert into public.content_calendar(idea_id,asset_type,title,channel,format,category,objective,brief,cta,assignee,status,planned_date,checklist,artifact_url,published_url,published_date,metrics,measured_date,production_notes) values(${idea.id}::uuid,${b.asset_type},${title},${f.channel},${f.label},${idea.category},${idea.objective},${brief},${cta},${assignee},${status},${planned}::date,${tx.json(checks)},${artifact},${published},${publishedDate}::date,${tx.json(metrics)},${measured}::date,${notes}) returning *`;
  }else{
   if(!validId(id))throw fail("ID kartu tidak valid.");
   [r]=await tx`update public.content_calendar set asset_type=${b.asset_type},title=${title},channel=${f.channel},format=${f.label},category=${idea.category},objective=${idea.objective},brief=${brief},cta=${cta},assignee=${assignee},status=${status},planned_date=${planned}::date,checklist=${tx.json(checks)},artifact_url=${artifact},published_url=${published},published_date=${publishedDate}::date,metrics=${tx.json(metrics)},measured_date=${measured}::date,production_notes=${notes},updated_at=now(),version=version+1 where id=${id}::uuid and idea_id=${idea.id}::uuid and version=${version(b.version)} returning *`;
   if(!r)throw fail("Kartu berubah atau tidak ditemukan. Muat ulang.",409);
  }
  await tx`update public.content_ideas set updated_at=now(),version=version+1 where id=${idea.id}::uuid`;
  return r;
 });
}
export async function studioRequest(method,params,body){
 const sql=getSql(),action=params.get("action")||"list",id=params.get("id")||null;
 if(method==="GET"){
  if(action==="list")return loadIdeas(sql);
  if(action==="sources"){const kind=params.get("kind")||"book",q=text(params.get("q"),160,"Pencarian");return {items:(await catalogRows(sql,kind,q)).map(r=>mapSource(kind,r))};}
  if(action==="source")return getSource(sql,params.get("kind"),id);
 }
 if((method==="POST"||method==="PATCH")&&body&&typeof body==="object"&&!Array.isArray(body)){
  if(method==="PATCH"&&!id)throw fail("ID wajib diisi.");
  if(action==="idea")return writeIdea(sql,body,method==="PATCH"?id:null);
  if(action==="asset")return writeAsset(sql,body,method==="PATCH"?id:null);
 }
 throw fail("Aksi tidak tersedia.",405);
}
