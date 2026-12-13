import {DatabaseSync} from 'node:sqlite'
import {scryptSync} from 'node:crypto'
import './dist/core.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'shike-'))
const seed=new DatabaseSync(join(dir,'shike.sqlite'))
seed.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,salt TEXT,pw BYTEA,profile TEXT)')
for(const name of ['owner','second'])seed.prepare('INSERT INTO users(name,salt,pw,profile) VALUES(?,?,?,?)').run(name,'test',scryptSync('test-only','test',64),'{}')
seed.close()
const stub=`globalThis.fetch=async(url,opts)=>{
 const {messages,response_format}=JSON.parse(opts.body)
 const content=response_format?JSON.stringify({meals:[{food:'test meal',price:15,buy:'test item'}]}):messages.at(-1).content
 return Response.json({choices:[{message:{content}}]})
}`
let server,origin,cookie=''
async function boot(){
 server=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),'server.mjs'],{env:{...process.env,PORT:'0',NODE_ENV:'development',HOST:'127.0.0.1',TENCENTCLOUD_SECRET_KEY:'',SHIKE_SQLITE:'1',DATA_DIR:dir,INVITE_CODE:'',DATABASE_URL:'',DEEPSEEK_API_KEY:'local-fixture',AI_SITE_LIMIT:'500'}})
 server.stderr.pipe(process.stderr)
 origin='http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).trim().split(' ')[1]
}
async function api(p,data,status=200,method=data?'POST':'GET'){
 const r=await fetch(origin+'/api/'+p,{method,headers:{cookie,'X-Shike':'4','content-type':'application/json'},body:JSON.stringify(data)})
 if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
 const result=await r.json()
 assert.equal(r.status,status,JSON.stringify(result))
 return result
}
try{
 await boot()
 const put=(rev,life,status)=>api('life',{rev,life},status,'PUT')
 const read=()=>api('data?start=2026-12-01&end=2026-12-13')
 await put(0,{},401)
 await api('register',{name:'bypass',password:'test-only'},503)
 await api('email-code',{email:'test@example.com',purpose:'register'},503)
 await api('login',{name:'owner',password:'test-only'})
 await put(0,{body:{'2026-02-29':{sleep:4}}},400)
 await put(0,{body:{'2026-12-01':{sleep:25}}},400)
 await put(0,{plan:{bad:{food:'invalid'}}},400)
 const plan={context:'test',confirmed:true}
 await api('ai/plan',{...plan,confirmed:false},400)
 const result=await api('ai/plan',plan)
 const id='2026-12-13_1'
 assert.throws(()=>SK.proposal(result.reply,[id,id]))
 const life={plan:SK.proposal(result.reply,[id]),body:{'2026-12-13':{weight:66,exercise:30}},prefs:{budget:45,avoid:'test',remind:'12:30'}}
 await put(0,life)
 await put(0,{},409)
 await put(1,life)
 await put(1,{},409)
 await api('entry',{kind:'meal',date:'2026-12-13',type:'早餐',food:'test',time:'08:00',channel:'外卖',cost:8})
 assert.equal((await api('ai/chat',{question:'hello'})).reply,'hello')
 assert.equal(JSON.parse((await api('ai/chat',{question:'hi',memory:'test'})).reply).preferences,'test')
 server.kill();await once(server,'exit');await boot()
 const data=await read()
 assert.deepEqual(data.life,life)
 assert.equal(data.lifeRev,2)
 assert.equal(data.rows[0].channel,'外卖')
 cookie=''
 await api('login',{name:'second',password:'test-only'})
 assert.deepEqual((await read()).life,{})
 console.log('5.3 SQLite restart, isolation, revisions, plan validation, consent and preferences passed')
}finally{if(server.exitCode===null&&!server.killed){server.kill();await once(server,'exit')}rmSync(dir,{recursive:true,force:true})}
