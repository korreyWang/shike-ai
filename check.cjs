const vm=require('node:vm'),fs=require('fs'),assert=require('node:assert/strict')
const nodes={},events={}
function get(key){return nodes[key]??={value:'',validity:{valid:true},isConnected:true,scrollIntoView(){},querySelector:get,querySelectorAll(){return []}}}
let calls=[]
const ctx=vm.createContext({setInterval(){},document:{querySelector:get,querySelectorAll:()=>[],addEventListener:(k,fn)=>events[k]=fn},window:{scrollTo(){}},URLSearchParams,console,FormData:class{*[Symbol.iterator](){yield ['mode',get('#mode').value];yield ['question','分析我的一周']}},fetch:async(url,opts)=>{
 calls.push([url,opts])
 let data={chat:true,rows:[],profile:{},quota:{left:500,total:500},uid:6}
 if(url.includes('diary-preview'))data={meals:4,water:1,version:'approved',summary:'测试内容'}
 if(url.includes('ai/chat'))data={reply:'ok'}
 return {ok:true,json:async()=>data}
}})
vm.runInContext(fs.readFileSync('dist/core.js','utf8'),ctx)
vm.runInContext(fs.readFileSync('dist/app.js','utf8'),ctx)
setImmediate(async()=>{
 const form=get('#chat')
 form.elements={mode:get('#mode'),question:get('#question')}
 form.id='chat'
 get('#end').value='2026-12-12'
 await vm.runInContext("action('analyse:7')",ctx)
 assert.equal(get('#preview').textContent,'测试内容')
 assert.equal(get('button.primary').disabled,false)
 assert.ok(!calls.some(([url])=>url.includes('ai/chat')))
 await events.submit({target:form,preventDefault(){}})
 const req=calls.find(([url])=>url.includes('ai/chat'))
 assert.deepEqual(JSON.parse(req[1].body).diary,{days:7,end:'2026-12-12',version:'approved',confirmed:true})
 assert.equal(get('#answer').textContent,'ok')
 get('#mode').value='local'
 await vm.runInContext("previewDiary()",ctx)
 assert.equal(get('#context').hidden,true)
 console.log('Front-end preview, confirmation and mode switch passed')
})
setImmediate(async()=>{
 let locate,denied
 ctx.navigator={geolocation:{getCurrentPosition(ok,no){locate=ok;denied=no}}}
 get('dialog').open=true
 vm.runInContext("nearby('外卖关键词：鱼饭、豆腐\\n超市关键词：鸡蛋')",ctx)
 assert.match(get('dialog').innerHTML,/鸡蛋/)
 assert.equal(locate,undefined)
 get('#locate').onclick()
 denied()
 assert.match(get('#pos').textContent,/手填/)
 get('#locate').onclick()
 locate({coords:{latitude:31.123456,longitude:120.123456,accuracy:45}})
 assert.match(get('#maps').innerHTML,/31.123%2C120.123/)
 assert.ok(!get('#maps').innerHTML.includes('123456'))
 get('#area').value='南京 江浦'
 get('#area').oninput()
 assert.ok(!get('#maps').innerHTML.includes('location='))
 get('#item').value='鱼饭'
 get('#item').oninput()
 const waiting=get('#lookup').onclick()
 get('#area').value='上海'
 get('#area').oninput()
 await waiting
 const data=JSON.parse(calls.find(([url,o])=>url.includes('ai/chat')&&JSON.parse(o.body).web)[1].body)
 assert.equal(data.saveHistory,false)
 assert.match(data.question,/南京 江浦/)
 assert.doesNotMatch(data.question,/31.123|测试内容/)
 assert.equal(get('#matches').textContent,'')
 assert.equal(get('#matches').innerHTML,undefined)
 console.log('Plan terms, permission denial, rounding, manual override, search privacy and stale result checks passed')
})
setImmediate(()=>{
 vm.runInContext(`
 view='plan'
 selected=today()
 user.life=SK.validate({prefs:{budget:25},plan:{[today()+'_0']:{food:'breakfast',price:7},[today()+'_1']:{food:'<em>rice</em>',price:20,buy:'米饭、米饭'}}})
 user.rows=[{date:today(),time:'08:00',type:'早餐',food:'actual',kind:'meal',cost:9}]
 render()`,ctx)
 const html=get('#app').innerHTML
 assert.match(html,/已超 ¥4/)
 assert.match(html,/&lt;em&gt;rice/)
 assert.ok(!html.includes('breakfast'))
 assert.equal(html.split('data-grocery="米饭"').length,2)
 vm.runInContext("view='chart';render()",ctx)
 assert.match(get('#app').innerHTML,/身体趋势/)
 console.log('Budget, actual meal precedence, deduplication, escaping and report rendering passed')
})
