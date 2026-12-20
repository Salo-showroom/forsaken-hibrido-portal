import React,{useEffect,useRef} from "react";
import {Swords,X,ArrowUpRight} from "lucide-react";
import {handlesFirebaseRoute,firebaseApi} from "./firebase-portal";
const BASE=(import.meta.env.BASE_URL||"/").replace(/\/?$/,"/");
export const asset=p=>{if(!p)return p;const s=String(p);return /^(https?:|data:|blob:|#)/.test(s)?s:BASE+s.replace(/^\/+/,"");};
const LIVE_ENDPOINT_API="https://api.github.com/repos/Salo-showroom/forsaken-hibrido-portal/contents/endpoint.json?ref=live-config";
const LIVE_ENDPOINT_RAW="https://raw.githubusercontent.com/Salo-showroom/forsaken-hibrido-portal/live-config/endpoint.json";
let runtimeApiBase=(import.meta.env.VITE_API_BASE||"").replace(/\/+$/,"");
let configPromise=null;
function parseEndpointBase(cfg){
 return String(cfg?.portalUrl||cfg?.apiBase||"").trim().replace(/\/+$/,"");
}
async function fetchLiveEndpointFromGitHub(){
 try{
  const r=await fetch(LIVE_ENDPOINT_API,{cache:"no-store"});
  if(r.ok){
   const meta=await r.json();
   if(typeof meta?.content==="string"){
    const decoded=JSON.parse(atob(meta.content.replace(/\s+/g,"")));
    const u=parseEndpointBase(decoded);
    if(/^https?:\/\//.test(u))return u;
   }
  }
 }catch{}
 try{
  const r=await fetch(LIVE_ENDPOINT_RAW+"?t="+Date.now(),{cache:"no-store"});
  if(r.ok){
   const u=parseEndpointBase(await r.json());
   if(/^https?:\/\//.test(u))return u;
  }
 }catch{}
 return "";
}
async function resolveApiBase(){
 if(runtimeApiBase)return runtimeApiBase;
 if(typeof location==="undefined"||!location.hostname.endsWith(".github.io"))return "";
 if(!configPromise){
  configPromise=(async()=>{
   let found=await fetchLiveEndpointFromGitHub();
   if(!found){
    found=await fetch(asset("site-config.json"),{cache:"no-cache"})
     .then(r=>r.ok?r.json():{})
     .then(parseEndpointBase)
     .catch(()=>"");
   }
   runtimeApiBase=found;
   if(!found)configPromise=null;
   return found;
  })();
 }
 return configPromise;
}
export const apiUrl=path=>runtimeApiBase+"/api"+path;
export async function api(path,data,method=data?"POST":"GET"){
 if(handlesFirebaseRoute(path))return await firebaseApi(path,data,method);
 const isGithub=typeof location!=="undefined"&&location.hostname.endsWith(".github.io");
 const base=await resolveApiBase();
 if(isGithub&&!base)throw Error("BACKEND_OFFLINE");
 const headers=data?{"Content-Type":"application/json"}:{};
 if(base){const tok=localStorage.getItem("fw-session-token");if(tok)headers["Authorization"]="Bearer "+tok;}
 const isMutation=!!data||method!=="GET";
 const timeoutMs=isMutation?15000:5000;
 const ctrl=base?new AbortController():null;
 const timer=ctrl?setTimeout(()=>ctrl.abort(),timeoutMs):null;
 try{
  const response=await fetch(base+"/api"+path,{method,headers,body:data?JSON.stringify(data):undefined,credentials:base?"include":"same-origin",signal:ctrl?.signal});
  const ct=response.headers.get("content-type")||"";
  if(!ct.includes("application/json"))throw Error(base?"BACKEND_OFFLINE":"STATIC_MODE");
  const result=await response.json();
  if(!response.ok)throw Error(result.error||"NETWORK");
  if(result?.sessionToken)localStorage.setItem("fw-session-token",result.sessionToken);
  if(path==="/auth/logout")localStorage.removeItem("fw-session-token");
  return result;
 }catch(err){
  if(base&&(err?.name==="AbortError"||err instanceof TypeError)){
   runtimeApiBase="";configPromise=null;
   throw Error("BACKEND_OFFLINE");
  }
  throw err;
 }finally{if(timer)clearTimeout(timer);}
}
export function Emblem(){return <span className="emblem" aria-hidden="true"><Swords size={26} strokeWidth={1.2}/></span>}
export function PageHeading({label,title,description}){return <div className="page-heading">{label&&<span className="eyebrow">{label}</span>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>}
export function Field({label,hint,...props}){return <label className="field"><span>{label}</span><input {...props}/>{hint&&<small>{hint}</small>}</label>}
export function NewsCards({items,lang,t,text,setSelectedNews}){return <div className="news-grid">{items.map((item,i)=><button className={"news-card news-card-"+i%2} key={item.id||i} onClick={()=>setSelectedNews(item)}><div className="news-image"><img src={asset(item.imageUrl||"images/eyrda-hero.webp")} alt="" loading="lazy"/><span>{text(item.category)}</span></div><div className="news-content"><time>{new Intl.DateTimeFormat(lang,{day:"numeric",month:"long",year:"numeric"}).format(new Date(item.date+"T12:00:00"))}</time><h3>{text(item.title)}</h3><p>{text(item.text)}</p><span className="underlined-link">{t.read}<ArrowUpRight size={15}/></span></div></button>)}</div>}
export function Modal({close,title,t,children}){
 const ref=useRef(null);
 useEffect(()=>{
  const previous=document.activeElement,overflow=document.body.style.overflow;
  const handler=e=>{
   if(e.key==="Escape")close();
   if(e.key!=="Tab")return;
   const nodes=ref.current?.querySelectorAll("button,input,select,a,textarea");
   if(!nodes?.length)return;
   const first=nodes[0],last=nodes[nodes.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
  document.addEventListener("keydown",handler);document.body.style.overflow="hidden";ref.current?.querySelector("input,button")?.focus();
  return()=>{document.removeEventListener("keydown",handler);document.body.style.overflow=overflow;previous?.focus();};
 },[]);
 return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}><button className="modal-close" onClick={close} aria-label={t.close}><X size={22}/></button><Emblem/><h2 id="modal-title">{title}</h2>{children}</section></div>;
}
