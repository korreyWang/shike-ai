import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const stub=`let now=Date.now();Date.now=()=>now;globalThis.fetch=async(url,opts)=>{
 if(url!=='https://api.deepseek.com/chat/completions')throw Error()
 const {messages,tools}=JSON.parse(opts.body)
 now+=61000
 return Response.json({choices:[{message:{content:messages.at(-1).content}}]})
}`
const server=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),'server.mjs'],{env:{...process.env,PORT:'0',NODE_ENV:'test',HOST:'127.0.0.1',INVITE_CODE:'',DATABASE_URL:'',DEEPSEEK_API_KEY:'local-fixture',AI_SITE_LIMIT:'500'}})
try{
 const origin='http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).trim().split(' ')[1]
 let cookie=''
 async function api(p,data,status=200,method=data?'POST':'GET'){
  const r=await fetch(origin+'/api/'+p,{method,headers:{cookie,'X-Shike':'4','content-type':'application/json'},body:JSON.stringify(data)})
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
  const result=await r.json()
  assert.equal(r.status,status,JSON.stringify(result))
  return result
 }

 await api('history',undefined,401)
 const register=name=>api('register',{name,password:'test-1234'})
 const ask=(question,saveHistory=true)=>api('ai/chat',{question,saveHistory})
 const history=async()=> (await api('history')).list
 const drop=b=>api('history',b,200,'DELETE')
 await register('owner')
 const first=cookie
 await ask('private',false)
 assert.equal((await history()).length,0)
 for(let i=0;i<102;i++)assert.ok((await ask('meal'+i)).saved)
 const list=await history()
 assert.equal(list.length,100)
 assert.equal(list[0].reply,'meal101')
 assert.equal(list.at(-1).question,'meal2')
 const id=list[0].id
 cookie=''
 await register('other')
 assert.equal((await history()).length,0)
 await drop({id})
 await ask('other meal')
 await drop({all:true})
 assert.equal((await history()).length,0)
 cookie=first
 assert.equal((await history())[0].id,id)
 await drop({id})
 assert.equal((await history()).length,99)
 await drop({all:true})
 assert.equal((await history()).length,0)
 console.log('History retention, opt-out, retrieval, isolation and deletion passed')
}finally{server.kill()}
