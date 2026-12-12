import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {setTimeout as wait} from 'node:timers/promises'
const dir=mkdtempSync(join(tmpdir(),'shike-ui-'))
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0',DATA_DIR:dir,HOST:'127.0.0.1',DEEPSEEK_API_KEY:'',DATABASE_URL:'',NODE_ENV:'test',VISION_API_KEY:'',DEEPSEEK_API_KEY:'',INVITE_CODE:''}})
const url='http://127.0.0.1:'+String((await once(server.stdout,'data'))[0]).trim().split(' ')[1]+'/'
const edge=spawn(process.env.BROWSER_BIN||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-proxy-server','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']})
const watchdog=setTimeout(()=>{edge.kill();server.kill();process.exit(2)},20000)
let ws
try{
 const port=await new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('browser startup timeout')),10000)
 edge.stderr.on('data',data=>{const m=String(data).match(/127.0.0.1:(\d+)\//);if(m){clearTimeout(timer);resolve(m[1])}})
 })
 console.log(port,url);let tab
 for(let i=0;i<30&&!tab;i++){
  await wait(100)
  tab=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.url==='about:blank')
 }
 console.log(tab?.url);ws=new WebSocket(tab.webSocketDebuggerUrl)
 await once(ws,'open')
 console.log("open");let id=0,bridge=50000,cookie=''
 function send(method,params={}){return new Promise((resolve,reject)=>{
  ws.onmessage=async e=>{const r=JSON.parse(e.data)
  if(r.method==='Runtime.bindingCalled'){
   const {path,options,n}=JSON.parse(r.params.payload)
   if(!path.startsWith('/api/'))throw Error('Unexpected request')
   const response=await fetch(new URL(path,url),{...options,headers:{...options.headers,cookie}})
   if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
   const body=await response.text()
   ws.send(JSON.stringify({id:++bridge,method:'Runtime.evaluate',params:{expression:'resolveHttp('+n+','+JSON.stringify(body)+','+response.status+')'}}))
  }
  if(r.method==="Network.loadingFailed")console.log(r.params.errorText);if(r.method==="Runtime.exceptionThrown")console.log(r.params.exceptionDetails.exception?.description);if(r.id===id)r.error?reject(Error(r.error.message)):resolve(r.result)}
  ws.send(JSON.stringify({id:++id,method,params}))
 })}
 async function run(expression){
  const r=await send('Runtime.evaluate',{expression,returnByValue:true})
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception.description)
  return r.result.value
 }
 const click=id=>run("document.querySelector('[data-act=\""+id+"\"]').click()")
 const form=(id,fields)=>run("(()=>{const f=document.getElementById('"+id+"');for(const [k,v] of Object.entries("+JSON.stringify(fields)+"))f.elements.namedItem(k).value=v;f.requestSubmit()})()")
 async function check(expr){
  for(let i=0;i<40;i++){if(await run(expr))return;await wait(50)}
  throw Error(expr+' '+await run('document.body.innerText'))
 }
 const size=width=>send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:width<800})
 const fits=()=>check('document.documentElement.scrollWidth<=innerWidth && (!document.querySelector("dialog").open || document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth)')
 const html=await (await fetch(url)).text()
 const css=await (await fetch(url+'style.css')).text()
 const js=await (await fetch(url+'app.js')).text()
 await send('Runtime.enable')
 await send('Runtime.addBinding',{name:'sendHttp'})
 await run('document.open();document.write('+JSON.stringify(html.replace(/<link[^>]+>/,'<style>'+css+'</style>').replace('<script src="app.js"></script>',''))+');document.close()')
 await run('const pending=new Map();let serial=0;window.fetch=(path,options)=>new Promise(done=>{pending.set(++serial,done);sendHttp(JSON.stringify({path,options,n:serial}))});function resolveHttp(n,text,status){pending.get(n)(new Response(text,{status}));pending.delete(n)}')
 await run(js)
 await size(320)
 await check('!!document.querySelector("#auth")')
 await fits()
 console.log('ready');await click('register')
 await form('auth',{name:'UItest',password:'test1234'})
 await check('!!document.querySelector(".metrics")')
 await fits()
 console.log('registered');await click('photo');await check('document.body.innerText.includes("站点尚未配置")'); await click('meal');await fits()
 await form('entry',{food:'<测试>',cal:410,protein:22})
 await check('document.querySelector(".row")?.innerText.includes("<测试>")')
 await click('water');await form('entry',{amount:300})
 await check('document.querySelectorAll(".row").length===2')
 await click('settings');await check('!!document.querySelector("#profile")')
 await form('profile',{cal:2000})
 await check('document.body.innerText.includes("目标已保存")')
 await click('chart');await check('document.body.innerText.includes("410 kcal/日") && document.body.innerText.includes("300 ml/日")')
 for(const w of [320,390,1280]){
  await size(w)
  for(const page of ['home','book','chart','settings','spark']){
   await click(page);await check('document.querySelector("nav .on").dataset.act==="'+page+'"');await fits()
  }
  console.log('layout OK',w)
 }
 await click('home');await check('!!document.querySelector(".metrics")')
 await run('document.querySelectorAll(".row")[0].click()')
 await check('!!document.querySelector("#entry")')
 await run('document.querySelector("dialog").close()')
 await run('load()');await wait(350)
 await check('document.querySelectorAll(".row").length===2')
 await click('settings')
 await check('!!document.querySelector("#profile")')

 console.log('UI flow passed')
}finally{clearTimeout(watchdog);ws?.close();edge.kill();server.kill()}
