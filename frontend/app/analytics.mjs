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
   rows.push({user,time:time+10000,event:i%2?'Page: /pricing':'Page: /docs'})
   rows.push({user,time:time+15000,event:'Click: '+(30+i%20)+','+(20+(i*d)%60)})
   if(i%13===0)rows.push({user,time:time+20000,event:'Error: Request timeout'})
   if(i%3)rows.push({user,time:time+300000,event:'Sign up'})
   if(i%3&&i%4===1)rows.push({user,time:time+900000,event:'Purchase'})
 }
 return rows
}
export function breakdown(rows, view) {
  const groups = new Map()
  for (const row of rows) {
    let label = row.event
    if (view === 'People') label = row.user
    if (view === 'Error tracking' || view === 'Web analytics') {
      const prefix = view === 'Error tracking' ? 'Error:' : 'Page:'
      if (!label.startsWith(prefix)) continue
      label = label.slice(prefix.length).trim()
      if (!label) continue
    }
    if (!groups.has(label)) groups.set(label, { label, count: 0, visitors: new Set(), last: 0 })
    const group = groups.get(label)
    group.count++
    group.visitors.add(row.user)
    group.last = Math.max(group.last, row.time)
  }
  return Array.from(groups.values(), g => ({...g, visitors:g.visitors.size}))
    .sort((a,b) => b.count-a.count || a.label.localeCompare(b.label))
}
