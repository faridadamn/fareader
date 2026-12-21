// Single server-side definition of the readiness gates, returned to the admin UI.
export const master = {source:"Sumber / konteks diverifikasi", angle:"Angle dan audiens ditetapkan", evidence:"Fakta & referensi diperiksa", brief:"Master brief disusun", approval:"Master brief disetujui"};
const core = {angle:"Angle & hook",script:"Naskah / copy",quality:"Fact-check, hak pakai & brand",approval:"Review final & approval"};
const visual = {angle:core.angle,script:core.script,design:"Desain visual",export:"Ekspor sesuai ukuran",quality:core.quality,approval:core.approval};
const video = {angle:core.angle,script:"Script & storyboard",visual:"Footage / motion",audio:"Voice-over / audio",edit:"Edit & subtitle",export:"Ekspor & metadata",quality:core.quality,approval:core.approval};
const article = {angle:core.angle,script:"Draft naskah",edit:"Penyuntingan",metadata:"Judul, CTA & metadata",quality:core.quality,approval:core.approval};
export const formats = {
 threads:{channel:"Threads",label:"Utas Threads",checks:{...core,cta:"CTA & urutan utas"}},
 linkedin:{channel:"LinkedIn",label:"Posting LinkedIn",checks:{...core,cta:"CTA & format LinkedIn"}},
 infographic:{channel:"LinkedIn",label:"Infografis LinkedIn",checks:visual},
 ig_quote:{channel:"Instagram",label:"Quote / Story 9:16",checks:visual},
 ig_carousel:{channel:"Instagram",label:"Carousel Instagram",checks:visual},
 ig_reels:{channel:"Instagram",label:"Reels Instagram",checks:video},
 yt_long:{channel:"YouTube",label:"YouTube long-form",checks:{...video,thumbnail:"Thumbnail & judul"}},
 yt_shorts:{channel:"YouTube",label:"YouTube Shorts",checks:video},
 tiktok:{channel:"TikTok",label:"TikTok",checks:video},
 blog:{channel:"FAReader",label:"Artikel FAReader",checks:article},
 podcast:{channel:"Podcast",label:"Podcast / audio",checks:{angle:core.angle,script:"Naskah audio",audio:"Rekaman / voice-over",edit:"Mixing & edit",metadata:"Cover dan metadata",quality:core.quality,approval:core.approval}},
 facebook:{channel:"Facebook",label:"Posting Facebook",checks:core},
 x:{channel:"X",label:"Posting X",checks:core},
 other:{channel:"Other",label:"Format lainnya",checks:core}
};
export const metricKeys = {views:"Views / impressions",reach:"Reach",likes:"Likes",comments:"Komentar",shares:"Shares",saves:"Saves",clicks:"Klik",watch_minutes:"Watch time (menit)",followers:"Followers gained"};
export const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export const validId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function text(v,max,label,required=false){if(v!=null&&typeof v!=="string")throw fail(label+" tidak valid.");const s=(v||"").trim();if(s.length>max||required&&!s)throw fail(label+" wajib valid (maks. "+max+" karakter).");return s;}
export function link(v,required=false){const s=text(v,2048,"Link",required);if(!s)return null;try{const u=new URL(s);if(!["http:","https:"].includes(u.protocol)||!u.hostname||u.username||u.password)throw Error();return u.href;}catch{throw fail("Gunakan link HTTP(S) yang valid.");}}
export function checkValues(v,keys){return Object.fromEntries(Object.keys(keys).map(k=>[k,v?.[k]===true]));}
export function countChecks(v,keys){return Object.keys(keys).filter(k=>v?.[k]===true).length;}
export const complete=(v,keys)=>countChecks(v,keys)===Object.keys(keys).length;
export function metricValues(v){const out={};for(const k of Object.keys(metricKeys)){const raw=v?.[k];if(raw==null||raw==="")continue;const n=Number(raw);if(!Number.isSafeInteger(n)||n<0||n>1000000000000)throw fail(metricKeys[k]+" harus bilangan bulat nonnegatif.");out[k]=n;}return out;}
export function ideaSummary(idea,assets){const active=assets.filter(a=>a.status!=="cancelled");let done=countChecks(idea.master_checks,master),total=Object.keys(master).length;const masterReady=complete(idea.master_checks,master);for(const a of active){const keys=formats[a.asset_type]?.checks||core;done+=countChecks(a.checklist,keys)+(a.artifact_url?1:0);total+=Object.keys(keys).length+1;}const published=active.filter(a=>a.status==="published").length;const readiness=Math.round(done/total*100);let status="Ide awal";if(idea.archived)status="Diarsipkan";else if(active.length&&published===active.length&&masterReady)status="Published";else if(published)status="Sebagian published";else if(masterReady&&active.length&&active.every(a=>["ready","published"].includes(a.status)&&complete(a.checklist,formats[a.asset_type]?.checks||core)))status="Siap post";else if(active.length&&active.some(a=>a.status!=="planned"||countChecks(a.checklist,formats[a.asset_type]?.checks||core)>0))status="Produksi";else if(masterReady)status="Master siap";else if(countChecks(idea.master_checks,master)>0)status="Riset & brief";return {status,readiness,done,total,masterReady,published,active:active.length};}
