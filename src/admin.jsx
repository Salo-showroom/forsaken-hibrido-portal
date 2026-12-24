import React,{useState,useEffect} from "react";
import {Plus,Trash2,Save,LogOut,Mail,ArrowUpRight,ArrowUp,ArrowDown,Download,LockKeyhole,RefreshCw,Copy,Upload,Check,X,Clock,Eye,Languages} from "lucide-react";
import {api,PageHeading,Field,Modal} from "./shared";
import {SUPPORTED_LANGS,pickLang} from "./copy";

const LANG_LABEL={es:"ESPAÑOL",en:"ENGLISH",pt:"PORTUGUÊS",ru:"РУССКИЙ"};
const CAT_LABEL={es:"Categoría",en:"Category",pt:"Categoria",ru:"Категория"};

function readImageDataUrl(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result||""));
  reader.onerror=()=>reject(Error("INVALID_IMAGE"));
  reader.readAsDataURL(file);
 });
}

export default function Admin({site,user,lang,t,setAuth,reload,notify,errorText}){
 const [draft,setDraft]=useState(null),[tab,setTab]=useState("content");
 const [users,setUsers]=useState([]),[messages,setMessages]=useState([]),[driveData,setDriveData]=useState({configured:false,items:[]});
 const [voteData,setVoteData]=useState({sites:[],logs:[],origin:""});
 const [rechargeCfg,setRechargeCfg]=useState(null),[recharges,setRecharges]=useState([]),[reviewMap,setReviewMap]=useState({});
 const [voucherModal,setVoucherModal]=useState(null),[qrTick,setQrTick]=useState(0);
 const [busy,setBusy]=useState(false),[setupError,setSetupError]=useState("");

 useEffect(()=>{setDraft(structuredClone({...site.content,videos:site.content.videos||[]}));},[site.content]);
 const loadVotes=()=>api("/admin/vote-sites").then(setVoteData).catch(e=>notify(errorText(e)));
 const loadRecharges=async()=>{
  try{
   const [cfg,list]=await Promise.all([api("/admin/recharge-config"),api("/admin/recharges")]);
   setRechargeCfg(cfg);setRecharges(list.items||[]);
   const nextMap={};
   for(const r of list.items||[]){nextMap[r.id]={leavesApproved:r.leaves_approved??r.leaves_requested??0,gameName:r.game_name,adminNote:r.admin_note||""};}
   setReviewMap(nextMap);
  }catch(e){notify(errorText(e));}
 };
 const loadDrive=()=>api("/admin/drive").then(setDriveData).catch(e=>notify(errorText(e)));

 useEffect(()=>{
  if(user?.role!=="admin")return;
  if(tab==="accounts")api("/admin/users").then(r=>setUsers(r.users)).catch(e=>notify(errorText(e)));
  if(tab==="mailbox"){api("/admin/mail").then(r=>setMessages(r.messages)).catch(e=>notify(errorText(e)));loadDrive();}
  if(tab==="votes")loadVotes();
  if(tab==="recharges")loadRecharges();
 },[tab,user]);

 if(site.adminSetup)return <section className="inner-page section-wrap narrow"><PageHeading label="FORSAKEN HÍBRIDO" title={t.setup} description={t.setupDesc}/><form className="stack-form info-card" onSubmit={async e=>{
  e.preventDefault();setBusy(true);
  try{await api("/admin/setup",Object.fromEntries(new FormData(e.currentTarget)));await reload();notify(t.setupDone);setAuth("login");}
  catch(err){setSetupError(errorText(err));}finally{setBusy(false);}
 }}>
  <Field label={t.username} name="username" defaultValue="NaomySalazar" minLength={4} maxLength={20} pattern="[A-Za-z0-9_]+" required/>
  <Field label={t.email} type="email" name="email" required/>
  <Field label={t.password} type="password" name="password" minLength={10} maxLength={128} required hint={t.passwordHint}/>
  {setupError&&<p className="error-message">{setupError}</p>}
  <button className="gold-button" disabled={busy}>{t.setup}</button>
 </form></section>;

 if(user?.role!=="admin")return <section className="inner-page section-wrap centered"><LockKeyhole size={38}/><h1>{t.admin}</h1><button className="gold-button" onClick={()=>setAuth("login")}>{t.login}</button></section>;
 if(!draft)return null;

 const update=(key,value)=>setDraft(prev=>prev?{...prev,[key]:typeof value==="function"?value(prev[key]):value}:prev);
 const normalizeDownloadLabel=lbl=>typeof lbl==="string"?{es:lbl,en:"",pt:"",ru:""}:{es:lbl?.es||"",en:lbl?.en||"",pt:lbl?.pt||"",ru:lbl?.ru||""};
 const updateDownload=(i,key,value)=>setDraft(prev=>prev?{...prev,downloads:(prev.downloads||[]).map((d,j)=>i===j?{...d,[key]:typeof value==="function"?value(d[key]):value}:d)}:prev);
 const moveDownload=(i,delta)=>setDraft(prev=>{
  if(!prev)return prev;
  const list=[...(prev.downloads||[])];
  const j=i+delta;
  if(j<0||j>=list.length)return prev;
  [list[i],list[j]]=[list[j],list[i]];
  return {...prev,downloads:list};
 });
 const updateNews=(i,key,value)=>setDraft(prev=>prev?{...prev,news:prev.news.map((n,j)=>i===j?{...n,[key]:typeof value==="function"?value(n[key]):value}:n)}:prev);
 const updateVideo=(i,key,value)=>setDraft(prev=>prev?{...prev,videos:prev.videos.map((v,j)=>i===j?{...v,[key]:typeof value==="function"?value(v[key]):value}:v)}:prev);

 const autoTranslateMap=async(sourceText,onApply)=>{
  if(!String(sourceText||"").trim())return;
  setBusy(true);
  try{
   const res=await api("/admin/translate",{text:sourceText,from:"es",targets:["en","pt","ru"]});
   if(res?.translations)onApply(res.translations);
   notify("EN / PT / RU");
  }catch(err){notify(errorText(err));}finally{setBusy(false);}
 };

 const saveContent=async e=>{e.preventDefault();setBusy(true);try{await api("/admin/content",draft,"PUT");await reload();notify(t.savedContent);}catch(err){notify(errorText(err));}finally{setBusy(false);}};
 const uploadNewsImage=async(idx,file)=>{
  if(!file)return;setBusy(true);
  try{const image=await readImageDataUrl(file);const res=await api("/admin/media",{image});updateNews(idx,"imageUrl",res.url);notify(t.savedContent);}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const changeAdminPass=async e=>{
  e.preventDefault();setBusy(true);
  const form=e.currentTarget;
  try{await api("/admin/password",Object.fromEntries(new FormData(form)));form.reset();notify(t.savedContent);}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const linkAccount=async e=>{
  e.preventDefault();setBusy(true);const form=e.currentTarget;
  try{await api("/admin/realm-link",Object.fromEntries(new FormData(form)));form.reset();notify(t.gameLinked);}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const saveVoteSites=async e=>{
  e.preventDefault();setBusy(true);
  try{await api("/admin/vote-sites",{sites:voteData.sites},"PUT");notify(t.savedContent);await loadVotes();}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const syncRewards=async()=>{
  setBusy(true);
  try{const r=await api("/admin/rewards/sync",{});notify(`${t.delivered}: ${r.deliveredCount} · ${t.pending}: ${r.remainingVotes+r.remainingRecharges}`);await loadVotes();}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const uploadQr=async file=>{
  if(!file)return;setBusy(true);
  try{const image=await readImageDataUrl(file);await api("/admin/qr",{image});setQrTick(Date.now());await loadRecharges();notify(t.savedContent);}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const saveRechargeCfg=async e=>{
  e.preventDefault();setBusy(true);
  try{await api("/admin/recharge-config",rechargeCfg,"PUT");notify(t.savedContent);await loadRecharges();}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const reviewVoucher=async(id,action)=>{
  setBusy(true);
  const rv=reviewMap[id]||{};
  try{
   await api(`/admin/recharges/${id}/review`,{action,leavesApproved:Number(rv.leavesApproved||0),gameName:rv.gameName,adminNote:rv.adminNote});
   notify(t.savedContent);await loadRecharges();
  }catch(err){notify(errorText(err));}finally{setBusy(false);}
 };
 const retryDrive=async()=>{
  setBusy(true);
  try{const r=await api("/admin/drive/retry",{});notify(`Drive: ${r.synced}/${r.processed}`);await loadDrive();}
  catch(err){notify(errorText(err));}finally{setBusy(false);}
 };

 const tabs=[
  ["content",t.content],
  ["downloads",t.download],
  ["videos",t.adminVideos],
  ["votes",t.adminVotes],
  ["recharges",t.adminRecharges],
  ["accounts",t.accounts],
  ["mailbox",t.adminDrive]
 ];

 return <section className="inner-page section-wrap admin-page">
  <PageHeading label={`${site.content.title} · ${user.username}`} title={t.admin} description={t.adminDesc}/>
  <div className="admin-tabs">
   {tabs.map(([id,label])=><button key={id} onClick={()=>setTab(id)} className={tab===id?"active":""}>{label}</button>)}
   <button className="text-button" onClick={async()=>{await api("/auth/logout",{});location.reload();}}><LogOut size={15}/>{t.logout}</button>
  </div>

  {tab==="content"&&<>
   <form onSubmit={saveContent} className="admin-form">
    <section className="info-card">
     <div className="split-heading">
      <h3>{t.content}</h3>
      <button type="button" className="outline-button" disabled={busy} onClick={async()=>{
       await autoTranslateMap(draft.headline?.es,tr=>update("headline",cur=>({...cur,...tr})));
       await autoTranslateMap(draft.description?.es,tr=>update("description",cur=>({...cur,...tr})));
      }}><Languages size={15}/>Auto-traducir (EN/PT/RU)</button>
     </div>
     <p className="small-note">Al guardar, cualquier texto en español sin traducción en EN/PT/RU se traduce automáticamente.</p>
     <Field label={t.portalName} value={draft.title} maxLength={80} required onChange={e=>update("title",e.target.value)}/>
     <div className="bilingual-fields">{SUPPORTED_LANGS.map(l=><div key={l}><span className="eyebrow">{LANG_LABEL[l]}</span>
      <label className="field"><span>{t.headline}</span><textarea value={draft.headline?.[l]||""} maxLength={150} required={l==="es"} onChange={e=>update("headline",{...draft.headline,[l]:e.target.value})}/></label>
      <label className="field"><span>{t.description}</span><textarea value={draft.description?.[l]||""} maxLength={1000} required={l==="es"} onChange={e=>update("description",{...draft.description,[l]:e.target.value})}/></label>
     </div>)}</div>
     <Field label="Discord" type="url" placeholder="https://discord.gg/…" value={draft.discord} onChange={e=>update("discord",e.target.value)}/>
    </section>

    <section className="info-card">
     <div className="split-heading">
      <h3>{t.download} ({(draft.downloads||[]).length}/20)</h3>
      <button type="button" className="outline-button" onClick={()=>setTab("downloads")}><Download size={15}/>Gestionar enlaces</button>
     </div>
     <p className="small-note">Administra, reordena y añade enlaces de descarga (Google Drive, Mega, MediaFire, etc.) en la pestaña <b>{t.download}</b>.</p>
    </section>

    <section className="info-card"><h3>{t.news}</h3>
     {draft.news.map((item,i)=><fieldset className="news-editor" key={item.id||i}>
      <div className="news-edit-head">
       <Field label="Fecha / Date" type="date" value={item.date} required onChange={e=>updateNews(i,"date",e.target.value)}/>
       <label className="field"><span>{t.newsImage}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>uploadNewsImage(i,e.target.files?.[0])}/></label>
       <button type="button" className="outline-button" disabled={busy} onClick={async()=>{
        await autoTranslateMap(item.title?.es,tr=>updateNews(i,"title",cur=>({...cur,...tr})));
        await autoTranslateMap(item.category?.es,tr=>updateNews(i,"category",cur=>({...cur,...tr})));
        await autoTranslateMap(item.text?.es,tr=>updateNews(i,"text",cur=>({...cur,...tr})));
       }}><Languages size={14}/>Auto-traducir</button>
       <button type="button" className="icon-button" aria-label="Eliminar" onClick={()=>update("news",draft.news.filter((_,j)=>i!==j))}><Trash2 size={17}/></button>
      </div>
      {item.imageUrl&&<img className="voucher-thumb" src={item.imageUrl} alt=""/>}
      <Field label={t.newsVideo} type="url" placeholder="https://www.youtube.com/watch?v=..." value={item.videoUrl||""} onChange={e=>updateNews(i,"videoUrl",e.target.value)}/>
      <div className="bilingual-fields">{SUPPORTED_LANGS.map(l=><div key={l}><span className="eyebrow">{LANG_LABEL[l]}</span>
       <Field label={t.headline} value={item.title?.[l]||""} maxLength={200} required={l==="es"} placeholder={l==="es"?"":"Auto"} onChange={e=>updateNews(i,"title",{...item.title,[l]:e.target.value})}/>
       <Field label={pickLang(lang,CAT_LABEL)} value={item.category?.[l]||""} maxLength={80} required={l==="es"} placeholder={l==="es"?"":"Auto"} onChange={e=>updateNews(i,"category",{...item.category,[l]:e.target.value})}/>
       <label className="field"><span>{t.description}</span><textarea value={item.text?.[l]||""} maxLength={10000} required={l==="es"} placeholder={l==="es"?"":"Auto"} onChange={e=>updateNews(i,"text",{...item.text,[l]:e.target.value})}/></label>
      </div>)}</div>
     </fieldset>)}
     <button type="button" className="outline-button" disabled={draft.news.length>=20} onClick={()=>update("news",[{id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),category:{es:"NOTICIAS",en:"",pt:"",ru:""},title:{es:"",en:"",pt:"",ru:""},text:{es:"",en:"",pt:"",ru:""},image:"realm",imageUrl:"",videoUrl:""},...draft.news])}><Plus size={16}/>{t.addNews}</button>
    </section>

    <button className="gold-button publish-button" disabled={busy}><Save size={16}/>{busy?t.loading:t.publish}</button>
   </form>

   <form className="info-card stack-form" onSubmit={changeAdminPass} style={{marginTop:24}}>
    <h3>{t.changeAdminPass}</h3>
    <Field label={t.currentPassword} name="currentPassword" type="password" required/>
    <Field label={t.newPassword} name="newPassword" type="password" minLength={10} maxLength={128} required hint={t.passwordHint}/>
    <button className="outline-button" disabled={busy}>{t.submit}</button>
   </form>
  </>}

  {tab==="downloads"&&<form onSubmit={saveContent} className="admin-form">
   <section className="info-card">
    <div className="split-heading">
     <h3>{t.download} ({(draft.downloads||[]).length}/20)</h3>
     <button type="button" className="outline-button" disabled={(draft.downloads||[]).length>=20} onClick={()=>update("downloads",[...(draft.downloads||[]),{id:crypto.randomUUID(),label:{es:"Nuevo enlace de descarga",en:"",pt:"",ru:""},url:""}])}><Plus size={16}/>{t.addDownload}</button>
    </div>
    <p className="small-note">El primer enlace (#1) aparece como botón principal dorado en la página de descargas. Al guardar, cualquier etiqueta en español sin traducción se traduce automáticamente a EN/PT/RU.</p>
    {(draft.downloads||[]).map((item,i)=>{
     const lbl=normalizeDownloadLabel(item.label);
     return <fieldset className="news-editor" key={item.id||i}>
      <div className="news-edit-head">
       <span className="eyebrow">#{i+1}{i===0?" · PRINCIPAL":""}</span>
       <Field label={t.downloadUrl} type="url" placeholder="https://drive.google.com/..." value={item.url||""} required onChange={e=>updateDownload(i,"url",e.target.value)}/>
       <button type="button" className="icon-button" aria-label="Subir" title="Subir" disabled={i===0} onClick={()=>moveDownload(i,-1)}><ArrowUp size={16}/></button>
       <button type="button" className="icon-button" aria-label="Bajar" title="Bajar" disabled={i===(draft.downloads||[]).length-1} onClick={()=>moveDownload(i,1)}><ArrowDown size={16}/></button>
       <button type="button" className="outline-button" disabled={busy} onClick={()=>autoTranslateMap(lbl.es,tr=>updateDownload(i,"label",{...lbl,...tr}))}><Languages size={14}/>Auto-traducir</button>
       <button type="button" className="icon-button" aria-label="Eliminar" title="Eliminar" onClick={()=>update("downloads",(draft.downloads||[]).filter((_,j)=>i!==j))}><Trash2 size={17}/></button>
      </div>
      <div className="bilingual-fields">{SUPPORTED_LANGS.map(l=><div key={l}><span className="eyebrow">{LANG_LABEL[l]}</span>
       <Field label={t.downloadLabel} value={lbl[l]||""} maxLength={120} required={l==="es"} placeholder={l==="es"?"Ej: Cliente Completo (Google Drive)":"Auto"} onChange={e=>updateDownload(i,"label",{...lbl,[l]:e.target.value})}/>
      </div>)}</div>
     </fieldset>;
    })}
    {!(draft.downloads||[]).length&&<p className="small-note">{t.downloadPending}</p>}
   </section>
   <button className="gold-button publish-button" disabled={busy}><Save size={16}/>{busy?t.loading:t.publish}</button>
  </form>}

  {tab==="videos"&&<form onSubmit={saveContent} className="admin-form">
   <section className="info-card"><h3>{t.adminVideos}</h3>
    {(draft.videos||[]).map((v,i)=><fieldset className="news-editor" key={v.id||i}>
     <div className="news-edit-head">
      <Field label="Fecha / Date" type="date" value={v.date} required onChange={e=>updateVideo(i,"date",e.target.value)}/>
      <Field label="URL (YouTube / Twitch / MP4 HTTPS)" type="url" value={v.url} required onChange={e=>updateVideo(i,"url",e.target.value)}/>
      <button type="button" className="outline-button" disabled={busy} onClick={async()=>{
       await autoTranslateMap(v.title?.es,tr=>updateVideo(i,"title",cur=>({...cur,...tr})));
       await autoTranslateMap(v.category?.es,tr=>updateVideo(i,"category",cur=>({...cur,...tr})));
      }}><Languages size={14}/>Auto-traducir</button>
      <button type="button" className="icon-button" aria-label="Eliminar" onClick={()=>update("videos",draft.videos.filter((_,j)=>i!==j))}><Trash2 size={17}/></button>
     </div>
     <div className="bilingual-fields">{SUPPORTED_LANGS.map(l=><div key={l}><span className="eyebrow">{LANG_LABEL[l]}</span>
      <Field label={t.headline} value={v.title?.[l]||""} maxLength={200} required={l==="es"} placeholder={l==="es"?"":"Auto"} onChange={e=>updateVideo(i,"title",{...v.title,[l]:e.target.value})}/>
      <Field label={pickLang(lang,CAT_LABEL)} value={v.category?.[l]||""} maxLength={80} required={l==="es"} placeholder={l==="es"?"":"Auto"} onChange={e=>updateVideo(i,"category",{...v.category,[l]:e.target.value})}/>
     </div>)}</div>
    </fieldset>)}
    <button type="button" className="outline-button" disabled={(draft.videos||[]).length>=20} onClick={()=>update("videos",[{id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),category:{es:"VIDEO",en:"",pt:"",ru:""},title:{es:"",en:"",pt:"",ru:""},url:""},...(draft.videos||[])])}><Plus size={16}/>{t.addVideo}</button>
   </section>
   <button className="gold-button publish-button" disabled={busy}><Save size={16}/>{busy?t.loading:t.publish}</button>
  </form>}

  {tab==="votes"&&<div className="admin-form">
   <div className="info-card split-heading">
    <div><h3>{t.adminVotes}</h3><p className="small-note">Configura tus URLs de votación y copia cada Postback URL en el panel de GTop100 / TopG / XtremeTop100 / Arena-Top100.</p></div>
    <button type="button" className="outline-button" onClick={syncRewards} disabled={busy}><RefreshCw size={15}/>{t.syncRewards}</button>
   </div>
   <form onSubmit={saveVoteSites} className="admin-form">
    {voteData.sites.map((s,i)=>{
     const postbackUrl=`${voteData.origin}/api/vote/postback/${s.id}?secret=${s.postback_secret}`;
     const patch=(k,val)=>setVoteData({...voteData,sites:voteData.sites.map((x,j)=>j===i?{...x,[k]:val}:x)});
     return <section className="info-card" key={s.id}>
      <div className="news-edit-head">
       <strong>{s.name} ({s.adapter_type})</strong>
       <label className="small-note"><input type="checkbox" checked={!!s.enabled} onChange={e=>patch("enabled",e.target.checked?1:0)}/> Activo</label>
      </div>
      <div className="bilingual-fields">
       <Field label="Nombre" value={s.name} onChange={e=>patch("name",e.target.value)} required/>
       <Field label="Hojas de Alma por voto" type="number" min={1} max={100000} value={s.reward_leaves} onChange={e=>patch("reward_leaves",Number(e.target.value))} required/>
      </div>
      <Field label="URL de votación (usa {ref} o {user})" type="url" value={s.vote_url_template} onChange={e=>patch("vote_url_template",e.target.value)} required/>
      <div className="bilingual-fields">
       <Field label="Cooldown (horas)" type="number" min={1} max={168} value={s.cooldown_hours} onChange={e=>patch("cooldown_hours",Number(e.target.value))}/>
       <Field label="IPs permitidas (CSV opcional)" value={s.allowed_ips} onChange={e=>patch("allowed_ips",e.target.value)} placeholder="198.51.100.10, ..."/>
      </div>
      {s.adapter_type==="mmotop_poll"&&<Field label="URL de archivo .txt de votos MMOTop (poll_url)" type="url" value={s.poll_url||""} onChange={e=>patch("poll_url",e.target.value)} placeholder="https://mmotop.ru/votes/...txt"/>}
      <div className="postback-box">
       <small>{s.adapter_type==="mmotop_poll"?"Polling automático cada 5 min:":"Postback URL:"}</small>
       <code>{s.adapter_type==="mmotop_poll"?(s.poll_url||"Configura poll_url arriba y activa el sitio"):postbackUrl}</code>
       {s.adapter_type==="mmotop_poll"
        ?<button type="button" className="outline-button" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await api("/admin/vote-sites/poll",{});notify(`MMOTop: +${r.credited} votos acreditados`);await loadVotes();}catch(err){notify(errorText(err));}finally{setBusy(false);}}}><RefreshCw size={14}/>Leer ahora</button>
        :<button type="button" className="icon-button" onClick={()=>{navigator.clipboard?.writeText(postbackUrl);notify(t.copyOK);}}><Copy size={15}/></button>}
      </div>
     </section>;
    })}
    <button className="gold-button publish-button" disabled={busy}><Save size={16}/>{t.saveVoteSites}</button>
   </form>
  </div>}

  {tab==="recharges"&&rechargeCfg&&<div className="admin-form">
   <section className="info-card">
    <h3>{t.officialQr}</h3>
    <div className="qr-admin-row">
     {rechargeCfg.hasQr?<img className="qr-preview small" src={`/api/public/qr?v=${qrTick}`} alt="QR"/>:<p className="notice">{t.qrPending}</p>}
     <label className="outline-button" style={{cursor:"pointer"}}><Upload size={15}/>{t.uploadQr}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e=>uploadQr(e.target.files?.[0])}/></label>
    </div>
   </section>

   <section className="info-card">
    <h3>Vouchers recibidos ({recharges.filter(r=>r.status==="pending").length} pendientes)</h3>
    {!recharges.length?<p className="small-note">Aún no hay solicitudes de recarga.</p>:recharges.map(r=>{
     const elapsedMin=Math.floor((Date.now()-r.created_at)/60000);
     const slaAlert=r.status==="pending"&&elapsedMin>=45;
     const rv=reviewMap[r.id]||{leavesApproved:r.leaves_requested||0,gameName:r.game_name,adminNote:""};
     const setRv=(k,v)=>setReviewMap({...reviewMap,[r.id]:{...rv,[k]:v}});
     return <article className={"voucher-review-card"+(slaAlert?" sla-alert":"")} key={r.id}>
      <div className="news-edit-head">
       <strong>#{r.id} · {r.username} ({r.character_name}) · {r.amount_paid}</strong>
       <span className={r.status==="approved"?"verified-label":r.status==="rejected"?"error-message":"pending-label"}>
        {r.status} {r.status==="pending"&&`· ${elapsedMin} min`}
       </span>
      </div>
      <p className="small-note">Ref: <strong>{r.reference_code}</strong> · Correo: {r.email} · {new Date(r.created_at).toLocaleString(lang)}</p>
      {slaAlert&&<p className="error-message"><Clock size={14}/> Atención: supera los 45 min del plazo máximo de 1 hora.</p>}
      <div className="voucher-actions">
       <button type="button" className="outline-button" onClick={()=>setVoucherModal(r)}><Eye size={15}/>{t.viewVoucher}</button>
       {r.status==="pending"&&<>
        <Field label={t.gameUsername} value={rv.gameName} onChange={e=>setRv("gameName",e.target.value)}/>
        <Field label="Hojas a entregar" type="number" min={1} max={1000000} value={rv.leavesApproved} onChange={e=>setRv("leavesApproved",e.target.value)}/>
        <Field label="Nota" value={rv.adminNote} onChange={e=>setRv("adminNote",e.target.value)} placeholder="Opcional"/>
        <button type="button" className="gold-button" disabled={busy} onClick={()=>reviewVoucher(r.id,"approve")}><Check size={15}/>{t.approveBtn}</button>
        <button type="button" className="outline-button" disabled={busy} onClick={()=>reviewVoucher(r.id,"reject")}><X size={15}/>{t.rejectBtn}</button>
       </>}
      </div>
     </article>;
    })}
   </section>

   <form onSubmit={saveRechargeCfg} className="info-card stack-form">
    <div className="split-heading">
     <h3>Paquetes e instrucciones de recarga</h3>
     <button type="button" className="outline-button" disabled={busy} onClick={()=>autoTranslateMap(rechargeCfg.instructions?.es,tr=>setRechargeCfg({...rechargeCfg,instructions:{...rechargeCfg.instructions,...tr}}))}><Languages size={14}/>Auto-traducir instrucciones</button>
    </div>
    <p className="small-note">Si escribes el nombre del paquete en español y dejas EN/PT/RU vacíos (o editas el nombre ES), al guardar se traducen automáticamente a inglés, portugués y ruso.</p>
    <Field label="Correo destino de vouchers (opcional, sobrescribe SMTP)" type="email" value={rechargeCfg.notifyEmail||""} onChange={e=>setRechargeCfg({...rechargeCfg,notifyEmail:e.target.value})}/>
    <div className="bilingual-fields">{SUPPORTED_LANGS.map(l=><label className="field" key={l}><span>Instrucciones ({l.toUpperCase()})</span><textarea value={rechargeCfg.instructions?.[l]||""} placeholder={l==="es"?"":"Auto"} onChange={e=>setRechargeCfg({...rechargeCfg,instructions:{...rechargeCfg.instructions,[l]:e.target.value}})}/></label>)}</div>
    {rechargeCfg.packages.map((p,i)=><div className="download-edit" key={i} style={{flexWrap:"wrap"}}>
     <Field label="Nombre ES" value={p.label_es||""} onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,label_es:e.target.value}:x)})}/>
     <Field label="EN (auto)" value={p.label_en||""} placeholder="Auto" onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,label_en:e.target.value}:x)})}/>
     <Field label="PT (auto)" value={p.label_pt||""} placeholder="Auto" onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,label_pt:e.target.value}:x)})}/>
     <Field label="RU (auto)" value={p.label_ru||""} placeholder="Auto" onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,label_ru:e.target.value}:x)})}/>
     <Field label="Precio" value={p.price_label||""} onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,price_label:e.target.value}:x)})}/>
     <Field label="Hojas" type="number" value={p.leaves} onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,leaves:Number(e.target.value)}:x)})}/>
     <Field label="Bonus" type="number" value={p.bonus_leaves} onChange={e=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,bonus_leaves:Number(e.target.value)}:x)})}/>
     <button type="button" className="icon-button" title="Auto-traducir" onClick={()=>autoTranslateMap(p.label_es,tr=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.map((x,j)=>j===i?{...x,label_en:tr.en,label_pt:tr.pt,label_ru:tr.ru}:x)}))}><Languages size={15}/></button>
     <button type="button" className="icon-button" onClick={()=>setRechargeCfg({...rechargeCfg,packages:rechargeCfg.packages.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button>
    </div>)}
    <div className="hero-buttons">
     <button type="button" className="outline-button" onClick={()=>setRechargeCfg({...rechargeCfg,packages:[...rechargeCfg.packages,{label_es:"Nuevo paquete",label_en:"",label_pt:"",label_ru:"",price_label:"$5 USD",leaves:500,bonus_leaves:0,enabled:1}]})}><Plus size={15}/>Añadir paquete</button>
     <button className="gold-button" disabled={busy}><Save size={15}/>{t.saveRechargeCfg}</button>
    </div>
   </form>
  </div>}

  {tab==="accounts"&&<>{site.realmAccounts&&<form className="info-card stack-form" onSubmit={linkAccount}><h3>{t.gameLink}</h3><p>{t.gameLinkHint}</p>
   <Field label={t.email} type="email" name="email" required/>
   <Field label={t.gameUsername} name="gameName" minLength={4} maxLength={10} pattern={"[a-z0-9_\\x2d]{4,10}"} required/>
   <button className="gold-button" disabled={busy}>{busy?t.loading:t.gameLink}</button></form>}
   <div className="table-scroll"><table><thead><tr><th>ID</th><th>{t.username}</th><th>{t.email}</th><th>{t.leavesPending}</th><th>{t.leavesDelivered}</th><th>{t.verify}</th></tr></thead><tbody>{users.map(u=><tr key={u.id}><td>{u.id}</td><td>{u.username}</td><td>{u.email}</td><td>{u.leaves_pending||0}</td><td>{u.leaves_delivered_total||0}</td><td><span className={u.verified?"verified-label":"pending-label"}>{u.verified?t.active:t.pending}</span></td></tr>)}</tbody></table></div></>}

  {tab==="mailbox"&&<div className="admin-form">
   <section className="info-card">
    <div className="split-heading">
     <div><h3>Google Drive Sync</h3><p className="small-note">{driveData.configured?"Webhook configurado en .env":"Configura DRIVE_WEBHOOK_URL y DRIVE_WEBHOOK_SECRET en .env usando deploy/google-drive-apps-script.gs"}</p></div>
     <button type="button" className="outline-button" onClick={retryDrive} disabled={busy}><RefreshCw size={15}/>{t.retryDrive}</button>
    </div>
    <div className="table-scroll"><table><thead><tr><th>ID</th><th>Evento</th><th>Estado</th><th>Intentos</th><th>Error</th></tr></thead><tbody>
     {driveData.items.map(it=><tr key={it.id}><td>#{it.id}</td><td>{it.event_type}</td><td><span className={it.status==="synced"?"verified-label":"pending-label"}>{it.status}</span></td><td>{it.attempts}</td><td>{it.last_error||"—"}</td></tr>)}
    </tbody></table></div>
   </section>
   <section className="info-card">
    <h3>{t.mailbox}</h3>
    <p className="notice">{t.smtpNotice}</p>
    {messages.length?messages.map((m,i)=><article className="local-mail" key={i}><Mail size={20}/><div><strong>{m.subject}</strong><p>{m.email}</p><a className="underlined-link" href={m.link}>{t.verify}<ArrowUpRight size={15}/></a></div></article>):<p>{t.noMail}</p>}
   </section>
  </div>}

  {voucherModal&&<Modal close={()=>setVoucherModal(null)} title={`Voucher #${voucherModal.id} · ${voucherModal.reference_code}`} t={t}>
   <p className="small-note">{voucherModal.username} · {voucherModal.game_name} ({voucherModal.character_name}) · {voucherModal.amount_paid}</p>
   <img className="voucher-full" src={`/api/admin/vouchers/${voucherModal.id}`} alt={`Voucher #${voucherModal.id}`}/>
  </Modal>}
 </section>;
}
