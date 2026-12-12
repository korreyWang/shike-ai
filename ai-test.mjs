import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const fixture=`delete process.env.AI_SITE_LIMIT;let now=Date.UTC(2026,0,1),calls=0;Date.now=()=>now;globalThis.fetch=async(url,options)=>{
 if(++calls%9===0)now+=61000\n const b=JSON.parse(options.body)
 if(url!=='https://api.deepseek.com/chat/completions'||b.model!=='deepseek-flash'||options.headers.authorization!=='Bearer test-only')throw Error()
 const content=b.messages.at(-1).content
 if(content==='failure')return new Response('test-only',{status:402})
 let message={content:'reply'}
 if(Array.isArray(content)){
  if(!content[1].image_url.url.startsWith('data:image/jpeg;base64,'))throw Error()
  message.content=JSON.stringify({food:'test',cal:300,protein:12,carbs:50,fat:4})
 }
 if(b.tools?.[0]?.type==='deepseek_web_search')message.server_tool_calls=[{calls:[{type:'deepseek_web_search',status:'completed',sources:[{url:'https://example.org'}]}]}]
 return Response.json({choices:[{message}]})
}`
const server=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(fixture),'server.mjs'],{env:{...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0',DATABASE_URL:'',INVITE_CODE:'',DEEPSEEK_API_KEY:'test-only'}})
try{
 const url='http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).trim().split(' ')[1]+'/api/'
 let cookie=''
 async function call(path,data,status=200){
  const r=await fetch(url+path,{method:data?'POST':'GET',headers:{cookie,'X-Shike':'4','content-type':'application/json'},body:JSON.stringify(data)})
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  const result=await r.json()
  assert.equal(r.status,status,JSON.stringify(result))
  assert.ok(!JSON.stringify(result).includes('test-only'))
  return result
 }
 const chat=(question,status)=>call('ai/chat',{question},status)
 await chat('test',401)
 await call('register',{name:'one',password:'example123'})
 await call('ai/analyze-food',{image:'bad'},400)
 assert.deepEqual(await call('quota'),{personal:null,total:500,left:500})
 assert.equal((await chat('test')).reply,'reply')
 assert.equal((await call('ai/chat',{question:'search',web:true})).sources.length,1)
 const image='data:image/jpeg;base64,'+Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(40),Buffer.from([255,217])]).toString('base64')
 assert.equal((await call('ai/analyze-food',{image})).cal,300)
 for(let i=3;i<499;i++)await chat('test')
 assert.equal((await call('quota')).left,1)
 assert.equal((await call('data?start=2026-01-01&end=2026-12-31')).rows.length,0)
 await call('register',{name:'two',password:'example123'})
 assert.equal((await call('quota')).left,1)
 assert.match((await chat('failure',502)).error,/402/)
 assert.match((await chat('over',429)).error,/全站/)
 assert.equal((await call('quota')).left,0)
 console.log('AI fixture checks passed')
}finally{server.kill()}