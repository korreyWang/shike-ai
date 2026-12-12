import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'

const env=process.env, dir=env.DATA_DIR||'data'
const cloud=!!env.DATABASE_URL
const db=cloud?new (await import('pg')).default.Pool({connectionString:env.DATABASE_URL,max:5,connectionTimeoutMillis:6000}):new DatabaseSync(':memory:')
const schema=`CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY,name TEXT UNIQUE,salt TEXT,pw BYTEA,profile TEXT);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires BIGINT);
 CREATE TABLE IF NOT EXISTS entries(uid INTEGER,id TEXT,day TEXT,body TEXT,rev INTEGER DEFAULT 1,PRIMARY KEY(uid,id));
 CREATE INDEX IF NOT EXISTS history ON entries(uid,day);`
if(env.NODE_ENV==='test')db.exec(schema.replace('SERIAL','INTEGER'))
let ready=false
async function init(){
 if(!cloud&&env.NODE_ENV!=='test')fail(503,'同步暂不可用，请选择本机模式')
 if(!ready&&cloud){
  await db.query(schema)
  ready=true
 }
}
function sql(query){
 if(!cloud)return db.prepare(query)
 let i=0
 const q=query.replace(/\?/g,()=>'$'+(++i))
 return {
  async all(...params){return (await db.query(q,params)).rows},
  async get(...params){return (await this.all(...params))[0]},
  async run(...params){const r=await db.query(q,params);return {changes:r.rowCount,lastInsertRowid:r.rows[0]?.id}}
 }
}
const token=()=>randomBytes(32).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
const hash=promisify(scrypt)
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})}
function check(ok,msg='请检查输入内容'){if(!ok)fail(400,msg)}
function str(x,n){check(typeof x==='string'&&x.trim()&&x.length<=n);return x.trim()}
function num(x,max,min=0){
 check(Number.isFinite(x)&&x>=min&&x<=max)
 return Math.round(x*100)/100
}
function day(x){
 check(typeof x==='string'&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().startsWith(x),'日期无效')
 return x
}
const limits={cal:20000,protein:1000,carbs:2000,fat:2000}
function clean(b){
 check(b&&['meal','water'].includes(b.kind)&&typeof b.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time))
 const r={kind:b.kind,date:day(b.date),time:b.time}
 if(b.kind==='water')return {...r,amount:num(b.amount,5000,1)}
 check(['早餐','午餐','晚餐','加餐'].includes(b.type))
 for(const [k,max] of Object.entries({...limits,cost:100000,duration:1440,before:5,after:5,score:10,satisfaction:5}))
   r[k]=b[k]==null?null:num(b[k],max)
 return {...r,type:b.type,food:str(b.food,600),note:b.note?str(b.note,1000):'',estimated:b.estimated===true}
}
const buckets=new Map()
function limit(key,n){
 let b=buckets.get(key)
 if(!b||b.until<Date.now())buckets.set(key,b={count:0,until:Date.now()+60000})
 if(++b.count>n)fail(429,'操作频繁，请稍后重试')
}
setInterval(()=>{
 for(const [key,b] of buckets)if(b.until<Date.now())buckets.delete(key)
 if(ready)db.query('DELETE FROM sessions WHERE expires<$1',[Date.now()]).catch(()=>{})
},60000).unref()
async function read(req,max){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'需要 JSON')
 const chunks=[]
 let size=0
 if(+req.headers['content-length']>max)fail(413,'内容过大')
 for await(const c of req){
  if((size+=c.length)>max)fail(413,'内容过大')
  chunks.push(c)
 }
 let b
 try{b=JSON.parse(Buffer.concat(chunks))}catch{fail(400,'JSON 无效')}
 check(b&&typeof b==='object'&&!Array.isArray(b))
 return b
}
// A single clock reading keeps the weekday and date consistent across midnight.
const assets=new Map()
for(const [file,type] of Object.entries({'index.html':'text/html','app.js':'text/javascript','style.css':'text/css'})){
 const raw=readFileSync(new URL('./dist/'+file,import.meta.url))
 assets.set('/'+file,{type,raw,gz:gzipSync(raw)})
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' blob: data:")
 const send=(obj,status=200)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(obj))
 }
 try{
  const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost'),m=req.method
  if(m==='GET'&&p==='/health')return send({ok:true})
  if(m==='GET'&&p==='/api/status')return send({sync:cloud||env.NODE_ENV==='test'})
  const a=assets.get(p==='/'?'/index.html':p)
  if(m==='GET'&&a){
   const zip=/\bgzip\b/.test(req.headers['accept-encoding'])
   if(zip)res.setHeader('Content-Encoding','gzip')
   res.writeHead(200,{'Content-Type':a.type+'; charset=utf-8','Vary':'Accept-Encoding'})
   return res.end(zip?a.gz:a.raw)
  }
  if(!p.startsWith('/api/'))fail(404,'地址不存在')
  if(m!=='GET'&&(req.headers['x-shike']!=='4'||req.headers['sec-fetch-site']==='cross-site'))fail(403,'请求来源无效')
  if(!cloud&&env.NODE_ENV!=='test')fail(503,'当前仅支持本机模式')
  await init()
  const cookie=(value,age)=>res.setHeader('Set-Cookie','sk='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(env.NODE_ENV==='production'?'; Secure':''))
  const sid=digest(req.headers.cookie?.match(/(?:^|; *)sk=([a-f0-9]{64})/)?.[1]||'')
  if(m==='POST'&&(p==='/api/login'||p==='/api/register')){
   limit('auth'+req.socket.remoteAddress,25)
   const b=await read(req,4096),name=str(b.name,32)
   check(typeof b.password==='string'&&b.password.length>=8&&b.password.length<=128,'密码需 8–128 位')
   const register=p.endsWith('register')
   if(register&&env.INVITE_CODE&&b.code!==env.INVITE_CODE)fail(403,'请核对邀请码')
   const u=await sql('SELECT * FROM users WHERE name=?').get(name)
   const salt=register||!u?token():u.salt,pw=await hash(b.password,salt,64)
   let id=u?.id
   if(register){
    const result=await sql('INSERT INTO users(name,salt,pw,profile) VALUES(?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id').run(name,salt,pw,'{}')
    if(!result.changes)fail(409,'账号已存在')
    id=result.lastInsertRowid
   }else if(!u||!timingSafeEqual(u.pw,pw))fail(401,'账号或密码错误')
   const value=token()
   await sql('DELETE FROM sessions WHERE token=?').run(sid)
   await sql('INSERT INTO sessions VALUES(?,?,?)').run(digest(value),id,Date.now()+604800000)
   cookie(value,604800)
   return send({ok:true})
  }
  if(m==='POST'&&p==='/api/logout'){
   await sql('DELETE FROM sessions WHERE token=?').run(sid)
   cookie('',0)
   return send({ok:true})
  }
  const user=await sql('SELECT id,name,profile FROM users JOIN sessions ON users.id=sessions.uid WHERE token=? AND expires>?').get(sid,Date.now())
  if(!user)fail(401,'请重新登录')
  const uid=user.id
  if(req.headers['x-account']&&req.headers['x-account']!==String(uid))fail(401,'账号已切换，请刷新页面')
  if(m==='GET'&&p==='/api/data'){
   const start=day(q.get('start')),end=day(q.get('end'))
   check(start<=end)
   const rows=await sql('SELECT id,body,rev FROM entries WHERE uid=? AND day BETWEEN ? AND ? ORDER BY day DESC').all(uid,start,end)
   return send({uid,name:user.name,profile:JSON.parse(user.profile),vision:false,chat:false,rows:rows.map(r=>({...JSON.parse(r.body),id:r.id,rev:r.rev}))})
  }
  if(m==='PUT'&&p==='/api/profile'){
   const b=await read(req,4096),profile={}
   for(const k of ['cal','protein','water'])profile[k]=b[k]==null?null:num(b[k],k==='protein'?1000:20000,1)
   await sql('UPDATE users SET profile=? WHERE id=?').run(JSON.stringify(profile),uid)
   return send(profile)
  }
  if(m==='POST'&&['/api/ai/chat','/api/ai/analyze-food'].includes(p)){
   fail(503,'免费公开版未启用付费 AI')
  }
  if(p==='/api/import'&&m==='POST'){
   const {rows}=await read(req,1000000)
   check(Array.isArray(rows)&&rows.length>0&&rows.length<=50)
   const values=rows.flatMap(item=>{
    const r=clean(item),id=str(item.id,80)
    check(/^[a-zA-Z0-9_-]+$/.test(id))
    return [uid,id,r.date,JSON.stringify(r)]
   })
   const q='INSERT INTO entries(uid,id,day,body) VALUES '+rows.map(()=>'(?,?,?,?)').join(',')+' ON CONFLICT(uid,id) DO NOTHING'
   return send({count:(await sql(q).run(...values)).changes})
  }
  if(p==='/api/entry'&&['POST','PUT','DELETE'].includes(m)){
   const b=await read(req,16000),id=m==='POST'?token():str(b.id,80)
   if(m!=='POST')check(Number.isSafeInteger(b.rev))
   let result
   if(m==='DELETE')result=await sql('DELETE FROM entries WHERE uid=? AND id=? AND rev=?').run(uid,id,b.rev)
   else{
    const r=clean(b),body=JSON.stringify(r)
    result=m==='POST'?await sql('INSERT INTO entries(uid,id,day,body) VALUES(?,?,?,?)').run(uid,id,r.date,body):
     await sql('UPDATE entries SET day=?,body=?,rev=rev+1 WHERE uid=? AND id=? AND rev=?').run(r.date,body,uid,id,b.rev)
   }
   if(!result.changes)fail(409,'记录已变化，请刷新后重试')
   return send({id})
  }
  fail(404,'接口不存在')
 }catch(e){send({error:e.status?e.message:'服务暂不可用'},e.status||500)}
})
server.listen(Number(env.PORT||8787),env.HOST||'127.0.0.1',()=>console.log('Listening '+server.address().port))
