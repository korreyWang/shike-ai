const fields=[['cal','热量','kcal'],['protein','蛋白质','g'],['carbs','碳水','g'],['fat','脂肪','g']]
const sum=(list,field)=>Math.round(list.reduce((n,r)=>n+Math.round(100*r[field]),0))/100
export function summarize(start,end,rows,profile){
 const goals=[...fields,['water','饮水','ml']].filter(([k])=>Number.isFinite(profile[k]))
 const lines=['记录范围：'+start+(start===end?'':' 至 '+end)]
 if(goals.length)lines.push('个人当前每日目标：'+goals.map(([k,name,unit])=>name+' '+profile[k]+unit).join('，'))
 let meals=0,water=0
 for(let d=Date.parse(start);d<=Date.parse(end);d+=86400000){
  const date=new Date(d).toISOString().slice(0,10)
  const day=rows.filter(x=>x.date===date)
  const food=day.filter(x=>x.kind==='meal'),drinks=day.filter(x=>x.kind==='water')
  meals+=food.length
  water+=drinks.length
  lines.push('',date+' · '+(food.length?food.length+' 餐':'无餐食记录')+' · '+(drinks.length?'饮水 '+sum(drinks,'amount')+'ml':'无饮水记录'))
  for(const r of food){
   const values=fields.filter(([k])=>r[k]!=null).map(([k,n,u])=>n+' '+r[k]+u)
   lines.push(r.time+' '+r.type+' '+JSON.stringify(r.food)+(r.estimated?'（AI 估算）':'')+' · '+(values.join('，')||'营养未填'))
  }
  if(food.length)lines.push('当日已填合计：'+fields.map(([k,n,u])=>{
   const known=food.filter(x=>x[k]!=null)
   return n+' '+(!known.length?'未填':sum(known,k)+u+(known.length===food.length?'':'（缺 '+(food.length-known.length)+' 餐）'))
  }).join('，'))
 }
 return {meals,water,summary:lines.join('\n')}
}
