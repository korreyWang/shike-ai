import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import http from 'node:http'

test('Shike integration',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'shike-'))
 let server,url,cookie='',answer,received
 const mock=http.createServer(async(req,res)=>{
  let s=''
  for await(const chunk of req)s+=chunk
  received=JSON.parse(s)
  if(answer?.status){res.writeHead(answer.status);res.end('secret-test');return}
  if(answer?.finish){res.end(JSON.stringify({choices:[{finish_reason:answer.finish,message:{content:''}}]}));return}
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]}))
 }).listen(0,'127.0.0.1')
 await once(mock,'listening')
 async function stop(){
  if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done}
 }
 t.after(async()=>{await stop();mock.close();rmSync(dir,{recursive:true,force:true})})
 async function start(vision=false){
  // Intercept only chat in the child process. Keep the actual vision HTTP fixture.
  const stub=`globalThis.Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-31T16:05:00Z']))}}
   const original=globalThis.fetch
   globalThis.fetch=(url,options)=>{
    if(url!=='https://api.deepseek.com/chat/completions')return original(url,options)
    const body=JSON.parse(options.body),q=body.messages.at(-1).content
    const message={content:options.body}
    if(body.tools?.[0]?.type==='deepseek_web_search'&&body.thinking.type==='disabled'&&body.model==='deepseek-flash'&&q!=='skip'){
     const site='https://example.org/news'
     message.content='🍎消息'
     message.server_tool_calls=[{calls:[{type:'deepseek_web_search',status:q==='fail'?'failed':'completed',
      sources:[{url:site,title:'测试'},{url:'javascript:alert(1)'},{url:site}]}]}]
     if(q==='cite')message.annotations=[{type:'url_citation',url_citation:{url:site,end_index:1}}]
    }
    return Response.json({choices:[{message}]})
   }`
  const args=vision?['--import','data:text/javascript,'+encodeURIComponent(stub)]:[]
  server=spawn(process.execPath,[...args,'server.mjs'],{env:{...process.env,NODE_ENV:'test',PORT:'0',HOST:'127.0.0.1',INVITE_CODE:'',DATA_DIR:dir,DEEPSEEK_API_KEY:vision?'fixture':'',
   VISION_URL:'http://127.0.0.1:'+mock.address().port,VISION_MODEL:'test',VISION_API_KEY:vision?'fixture':''},stdio:['ignore','pipe','inherit']})
  const [line]=await once(server.stdout,'data')
  url='http://127.0.0.1:'+String(line).trim().split(' ')[1]+'/api/'
 }
 async function call(p,b,status=200,method=b?'POST':'GET',headers={}){
  const res=await fetch(url+p,{method,headers:{cookie,'X-Shike':'4','Content-Type':'application/json',...headers},body:b?JSON.stringify(b):undefined})
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  const data=await res.json()
  assert.equal(res.status,status,p+': '+JSON.stringify(data).slice(0,150))
  return data
 }
 const read='data?start=2026-12-01&end=2026-12-12'
 const auth={name:'测试账户',password:'sample-123'}
 const meal={kind:'meal',time:'12:30',date:'2026-12-12',type:'午餐',food:'测试',cal:0,fat:null}
 const water={kind:'water',time:'11:22',date:meal.date,amount:250}
 await start()
 let first,r
 await t.test('authentication and empty account',async()=>{
  await call(read,null,401)
  await call('register',auth)
  first=cookie
  assert.deepEqual((await call(read)).rows,[])
  await call('register',auth,409)
  await call('login',{...auth,password:'wrong-pw'},401)
 })
 await t.test('input validation and cross-site guard',async()=>{
  for(const x of [{date:'2026-02-30'},{time:'25:60'},{food:' '},{protein:-1},{cal:'0'}])await call('entry',{...meal,...x},400)
  await call('entry',water,403,'POST',{'X-Shike':''})
  await call('entry',water,401,'POST',{'X-Account':'999'})
  await call('entry',{...water,amount:0},400)
 })
 await t.test('write, optional values and revision conflicts',async()=>{
  await call('entry',meal)
  r=(await call(read)).rows[0]
  assert.equal(r.cal,0);assert.equal(r.fat,null)
  await call('entry',{...r,cal:260},200,'PUT')
  await call('entry',r,409,'DELETE')
  await call('entry',water)
  await call('profile',{cal:1900},200,'PUT')
  await call('ai/analyze-food',{},503)
  await call('ai/chat',{question:'test'},503)
 })
 await t.test('restart and session durability',async()=>{
  await stop();await start(true)
  const data=await call(read)
  assert.equal(data.profile.cal,1900);assert.equal(data.rows.length,2)
  r=data.rows.find(x=>x.kind==='meal')
  assert.equal(r.cal,260)
 })
 await t.test('Beijing midnight, direct clock and chat context',async()=>{
  const response=await call('ai/chat',{question:'今天几号？'})
  assert.equal(response.reply,'北京时间 2027年1月1日 星期五 00:05。')
  const question='今天有NBA杯决赛吗？'
  const {messages}=JSON.parse((await call('ai/chat',{question})).reply)
  assert.equal(messages[0].role,'system')
  assert.match(messages[0].content,/2027年1月1日 星期五 00:05/)
  assert.match(messages[0].content,/无法实时核实/)
  assert.deepEqual(messages[1],{role:'user',content:question})
 })
 await t.test('account isolation and logout',async()=>{
  cookie=''
  await call('register',{...auth,name:'second'})
  assert.equal((await call(read)).rows.length,0)
  await call('entry',r,409,'DELETE')
  const old=cookie
  await call('logout',{})
  cookie=old;await call(read,null,401)
  cookie=first
  await call('entry',r,200,'DELETE')
  assert.equal((await call(read)).rows.length,1)
 })
 await t.test('legacy migration, demo exclusion, rollback and deduplication',async()=>{
  const rows=[{...meal,id:1,demo:true},{...water,id:2}]
  await call('import',{rows:[...rows,{}]},400)
  assert.equal((await call('import',{rows})).count,1)
  assert.equal((await call('import',{rows})).count,0)
 })
 await t.test('web citations, safe links, Unicode offsets and truthful failure states',async()=>{
  await stop();await start(true)
  const chat=(question,status=200)=>call('ai/chat',{question,web:true},status)
  const data=await chat('cite')
  assert.equal(data.reply,'🍎[1]消息')
  assert.equal(data.web,'cited')
  assert.deepEqual(data.sources,[{url:'https://example.org/news',title:'测试'}])
  const uncited=await chat('uncited')
  assert.equal(uncited.web,'results')
  assert.equal(uncited.sources.length,1)
  assert.match((await chat('skip',502)).error,/未执行/)
  assert.match((await chat('fail',502)).error,/失败/)
  assert.equal(JSON.parse((await call('ai/chat',{question:'plain'})).reply).tools,undefined)
 })
 await stop();await start(true)
 await t.test('vision protocol with local fixture only',async()=>{
  const image='data:image/jpeg;base64,'+Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(45),Buffer.from([255,217])]).toString('base64')
  await call('ai/analyze-food',{image:'abc'},400)
  answer={food:'test',cal:120,protein:10,carbs:20,fat:0}
  assert.deepEqual(await call('ai/analyze-food',{image}),answer)
  assert.equal(received.messages[0].content[1].image_url.url,image)
  answer={food:'test'}
  await call('ai/analyze-food',{image},422)
  for(const status of [401,402,429,503]){
   answer={status}
   const {error}=await call('ai/analyze-food',{image},502)
   assert.ok(error.includes('HTTP '+status))
   assert.ok(!error.includes('secret-test'))
  }
  answer={finish:'length'}
  assert.match((await call('ai/analyze-food',{image},502)).error,/长度限制/)
  assert.equal((await call(read)).rows.length,2)
 })
})
