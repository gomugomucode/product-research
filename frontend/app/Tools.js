import {useState,useEffect} from 'react'
import {results} from './sessions.mjs'
import Playback from './Playback'

const types={'Feature flags':'Flag','Experiments':'Experiment','Surveys':'Survey','Automation':'Rule'}
const labels={Flag:'Description',Experiment:'Conversion event',Survey:'Question (1–5 rating)',Rule:'Event prefix to notify on'}
const examples=['SELECT name, count(*) FROM yb_events GROUP BY name ORDER BY count(*) DESC LIMIT 100','SELECT visitor, count(*) FROM yb_events GROUP BY visitor LIMIT 100','SELECT * FROM yb_events LIMIT 50']
export const tools=['Session replay','Heatmaps',...Object.keys(types),'SQL editor','Logs','Notifications']

export default function Tools({view,token,rows,append}){
  const [data,set]=useState({items:[],alerts:[]})
  const [note,say]=useState('')
  const [answer,show]=useState(null)
  const [sql,edit]=useState(examples[0])
  const [busy,wait]=useState(false)
  const [level,select]=useState('')
  const kind=types[view]
  async function call(path,body){
    const res=await fetch('/api/'+path,{method:body?'POST':'GET',cache:'no-store',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!res.ok) throw Error('Request failed ('+res.status+'). Check the input and API connection.')
    return res.json()
  }
  async function run(fn){
    wait(true);say('')
    try{await fn()}catch(e){say(e.message)}finally{wait(false)}
  }
  async function refresh(){set(await call('tools'))}
  useEffect(()=>{
    if(token && (kind || view==='Notifications')) run(refresh)
  },[token,view])
  async function save(item){
    await call('tools',item)
    await refresh()
    show(null)
  }
  if(view==='Session replay'||view==='Heatmaps') return <Playback rows={rows} view={view}/>
  if(view==='Logs'){
    const logs=rows.filter(r=>/^(Log|Error):/.test(r.event) && r.event.toLowerCase().includes(level.toLowerCase()))
    return <section><h2>Application logs</h2>
      <input aria-label="Filter logs" placeholder="Filter messages" value={level} onChange={e=>select(e.target.value)}/>
      <p>{logs.length} matches · Latest 200 · Use Log: or Error: events</p>
      {logs.slice(0,200).map((r,i)=><p key={i}><code>{new Date(r.time).toISOString()} · {r.user} · {r.event}</code></p>)}
    </section>
  }
  if(!token)return <section>Connect to the API above to use {view}. These tools use saved workspace data.</section>
  return <section>
    <p role="status">{busy?'Working…':note}</p>
    {kind && <>
      <h2>New {kind.toLowerCase()}</h2>
      <form onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget
        const fields=Object.fromEntries(new FormData(form))
        if(data.items.some(i=>i.kind===kind && i.name===fields.name)){say('Name already exists.');return}
        run(async()=>{await save({...fields,kind,enabled:true,percent:Number(fields.percent??100)});form.reset()})
      }}>
        <label>Name <input required name="name" pattern={"[A-Za-z0-9_\\-]{1,40}"} title="Letters, numbers, underscore or hyphen" maxLength={40}/></label>
        <label>{labels[kind]} <input required name="value" maxLength={100}/></label>
        {kind!=='Rule' && <label>{kind==='Experiment'?'Variant B %':'Rollout %'} <input type="number" name="percent" min="0" max="100" defaultValue={kind==='Experiment'?50:100} required/></label>}
        <button className="primary" disabled={busy}>Create</button>
      </form>
      {kind==='Rule' && <p>Each incoming batch with matching events creates one notification. Prefixes are case-sensitive.</p>}
      {data.items.filter(i=>i.kind===kind).map(item=>{
        const prefix='Survey: '+item.name+':'
        const scores=rows.filter(r=>r.event.startsWith(prefix)).map(r=>Number(r.event.slice(prefix.length))).filter(n=>Number.isInteger(n)&&n>=1&&n<=5)
        return <article key={item.name}>
          <div className="row"><b>{item.name}</b>{item.value} {kind!=='Rule' && item.percent+'%'}
            <button disabled={busy} onClick={()=>run(()=>save({...item,enabled:!item.enabled}))}>{item.enabled?'Disable':'Enable'}</button>
          </div>
          {kind==='Experiment' && Object.entries(results(rows,item)).map(([variant,[people,goals]])=>
            <p key={variant}>{variant} · {goals} of {people} converted · {people?(100*goals/people).toFixed(1)+'%':'—'}</p>)}
          {kind==='Survey' && <>
            <p>{scores.length} ratings · Average {scores.length?(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(2):'—'}</p>
            {item.enabled && <form onSubmit={e=>{
              e.preventDefault()
              const values=new FormData(e.currentTarget)
              run(async()=>{
                const user=values.get('user').trim()
                const check=await call('evaluate',{user})
                if(!Object.hasOwn(check.Survey,item.name)) throw Error('Visitor outside rollout.')
                await append([{user,event:prefix+values.get('score'),time:Date.now()}])
                say('Rating recorded')
              })
            }}>
              <input name="user" placeholder="Visitor ID" maxLength={100} required/>
              <select name="score" aria-label="Rating">{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select>
              <button disabled={busy}>Record rating</button>
            </form>}
          </>}
        </article>
      })}
      {kind!=='Rule' && <form onSubmit={e=>{
        e.preventDefault()
        const user=new FormData(e.currentTarget).get('user').trim()
        run(async()=>{
          const values=(await call('evaluate',{user}))[kind]
          show(values)
          if(kind==='Experiment' && Object.keys(values).length)
            await append(Object.entries(values).map(([name,v])=>({user,event:'Experiment: '+name+':'+v,time:Date.now()})))
        })
      }}>
        <input name="user" required maxLength={100} placeholder="Visitor ID"/>
        <button disabled={busy}>{kind==='Experiment'?'Assign and record exposures':'Evaluate visitor'}</button>
      </form>}
    </>}
    {view==='Notifications' && <>
      <button disabled={busy} onClick={()=>run(refresh)}>Refresh inbox</button>
      {!data.alerts.length && <p>No notifications. Create a rule in Automation.</p>}
      {data.alerts.map(a=><article key={a.id}><small>{a.created_at}</small><p>{a.message}</p>
        {a.seen?'Read':<button disabled={busy} onClick={()=>run(async()=>{await call('seen/'+a.id,{});await refresh()})}>Mark read</button>}</article>)}
    </>}
    {view==='SQL editor' && <>
      <h2>Read-only event queries</h2>
      <p>All stored events · Use a template below and adjust the limit up to 500.</p>
      {['By event','By visitor','Recent'].map((label,i)=><button key={label} onClick={()=>edit(examples[i])}>{label}</button>)}
      <textarea aria-label="SQL query" value={sql} onChange={e=>edit(e.target.value)}/>
      <button className="primary" disabled={busy} onClick={()=>run(async()=>{show(null);show(await call('query',{sql}))})}>Run query</button>
    </>}
    {answer && <pre>{JSON.stringify(answer,null,2)}</pre>}
  </section>
}
