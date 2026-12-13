// Shared validation for cloud writes, offline records and backups.
globalThis.SK=(()=>{
 const slots=['早餐','午餐','晚餐']
 const bounds={weight:[1,600],fatPct:[0,100],waist:[1,400],sleep:[0,24],exercise:[0,1440]}
 function ok(v){if(!v)throw Error('日期、数值或内容格式有误，请核对')}
 function date(v){ok(typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);return v}
 function text(v,max=120){ok(typeof v==='string'&&v.length<=max&&!v.includes('\0'));return v.trim()}
 function number(v,min,max){ok(Number.isFinite(v)&&v>=min&&v<=max);return Math.round(v*100)/100}
 function meal(m){
  const food=text(m.food,80)
  ok(food)
  return {food,price:m.price==null?null:number(m.price,0,100000),buy:text(m.buy??'',120)}
 }
 function validate(x){
  ok(x&&typeof x==='object'&&!Array.isArray(x))
  const prefs={},body={},plan={}
  for(const k of ['goal','likes','avoid','style','shops','remind'])if(x.prefs?.[k])prefs[k]=text(x.prefs[k])
  if(prefs.remind)ok(/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.remind))
  if(x.prefs?.budget!=null)prefs.budget=number(x.prefs.budget,1,100000)
  if(x.prefs?.target!=null)prefs.target=number(x.prefs.target,1,600)
  for(const [d,r] of Object.entries(x.body||{})){
   date(d)
   const row={}
   for(const [k,[min,max]] of Object.entries(bounds))if(r[k]!=null)row[k]=number(r[k],min,max)
   if(Object.keys(row).length)body[d]=row
  }
  for(const [id,m] of Object.entries(x.plan||{})){
   ok(/^20\d\d-\d\d-\d\d_[012]$/.test(id));date(id.slice(0,10))
   plan[id]=meal(m)
  }
  ok(Object.keys(body).length<=3650&&Object.keys(plan).length<=366)
  return {prefs,body,plan}
 }
 function proposal(reply,ids){
  let list
  try{list=JSON.parse(reply).meals}catch{}
  if(!Array.isArray(list)||list.length!==ids.length)throw Error('AI 计划不完整，原计划未改动，请重试或手填')
  return Object.fromEntries(ids.map((id,i)=>[id,meal(list[i])]))
 }
 return {slots,bounds,validate,proposal,meal}
})()
