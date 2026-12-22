import React,{useState,useEffect} from "react";
import {Mail,ArrowRight,CheckCircle2,LoaderCircle,LogOut,ShieldCheck,Sparkles,Trash2,Award,QrCode} from "lucide-react";
import {api,Modal,Field,PageHeading} from "./shared";
import {pickLang} from "./copy";

const A={
 intro:{es:"Tu historia en Eyrda comienza con un primer paso.",en:"Your story in Eyrda begins with a first step.",pt:"Sua história em Eyrda começa com um primeiro passo.",ru:"Твоя история в Эйрде начинается с первого шага."},
 loginField:{es:"Correo o usuario",en:"Email or username",pt:"E-mail ou usuário",ru:"Почта или логин"},
 directNote:{es:"Tu cuenta y tu correo se grabarán directo en el servidor, sin verificación de correo, listos para entrar al juego.",en:"Your account and email will be saved directly to the server with no email verification, ready to log in immediately.",pt:"Sua conta e seu e-mail serão gravados diretamente no servidor, sem verificação de e-mail, prontos para entrar no jogo.",ru:"Твой аккаунт и почта сразу сохранятся на сервере без подтверждения — можно сразу входить в игру."},
 changeGamePass:{es:"Cambiar contraseña del juego",en:"Change game password",pt:"Alterar senha do jogo",ru:"Сменить игровой пароль"},
 updateGamePass:{es:"Actualizar clave del juego",en:"Update game password",pt:"Atualizar senha do jogo",ru:"Обновить игровой пароль"},
 createGameNow:{es:"Crear cuenta del juego ahora",en:"Create game account now",pt:"Criar conta do jogo agora",ru:"Создать игровой аккаунт сейчас"}
};

export function AuthModal({mode,setMode,lang,t,setUser,errorText,site,navigate}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(false),[isLegacy,setIsLegacy]=useState(false);
 useEffect(()=>{setError("");setSuccess(false);setIsLegacy(false);},[mode]);
 const submit=async e=>{
  e.preventDefault();setBusy(true);setError("");
  const data=Object.fromEntries(new FormData(e.currentTarget));
  try{
   if(mode==="login"){const r=await api("/auth/login",data);setUser(r.user);setMode(null);navigate(r.user.role==="admin"?"admin":"account");}
   else if(mode==="forgot"){await api("/auth/request-reset",{email:data.email,language:lang});setSuccess(true);}
   else{const r=await api(mode==="resend"?"/auth/resend":"/auth/register",{...data,language:lang,existingGameAccount:data.existingGameAccount==="on"});if(r.autoVerified&&r.user){setUser(r.user);setMode(null);navigate(r.user.role==="admin"?"admin":"account");}else{setSuccess(true);}}
  }catch(err){setError(errorText(err));}finally{setBusy(false);}
 };
 const title=success?(mode==="forgot"?t.resetTitle:t.verify):mode==="login"?t.login:mode==="resend"?t.resend:mode==="forgot"?t.forgotPassword:t.register;
 return <Modal close={()=>setMode(null)} title={title} t={t}>
 {success?<div className="verify-success"><Mail size={38}/><p>{mode==="forgot"?t.resetSent:(site.mailMode==="local"?t.mailLocal:t.mailSent)}</p>{mode!=="forgot"&&<p>{t.verifyText}</p>}<div className="hero-buttons"><button className="outline-button" onClick={()=>setMode("login")}>{t.login}<ArrowRight size={15}/></button><a className="gold-button" href="#vote" onClick={()=>setMode(null)}><Award size={15}/>{t.vote}</a></div></div>:<>
 <p className="modal-intro">{pickLang(lang,A.intro)}</p>
 <form onSubmit={submit} className="stack-form">
 {mode==="register"&&<Field label={t.username} name="username" autoComplete="username" required minLength={4} maxLength={20} pattern="[A-Za-z0-9_]+" hint={t.usernameHint}/>}
 <Field label={mode==="login"?pickLang(lang,A.loginField):t.email} name={mode==="login"?"login":"email"} type={mode==="login"?"text":"email"} required autoComplete="username"/>
 {mode!=="resend"&&mode!=="forgot"&&<Field label={t.password} name="password" type="password" autoComplete={mode==="register"?"new-password":"current-password"} minLength={mode==="register"?10:undefined} maxLength={128} required hint={mode==="register"?t.passwordHint:null}/>}
 {mode==="register"&&site.realmAccounts!==false&&<label className="small-note"><input type="checkbox" name="existingGameAccount" checked={isLegacy} onChange={e=>setIsLegacy(e.target.checked)}/> {t.existingGameAccount}</label>}
 {mode==="register"&&site.realmAccounts!==false&&site.requireEmailVerification===false&&!isLegacy&&<>
  <Field label={t.gameUsername} name="gameName" autoComplete="username" minLength={4} maxLength={10} pattern={"[a-z0-9_\\x2d]{4,10}"} required hint={t.gameUsernameHint}/>
  <Field label={t.gamePassword} name="gamePassword" type="password" minLength={8} maxLength={16} pattern={"[A-Za-z0-9_\\x2d]{8,16}"} autoComplete="new-password" required hint={t.gamePasswordHint}/>
 </>}
 {error&&<p className="error-message" role="alert">{error}</p>}
 <button className="gold-button full" disabled={busy}>{busy?<LoaderCircle className="spin" size={17}/>:<>{mode==="login"?t.login:t.submit}<ArrowRight size={17}/></>}</button></form>
 {mode==="register"&&<p className="small-note">{site.realmAccounts!==false?(site.requireEmailVerification===false?pickLang(lang,A.directNote):t.gameAccountVerify):t.portalAccount}</p>}
 <p className="auth-switch">{mode==="login"?t.noAccount:t.have} <button onClick={()=>setMode(mode==="login"?"register":"login")}>{mode==="login"?t.register:t.login}</button></p>
 {mode==="login"&&<div className="auth-links"><button className="quiet-link" onClick={()=>setMode("forgot")}>{t.forgotPassword}</button>{site.requireEmailVerification!==false&&<button className="quiet-link" onClick={()=>setMode("resend")}>{t.resend}</button>}</div>}</>}
 </Modal>;
}

export function Verify({t,errorText,setAuth,site,user,setUser}){
 const [state,setState]=useState("ready"),[error,setError]=useState(""),[result,setResult]=useState(null);
 const q=new URLSearchParams(location.hash.split("?")[1]);
 const kind=q.get("kind"), gameCredentials=site.realmAccounts&&kind!=="verify-legacy"&&kind!=="change-email";
 const verify=async e=>{
  e.preventDefault();setState("busy");setError("");
  const data=Object.fromEntries(new FormData(e.currentTarget));
  try{const r=await api("/auth/verify",{...data,token:q.get("token")});history.replaceState(null,"","#verify");setResult(r);setState("done");if(user)api("/me").then(r=>setUser(r.user)).catch(()=>{});}
  catch(err){setError(errorText(err));setState("error");}
 };
 return <section className="inner-page section-wrap centered"><div className="info-card verification-card">
 {state==="done"?<CheckCircle2 size={46}/>:<Mail size={46}/>}
 <h1>{result?.gameName?t.gameAccountReady:state==="done"?t.verified:kind==="realm"?t.gamePassword:t.verify}</h1>
 {state==="done"?<><p>{result.emailChanged?(t.verifiedText):result.gameName?<>{t.gameLogin} <strong>{result.gameName}</strong></>:result.pendingApproval?t.gameApproval:t.verifiedText}</p>
 <div className="hero-buttons" style={{justifyContent:"center"}}>
  {user?<a className="outline-button" href="#account">{t.account}<ArrowRight size={17}/></a>:<button className="outline-button" onClick={()=>setAuth("login")}>{t.login}<ArrowRight size={17}/></button>}
  <a className="gold-button" href="#vote"><Award size={17}/>{t.voteAfterVerify}</a>
 </div></>:<form className="stack-form" onSubmit={verify}>
 {gameCredentials?<><p>{t.gameAccountVerify}</p>
 {!(kind==="realm"&&user?.gameName)&&<Field label={t.gameUsername} name="gameName" autoComplete="username" minLength={4} maxLength={10} pattern={"[a-z0-9_\\x2d]{4,10}"} required={kind!=="realm"} hint={kind==="realm"?t.gameUsernameInvite:t.gameUsernameHint}/>}
 <Field label={t.gamePassword} name="gamePassword" type="password" minLength={8} maxLength={16} pattern={"[A-Za-z0-9_\\x2d]{8,16}"} autoComplete="new-password" required hint={t.gamePasswordHint}/></>:<p>{t.verifyText}</p>}
 {error&&<p className="error-message" role="alert">{error}</p>}
 <button className="gold-button" disabled={state==="busy"}>{state==="busy"?t.loading:t.submit}</button></form>}
 </div></section>;
}

export function ResetPassword({t,errorText,setAuth}){
 const [state,setState]=useState("ready"),[error,setError]=useState("");
 const q=new URLSearchParams(location.hash.split("?")[1]);
 const submit=async e=>{
  e.preventDefault();setState("busy");setError("");
  const data=Object.fromEntries(new FormData(e.currentTarget));
  try{await api("/auth/reset-password",{token:q.get("token"),password:data.password});history.replaceState(null,"","#reset");setState("done");}
  catch(err){setError(errorText(err));setState("error");}
 };
 return <section className="inner-page section-wrap centered"><div className="info-card verification-card">
 {state==="done"?<CheckCircle2 size={46}/>:<Mail size={46}/>}
 <h1>{t.resetTitle}</h1>
 {state==="done"?<><p>{t.resetDone}</p><button className="gold-button" onClick={()=>setAuth("login")}>{t.login}<ArrowRight size={17}/></button></>:<form className="stack-form" onSubmit={submit}>
 <Field label={t.newPassword} name="password" type="password" minLength={10} maxLength={128} required hint={t.passwordHint}/>
 {error&&<p className="error-message" role="alert">{error}</p>}
 <button className="gold-button" disabled={state==="busy"}>{state==="busy"?t.loading:t.submit}</button></form>}
 </div></section>;
}

export function Account({user,setUser,t,lang,site,setAuth,notify,errorText,catalog}){
 const [builds,setBuilds]=useState([]),[sending,setSending]=useState(false),[changingEmail,setChangingEmail]=useState(false),[savingGame,setSavingGame]=useState(false);
 const load=()=>api("/builds").then(r=>setBuilds(r.builds)).catch(err=>notify(errorText(err)));
 useEffect(()=>{if(user)load();},[user]);
 if(!user)return <section className="inner-page section-wrap centered"><h1>{t.account}</h1><button className="gold-button" onClick={()=>setAuth("login")}>{t.login}</button></section>;
 const invite=async()=>{setSending(true);try{await api("/auth/realm-invite",{language:lang});notify(site.mailMode==="local"?t.mailLocal:t.mailSent);}catch(err){notify(errorText(err));}finally{setSending(false);}};
 const createGameDirect=async e=>{
  e.preventDefault();setSavingGame(true);
  const form=e.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  try{const r=await api("/account/game",data);if(r.user&&setUser)setUser(r.user);form.reset();notify(t.gameAccountReady+": "+r.gameName);}
  catch(err){notify(errorText(err));}finally{setSavingGame(false);}
 };
 const changeEmail=async e=>{
  e.preventDefault();setChangingEmail(true);
  const form=e.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  try{await api("/auth/change-email",{...data,language:lang});form.reset();notify(t.changeEmailSent);}
  catch(err){notify(errorText(err));}finally{setChangingEmail(false);}
 };
 return <section className="inner-page section-wrap"><PageHeading label={t.account} title={user.username}/>
 <div className="account-details">
  <span><Mail size={16}/>{user.email}</span>
  <span><ShieldCheck size={16}/>{t.active}</span>
  <span><Sparkles size={16}/>{user.leavesPending||0} {t.leavesPending} · {user.leavesDeliveredTotal||0} {t.leavesDelivered}</span>
  <button className="text-button" onClick={async()=>{await api("/auth/logout",{});location.reload();}}><LogOut size={15}/>{t.logout}</button>
 </div>
 <div className="account-quick-actions">
  <a className="gold-button" href="#vote"><Award size={16}/>{t.voteTitle}</a>
  <a className="outline-button" href="#recharge"><QrCode size={16}/>{t.rechargeTitle}</a>
 </div>
 {site.realmAccounts&&user.role==="player"?<div className="info-card"><h2>{t.gameAccount}</h2>{user.gameName&&<p>{t.gameLogin} <strong>{user.gameName}</strong></p>}
 {user.pendingApproval?<p>{t.gameApproval}</p>:site.requireEmailVerification===false?<form className="stack-form" onSubmit={createGameDirect} style={{marginTop:10}}>
  {!user.gameName&&<Field label={t.gameUsername} name="gameName" autoComplete="username" minLength={4} maxLength={10} pattern={"[a-z0-9_\\x2d]{4,10}"} required hint={t.gameUsernameHint}/>}
  <Field label={user.gameName?pickLang(lang,A.changeGamePass):t.gamePassword} name="gamePassword" type="password" minLength={8} maxLength={16} pattern={"[A-Za-z0-9_\\x2d]{8,16}"} autoComplete="new-password" required hint={t.gamePasswordHint}/>
  <button className="gold-button" disabled={savingGame}>{savingGame?t.loading:(user.gameName?pickLang(lang,A.updateGamePass):pickLang(lang,A.createGameNow))}</button>
 </form>:<button className="outline-button" onClick={invite} disabled={sending}>{sending?t.loading:t.gameInvite}</button>}</div>:!site.realmAccounts&&<p className="notice">{t.portalAccount}</p>}
 {!site.firebaseMode&&!site.staticMode&&<form className="info-card stack-form" onSubmit={changeEmail} style={{marginTop:20}}>
  <h3>{t.changeEmailTitle}</h3>
  <p className="small-note">{t.changeEmailHint}</p>
  <Field label={t.email} name="newEmail" type="email" required/>
  <Field label={t.currentPassword} name="password" type="password" required/>
  <button className="outline-button" disabled={changingEmail}>{changingEmail?t.loading:t.submit}</button>
 </form>}
 <h2 style={{marginTop:28}}>{t.savedBuilds}</h2>{!builds.length&&<p>{t.noBuilds}</p>}<div className="saved-builds">{builds.map(b=><article className="info-card" key={b.id}><Sparkles size={24}/><h3>{b.name}</h3><p>{catalog?.profiles.find(p=>p.key===b.profile)?.labels?.[lang]||catalog?.profiles.find(p=>p.key===b.profile)?.label||b.profile}</p><a className="underlined-link" href={"#talents?"+new URLSearchParams({profile:b.profile,build:b.ranks})}>{t.explore}<ArrowRight size={15}/></a><button className="icon-button" aria-label="Eliminar / Delete" onClick={async()=>{try{await api("/builds",{id:b.id},"DELETE");await load();}catch(err){notify(errorText(err));}}}><Trash2 size={16}/></button></article>)}</div></section>;
}
