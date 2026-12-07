import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,readdir,rm} from "node:fs/promises";
import {resolve,join} from "node:path";
import net from "node:net";
import {createPortal} from "../server.mjs";
import {validateBuild,changeRank,spent} from "../src/talent-rules.mjs";
const root=resolve("data/test-runs");
const catalog=JSON.parse(await readFile("public/talents.json","utf8"));
async function start(t,options={}){
 const dir=await mkdtemp(join(root,"case-"));
 const app=await createPortal({dataDir:dir,...options});
 await new Promise(done=>app.server.listen(0,"127.0.0.1",done));
 const base="http://127.0.0.1:"+app.server.address().port;
 t.after(async()=>{await app.close();assert(dir.startsWith(root));await rm(dir,{recursive:true,force:true});});
 const call=async(path,data,headers={},method=data?"POST":"GET")=>{
  const response=await fetch(base+"/api"+path,{method,headers:{...(data?{"Content-Type":"application/json"}:{}),...headers},body:data?JSON.stringify(data):undefined});
  return {status:response.status,data:await response.json(),cookie:response.headers.get("set-cookie")};
 };
 return {app,dir,base,call};
}
test("verification is single-use, unverified accounts cannot log in, sessions expire and logout revokes",async t=>{
 const {call,dir,app,base}=await start(t);
 let result=await call("/auth/register",{username:"aventurero",email:"player@example.test",password:"test-password-123"});
 assert.equal(result.status,201);
 result=await call("/auth/login",{login:"aventurero",password:"test-password-123"});
 assert.equal(result.status,403);assert.equal(result.data.error,"EMAIL_UNVERIFIED");
 const [file]=await readdir(join(dir,"mail"));
 const message=JSON.parse(await readFile(join(dir,"mail",file),"utf8"));
 const value=new URLSearchParams(message.link.split("?")[1]).get("token");
 assert(!app.db.prepare("SELECT password FROM users").get().password.includes("test-password"));
 assert.equal((await call("/auth/verify",{token:value})).status,200);
 assert.equal((await call("/auth/verify",{token:value})).status,400);
 result=await call("/auth/login",{login:"aventurero",password:"test-password-123"});
 assert.equal(result.status,200);assert.match(result.cookie,/HttpOnly/);
 const headers={Cookie:result.cookie.split(";")[0]};
 assert.equal((await call("/me",null,headers)).data.user.username,"aventurero");
 assert.equal((await call("/admin/users",null,headers)).status,403);
 app.db.prepare("UPDATE sessions SET expires=0").run();
 assert.equal((await call("/me",null,headers)).data.user,null);
 assert.equal((await call("/auth/logout",{},headers)).status,200);
 assert.equal((await call("/me",null,headers)).data.user,null);
 const duplicate=await call("/auth/register",{username:"AVENTURERO",email:"other@example.test",password:"test-password-123"});
 assert.equal(duplicate.status,409);
 assert.equal((await fetch(base+"/server.mjs")).status,404);
 assert.equal((await fetch(base+"/data/portal.sqlite")).status,404);
 assert.equal((await fetch(base+"/")).status,200);
});
test("admin setup locks after first account, content persists, cross-site writes and untrusted URLs are blocked",async t=>{
 const {call,app}=await start(t);
 assert.equal((await call("/admin/content",{})).status,403);
 assert.equal((await call("/admin/setup",{email:"admin@example.test",password:"test-admin-123"})).status,201);
 assert.equal((await call("/admin/setup",{email:"other@example.test",password:"test-admin-123"})).status,403);
 const login=await call("/auth/login",{login:"admin@example.test",password:"test-admin-123"});
 const headers={Cookie:login.cookie.split(";")[0]};
 const state=(await call("/public")).data.content;
 state.title="Reino de prueba";state.downloads=[{label:"Cliente",url:"javascript:alert(1)"}];
 assert.equal((await call("/admin/content",state,headers,"PUT")).status,400);
 state.downloads=[{label:"Cliente",url:"https://example.test/client.zip"}];
 assert.equal((await call("/admin/content",state,{...headers,Origin:"https://evil.test"},"PUT")).status,403);
 assert.equal((await call("/admin/content",state,headers,"PUT")).status,200);
 assert.equal((await call("/public")).data.content.title,"Reino de prueba");
 assert.equal((await call("/admin/users",null,headers)).status,200);
 assert.equal(app.db.prepare("SELECT role FROM users").get().role,"admin");
});
test("builds are validated on the server and belong to the current account",async t=>{
 const {call,app}=await start(t);
 await call("/admin/setup",{email:"admin@example.test",password:"test-admin-123"});
 const result=await call("/auth/login",{login:"admin@example.test",password:"test-admin-123"});
 const headers={Cookie:result.cookie.split(";")[0]};
 const profile=catalog.profiles.find(p=>p.nodes.some(n=>!n.parent&&!n.minimum&&n.levels[0]<=90));
 const first=profile.nodes.find(n=>!n.parent&&!n.minimum&&n.levels[0]<=90);
 const valid={[first.id]:1};
 assert(validateBuild(profile,valid));
 assert.equal((await call("/builds",{name:"Mi build",profile:profile.key,ranks:valid},headers)).status,201);
 assert.equal((await call("/builds",{name:"Trampa",profile:profile.key,ranks:{[first.id]:9999}},headers)).status,400);
 assert.equal((await call("/builds",{name:"Inválida",profile:profile.key,ranks:{"999999":1}},headers)).status,400);
 assert.equal((await call("/builds",null,headers)).data.builds.length,1);
 assert.equal((await call("/builds")).status,401);
});
test("point limits, maximum ranks, level requirements, prerequisites and circular allocations",()=>{
 const node=(id,extra={})=>({id,max:5,cost:1,levels:[0,0,0,0,0],parent:0,parentPoints:0,minimum:0,pool:[],...extra});
 const p={nodes:[node(1),node(2,{parent:1}),node(3,{levels:[100]})]};
 assert(!validateBuild(p,{1:6}));assert(!validateBuild(p,{2:1}));assert(!validateBuild(p,{3:1}));
 assert(!validateBuild(p,{1:2},1));assert(validateBuild(p,{1:1,2:1}));
 assert.equal(changeRank(p,{1:1,2:1},1,-1),null);
 const circle={nodes:[node(1,{minimum:1,pool:[2]}),node(2,{minimum:1,pool:[1]})]};
 assert(!validateBuild(circle,{1:1,2:1}));
 for(const profile of catalog.profiles){
  assert(validateBuild(profile,{}));assert.equal(spent(profile,{}),0);
  assert.equal(new Set(profile.nodes.map(n=>n.id)).size,profile.nodes.length);
 }
});
test("SMTP delivery sends the verification link through a controlled local SMTP server",async t=>{
 const emails=[];
 const smtp=net.createServer(socket=>{
  socket.write("220 localhost test SMTP\r\n");
  let buffer="",dataMode=false,message="";
  socket.on("data",chunk=>{
   buffer+=chunk.toString();
   while(buffer.includes("\r\n")){
    const end=buffer.indexOf("\r\n"),line=buffer.slice(0,end);buffer=buffer.slice(end+2);
    if(dataMode){if(line==="."){dataMode=false;emails.push(message);socket.write("250 accepted\r\n");}else message+=line+"\n";continue;}
    if(/^EHLO|^HELO/.test(line))socket.write("250 localhost\r\n");
    else if(line==="DATA"){dataMode=true;socket.write("354 End data\r\n");}
    else if(line==="QUIT"){socket.end("221 bye\r\n");}
    else socket.write("250 OK\r\n");
   }
  });
 });
 await new Promise(done=>smtp.listen(0,"127.0.0.1",done));
 t.after(()=>new Promise(done=>smtp.close(done)));
 const {call}=await start(t,{mailMode:"smtp",smtp:{host:"127.0.0.1",port:smtp.address().port,secure:false}});
 const r=await call("/auth/register",{username:"smtpuser",email:"smtp@example.test",password:"test-password-123"});
 assert.equal(r.status,201);assert.equal(emails.length,1);
 assert.match(emails[0],/#verify/);
 assert.equal(r.data.mailMode,"smtp");
});
