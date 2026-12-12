import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,NODE_ENV:'test',HOST:'127.0.0.1',PORT:'0',DEEPSEEK_API_KEY:'',DATABASE_URL:'',INVITE_CODE:''}})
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
 const u={name:'test',password:'sample123'}
 await call('register',u)
 await call('entry',{kind:'water',amount:250,date:'2026-12-12',time:'12:10'})
 const [row]=(await call(read)).rows
 assert.equal(row.amount,250)
 await call('logout',{})
 await call(read,undefined,401)
 await call('register',{...u,name:'test2'})
 assert.equal((await call(read)).rows.length,0)
 await call('entry',row,409,'DELETE')
 await call('login',u)
 assert.equal((await call(read)).rows.length,1)
 assert.equal((await call('import',{rows:[row]})).count,0)
 await call('ai/chat',{question:'test'},503)
 console.log('Account isolation and data checks passed')
}finally{server.kill()}