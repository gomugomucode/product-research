import {useState,useEffect,useMemo} from 'react'
import {sessions,clicks} from './sessions.mjs'

export default function Playback({rows,view}){
  const [index,pick]=useState(0)
  const [frame,seek]=useState(0)
  const [running,play]=useState(false)
  const [path,choose]=useState('')
  const groups=useMemo(()=>sessions(rows),[rows])
  const group=groups[index] || groups[0] || []
  const current=Math.min(frame,group.length-1)
  useEffect(()=>{
    if(!running) return
    if(current>=group.length-1){play(false);return}
    const id=setTimeout(()=>seek(current+1),750)
    return ()=>clearTimeout(id)
  },[current,running,group.length])
  if(!group.length) return <section>No events in this period.</section>
  if(view==='Heatmaps'){
    const {pages,points}=clicks(rows)
    const page=pages.has(path)?path:pages.keys().next().value
    const cells=new Map()
    for(const p of points) if(p.page===page){
      const cell=Math.min(19,Math.floor(p.x/5))+20*Math.min(9,Math.floor(p.y/10))
      cells.set(cell,(cells.get(cell)||0)+1)
    }
    const peak=Math.max(1,...cells.values())
    return <section><h2>Click density</h2>
      {!points.length ? <p>Record a Page: /path event followed by Click: 45,70 (viewport percentages).</p> :
      <><select aria-label="Page" value={page} onChange={e=>choose(e.target.value)}>
        {[...pages].map(([p,n])=><option value={p} key={p}>{p} · {n} clicks</option>)}</select>
        <div className="heat">{Array.from({length:200},(_,i)=>
          <div key={i} title={(cells.get(i)||0)+' clicks'} style={{background:'rgba(238,74,32,'+((cells.get(i)||0)/peak)+')'}}/>)}</div>
        <p>Viewport grid · Top left is 0,0 · Peak {peak} clicks per cell</p></>}
    </section>
  }
  const past=group.slice(0,current+1)
  const page=past.findLast(row=>row.event.startsWith('Page: '))?.event.slice(6)
  const point=clicks([group[current]]).points[0]
  return <section>
    <h2>Event replay</h2>
    <select aria-label="Visitor session" value={index} onChange={e=>{pick(+e.target.value);seek(0);play(false)}}>
      {groups.slice(0,500).map((g,i)=><option key={i} value={i}>{g[0].user} · {new Date(g[0].time).toISOString()} · {g.length} events</option>)}
    </select>
    <div className="stage"><b>{page || 'No page recorded'}</b>
      {point && <i style={{left:point.x+'%',top:point.y+'%'}}/>}
      <h2>{group[current].event}</h2>
      <small>{new Date(group[current].time).toISOString()}</small>
    </div>
    <div className="row"><button onClick={()=>{if(current===group.length-1)seek(0);play(!running)}}>{running?'Pause':'Play'}</button>
      <input aria-label="Replay position" type="range" min="0" max={group.length-1} value={current} onChange={e=>seek(+e.target.value)}/>
      {current+1} / {group.length}</div>
    <p>Latest 500 sessions by start time · 30 minutes idle starts a new session · One event every 750 ms</p>
  </section>
}
