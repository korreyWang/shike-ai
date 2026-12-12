import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const stub=`globalThis.fetch=async(url,opts)=>{
 if(url!=='https://api.deepseek.com/chat/completions')throw Error()
 const {messages,tools}=JSON.parse(opts.body)
 if(tools)throw Error()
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
 const end='2026-01-02',read='diary-preview?end='+end+'&days='
 await api(read+7,undefined,401)
 const register=name=>api('register',{name,password:'test-1234'})
 const meal={kind:'meal',type:'早餐',time:'08:00',date:end,food:'米饭',note:'private note',cost:9876,cal:100.1,fat:0}
 await register('other')
 await api('entry',{...meal,food:'not yours'})
 await register('owner')
 await api(read+8,undefined,400)
 const ask=(diary,code=200,web=false)=>api('ai/chat',{question:'帮我分析',diary,web},code)
 let d={end,days:7,confirmed:true}
 await ask(d,422)
 await api('entry',{...meal,date:'2025-12-26',food:'not in range'})
 await api('entry',{...meal,date:'2025-12-27',food:'豆腐'})
 await api('entry',meal)
 await api('entry',{...meal,cal:20.2,food:'鸡蛋',protein:7,estimated:true})
 await api('entry',{kind:'water',time:'10:12',date:end,amount:350})
 const one=await api(read+1)
 assert.equal(one.meals,2)
 assert.ok(!one.summary.includes('豆腐'))
 const week=await api(read+7)
 assert.equal(week.meals,3)
 d.version=week.version
 await ask({...d,confirmed:false},400)
 await ask(d,400,true)
 await api('profile',{protein:75},200,'PUT')
 await ask(d,409)
 assert.equal((await api('quota')).left,500)
 const latest=await api(read+7)
 const payload=JSON.parse((await ask({...d,version:latest.version})).reply)
 assert.equal(payload.diary,latest.summary)
 for(const s of ['豆腐','米饭','鸡蛋','120.3kcal','7g（缺 1 餐）','脂肪 0g','350ml','75g','AI 估算','无餐食记录'])assert.ok(payload.diary.includes(s),s)
 for(const s of ['9876','private note','not yours','not in range','owner'])assert.ok(!payload.diary.includes(s))
 assert.equal((await ask(undefined)).reply,'帮我分析')
 console.log('Diary scope, privacy, totals, stale previews, web isolation and quota passed')
 if(process.env.UI_TEST){
  const {chromium}=await import('node:module').then(m=>m.createRequire(import.meta.url)('playwright'))
  const browser=await chromium.launch({executablePath:process.env.UI_TEST,args:['--no-sandbox']})
  try{
   const page=await browser.newPage({viewport:{width:375,height:810}})
   page.setDefaultTimeout(4000)
   page.on('pageerror',e=>console.log(e.message))
   await page.context().addCookies([{name:'sk',value:cookie.slice(3),url:origin}])
   await page.goto(origin)
   await page.locator('#date').fill(end)
   await page.getByText('米饭',{exact:false}).first().waitFor()
   await page.locator('[data-act="analyse:7"]').click()
   await page.locator('#coverage').filter({hasText:'3 餐'}).waitFor()
   await page.locator('#context summary').click()
   assert.ok((await page.locator('#preview').innerText()).includes('豆腐'))
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:810})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width))
   }
   await page.locator('#span').selectOption('1')
   await page.locator('#coverage').filter({hasText:'2 餐'}).waitFor()
   await page.locator('#chat button.primary').click()
   await page.locator('#answer').filter({hasText:'米饭'}).waitFor()
   await page.locator('[name=mode]').selectOption('local')
   assert.ok(await page.locator('#context').isHidden())
   console.log('Browser flow passed')
  }finally{await browser.close()}
 }
}finally{server.kill()}
