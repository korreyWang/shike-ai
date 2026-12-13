import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {scryptSync} from 'node:crypto'
const dir=mkdtempSync(join(tmpdir(),'shike-otp-'))
const db=new DatabaseSync(join(dir,'shike.sqlite'))
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,salt TEXT,pw BYTEA,profile TEXT)')
db.prepare('INSERT INTO users(name,salt,pw,profile) VALUES(?,?,?,?)').run('老用户','salt',scryptSync('test-only','salt',64),'{}')
db.close()
const stub=`import {createHash,createHmac} from 'node:crypto'
let now=Date.now();Date.now=()=>now;globalThis.fetch=async(url,opts)=>{
 if(url!=='https://ses.tencentcloudapi.com/'||opts.method!=='POST'||opts.redirect!=='error')throw Error()
 const data=JSON.parse(opts.body),h=opts.headers,t=h['X-TC-Timestamp'],d=new Date(t*1000).toISOString().slice(0,10)
 const sha=x=>createHash('sha256').update(x).digest('hex')
 const lines=['POST','/','','content-type:application/json; charset=utf-8','host:ses.tencentcloudapi.com','x-tc-action:sendemail','','content-type;host;x-tc-action',sha(opts.body)]
 let key='TC3fixture'
 for(const item of [d,'ses','tc3_request'])key=createHmac('sha256',key).update(item).digest()
 const sig=createHmac('sha256',key).update(['TC3-HMAC-SHA256',t,d+'/ses/tc3_request',sha(lines.join(String.fromCharCode(10)))].join(String.fromCharCode(10))).digest('hex')
 if(h.Authorization!=='TC3-HMAC-SHA256 Credential=testid/'+d+'/ses/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature='+sig)throw Error()
 if(h['X-TC-Action']!=='SendEmail'||h['X-TC-Region']!=='ap-guangzhou'||h['X-TC-Version']!=='2020-10-02')throw Error()
 if(data.TriggerType!==1||data.Destination.length!==1||data.FromEmailAddress!=='sender@example.com'||data.Template.TemplateID!==123)throw Error()
 const {purpose,code}=JSON.parse(data.Template.TemplateData)
 if(!data.Subject.includes(purpose)||!['注册新账号','绑定邮箱','重置密码'].includes(purpose)||!/^([0-9]{6})$/.test(code))throw Error()
 if(data.Destination[0]==='fail@example.com')return Response.json({Response:{Error:{Code:'AuthFailure',Message:'private'}}})
 if(data.Destination[0]==='empty@example.com')return Response.json({Response:{}})
 process.send(code)
 now+=61000
 return Response.json({Response:{MessageId:'fixture'}})
}`
const server=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),'server.mjs'],{stdio:['ignore','pipe','inherit','ipc'],env:{...process.env,NODE_ENV:'development',SHIKE_SQLITE:'1',DATA_DIR:dir,HOST:'127.0.0.1',PORT:'0',TENCENTCLOUD_SECRET_ID:'testid',TENCENTCLOUD_SECRET_KEY:'fixture',SES_TEMPLATE_ID:'123',SES_REGION:'ap-guangzhou',MAIL_TOTAL_LIMIT:'6',MAIL_FROM:'sender@example.com',DATABASE_URL:'',INVITE_CODE:''}})
try{
 const url='http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).trim().split(' ')[1]+'/api/'
 let cookie=''
 async function call(path,data,status=200,method=data?'POST':'GET'){
  const r=await fetch(url+path,{method,headers:{cookie,'X-Shike':'4','content-type':'application/json'},body:JSON.stringify(data)})
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  assert.equal(r.status,status,path)
  return r.json()
 }
 const read='data?start=2026-01-01&end=2026-12-31'
 const email='A.Long.Account.Name+shike.123456789@example.com',password='test-only'
 for(const email of ['a@','a@b','x y@foo.com','x..y@example.com','xx@-test.com']){
  await call('register',{email,password},400)
 }
 async function code(purpose,email){
  const msg=once(server,'message',{signal:AbortSignal.timeout(2500)})
  const response=await call(purpose==='bind'?'bind-code':'email-code',{purpose,email})
  assert.deepEqual(response,{ok:true})
  return (await msg)[0]
 }
 await call('register',{name:'old',password},400)
 await call('email-code',{purpose:'register',email:'fail@example.com'},502)
 await call('email-code',{purpose:'register',email:'empty@example.com'},502)
 await call('register',{email,password},400)
 const otp=await code('register',email)
 await call('reset',{email,password,otp},400)
 await call('register',{email,password,otp:'xxxxxx'},400)
 await call('register',{email,password,otp})
 const uid=(await call(read)).uid
 await call('register',{email,password,otp},400)
 await call('login',{name:email.toUpperCase(),password})
 assert.equal((await call(read)).uid,uid)
 const reset=await code('reset',email)
 const change={email,password:'new-password',otp:reset}
 await call('reset',change)
 await call(read,undefined,401)
 await call('reset',change,400)
 await call('login',{name:email,password},401)
 await call('login',{name:email,password:change.password})
 assert.equal((await call(read)).uid,uid)
 await call('logout',{})
 await call('login',{name:'老用户',password})
 const old=(await call(read)).uid
 assert.notEqual(old,uid)
 const alias='old@example.com'
 const bind=await code('bind',alias)
 await call('bind',{email:alias,password:'wrong-password',otp:bind},400)
 await call('bind',{email:alias,password,otp:bind})
 await call('logout',{})
 await call('login',{name:alias,password})
 assert.equal((await call(read)).uid,old)
 const exhausted=await code('register','other@example.com')
 for(let i=0;i<5;i++)await call('register',{email:'other@example.com',password,otp:'invalid'},400)
 await call('register',{email:'other@example.com',password,otp:exhausted},400)
 await call('email-code',{purpose:'register',email:'limit@example.com'},429)
 const get=p=>fetch(new URL('/'+p,url))
 const manifest=await (await get('app.webmanifest')).json()
 assert.equal(manifest.display,'standalone')
 for(const n of [180,192,512]){
  const res=await get('icon'+n+'.png')
  assert.equal(res.headers.get('content-type'),'image/png')
  const buf=Buffer.from(await res.arrayBuffer())
  assert.equal(buf.readUInt32BE(16),n)
  assert.equal(buf.readUInt32BE(20),n)
 }
 const {runInNewContext}=await import('node:vm')
 const events={},stored=new Map(),origin=new URL(url).origin
 const cache={async addAll(paths){for(const p of paths){
  assert.ok(!p.startsWith('/api'))
  const r=await get(p.slice(1))
  assert.ok(r.ok)
  stored.set(p,await r.text())
 }},match:k=>stored.get(k)}
 runInNewContext(await (await get('sw.js')).text(),{URL,self:{location:{origin},addEventListener:(name,fn)=>events[name]=fn},caches:{open:async()=>cache},fetch:async()=>{throw Error('offline')},Response})
 let promise
 await events.install({waitUntil:p=>promise=p})
 await promise
 const request=(path,method='GET')=>{
  let result
  events.fetch({request:{url:origin+path,method},respondWith:p=>result=p})
  return result
 }
 assert.match(await request('/'),/食刻 AI 5.4/)
 assert.equal(request('/api/data'),undefined)
 assert.equal(request('/api/login','POST'),undefined)
 console.log('Email validation, OTP isolation, retry limit, replay, reset, invalidation, binding, login, legacy account, manifest, PNG and offline shell checks passed')
}finally{server.kill();await once(server,'exit');rmSync(dir,{recursive:true,force:true})}
