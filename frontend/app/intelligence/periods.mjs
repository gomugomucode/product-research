const ms=86400000
const day=t=>new Date(t).toISOString().slice(0,10)
export function period(preset,today,custom){
  const now=Date.parse(today)
  const month=new Date(now)
  if(preset==='month'){
    month.setUTCDate(1)
    const end=day(+month-1)
    month.setUTCMonth(month.getUTCMonth()-1)
    const start=day(month)
    month.setUTCMonth(month.getUTCMonth()-1)
    return {start,end,previous:{start:day(month),end:day(Date.parse(start)-1)}}
  }
  const length=preset==='today'||preset==='yesterday'?1:Number(preset)
  const end=preset==='custom'?custom.end:day(now-(preset==='today'?0:ms))
  const start=preset==='custom'?custom.start:day(Date.parse(end)-(length-1)*ms)
  const duration=Date.parse(end)-Date.parse(start)+ms
  if(!Number.isFinite(duration)||duration<=0||duration>366*ms)return null
  return {start,end,previous:{start:day(Date.parse(start)-duration),end:day(Date.parse(start)-ms)}}
}
export function growth(current,previous){
  if(current==null || previous==null || previous===0)return '—'
  const n=100*(current-previous)/previous
  return (n>0?'+':'')+n.toFixed(1)+'%'
}
