const vm=require('node:vm'),fs=require('fs'),assert=require('node:assert/strict')
const nodes={},events={}
function get(key){return nodes[key]??={value:'',validity:{valid:true},isConnected:true,scrollIntoView(){},querySelector:get,querySelectorAll(){return []}}}
let calls=[]
const ctx=vm.createContext({document:{querySelector:get,querySelectorAll:()=>[],addEventListener:(k,fn)=>events[k]=fn},window:{scrollTo(){}},URLSearchParams,console,FormData:class{*[Symbol.iterator](){yield ['mode',get('#mode').value];yield ['question','分析我的一周']}},fetch:async(url,opts)=>{
 calls.push([url,opts])
 let data={chat:true,rows:[],profile:{},quota:{left:500,total:500},uid:6}
 if(url.includes('diary-preview'))data={meals:4,water:1,version:'approved',summary:'测试内容'}
 if(url.includes('ai/chat'))data={reply:'ok'}
 return {ok:true,json:async()=>data}
}})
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
