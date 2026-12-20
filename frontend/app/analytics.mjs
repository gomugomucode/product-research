export function report(rows,steps,days,now=Date.now()){
 const day=86400000, end=Math.floor(now/day)
 const counts=Array(days).fill(0), users=new Map(), totals=steps.map(()=>0)
 const events=rows.filter(e=>e.time<=now&&Math.floor(e.time/day)>end-days).sort((a,b)=>a.time-b.time)
 for(const e of events){
   counts[days-1-end+Math.floor(e.time/day)]++
   let i=users.get(e.user)||0
   if(i<steps.length&&steps[i]===e.event){totals[i]++;i++}
   users.set(e.user,i)
 }
 return {counts,events,totals,users:users.size}
}
export function validate(rows){
 if(!Array.isArray(rows)||rows.length>100000)throw Error('Expected an array of up to 100,000 events.')
 return rows.map((r,i)=>{
   if(!r||![r.user,r.event].every(v=>typeof v==='string'&&v.trim()&&v.length<=100)||!Number.isSafeInteger(r.time)||r.time<1e12||r.time>Date.now())throw Error('Check user, event and Unix time in milliseconds at row '+(i+1))
   return {user:r.user.trim(),event:r.event.trim(),time:r.time}
 })
}
export function demo(){
 const rows=[],now=Date.now()
 for(let d=0;d<30;d++)for(let i=0;i<55-d+Math.round(12*Math.sin(d*2));i++){
   const time=now-d*86400000-3600000-i*60000,user='visitor-'+d+'-'+i
   rows.push({user,time,event:'Visit'})
   if(i%3)rows.push({user,time:time+300000,event:'Sign up'})
   if(i%3&&i%4===1)rows.push({user,time:time+900000,event:'Purchase'})
 }
 return rows
}