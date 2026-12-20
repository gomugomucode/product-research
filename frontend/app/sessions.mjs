export function sessions(events) {
  const latest = new Map(), groups = []
  for(const row of [...events].sort((a,b)=>a.time-b.time)){
    let group = latest.get(row.user)
    if(!group || row.time-group.at(-1).time>=1800000){
      group=[]
      latest.set(row.user,group)
      groups.push(group)
    }
    group.push(row)
  }
  return groups.reverse()
}

export function clicks(rows) {
  const pages = new Map(), points=[]
  for(const group of sessions(rows)){
    let page='Unknown'
    for(const {event} of group){
      if(event.startsWith('Page: ')) page=event.slice(6)
      const m=/^Click: (\d{1,3}),(\d{1,3})$/.exec(event)
      if(m && +m[1]<=100 && +m[2]<=100) {
        points.push({page,x:+m[1],y:+m[2]})
        pages.set(page,(pages.get(page)||0)+1)
      }
    }
  }
  return {pages,points}
}

export function results(rows, item) {
  const assignments=new Map(), totals={A:[0,0],B:[0,0]}
  for(const row of [...rows].sort((a,b)=>a.time-b.time)){
    const prefix='Experiment: '+item.name+':'
    if(!assignments.has(row.user) && [prefix+'A',prefix+'B'].includes(row.event)){
      const variant=row.event.at(-1)
      assignments.set(row.user,{variant,converted:false})
      totals[variant][0]++
    } else {
      const entry=assignments.get(row.user)
      if(entry && !entry.converted && row.event===item.value){
        entry.converted=true
        totals[entry.variant][1]++
      }
    }
  }
  return totals
}
