'use client'

import Tools,{tools} from './Tools'
import {useEffect, useState} from 'react'
import {breakdown, demo, report, validate} from './analytics.mjs'

const pages = ['Overview','Product analytics','Activity','People','Web analytics','Error tracking','Saved reports','Setup',...tools]

export default function Dashboard() {
  const [rows, setRows] = useState([])
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [days, setDays] = useState(7)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState([])
  const [now, setNow] = useState(null)

  const [view, setView] = useState('Overview')
  const [find, setFind] = useState('')
  const [saved, setSaved] = useState([])
  const [filter, setFilter] = useState('')
  const [person, setPerson] = useState('')

  function go(page) {
    setFind('')
    setFilter('')
    setQuery('')
    setPerson('')
    setView(page)
  }

  useEffect(()=>{
    function shortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') {
        e.preventDefault()
        document.getElementById('jump')?.focus()
      }
    }
    window.addEventListener('keydown', shortcut)
    try {
      const data = JSON.parse(localStorage.getItem('yb-reports') || '[]')
      if (Array.isArray(data)) setSaved(data.filter(r=>r && typeof r.title==='string' &&
        [7,30].includes(r.days) && Array.isArray(r.steps) && r.steps.length<=3 &&
        r.steps.every(s=>typeof s==='string')))
    } catch {}
    return ()=>window.removeEventListener('keydown', shortcut)
  }, [])

  function save(reports) {
    try {
      localStorage.setItem('yb-reports', JSON.stringify(reports))
      setSaved(reports)
      go('Saved reports')
    } catch { setMessage('Browser storage is unavailable.') }
  }

  function load(data, token) {
    setPerson('')
    setFilter('')
    setRows(data)
    setKey(token)
    setNow(Date.now())
    setSelection([])
    setQuery('')
    setMessage('')
  }

  useEffect(() => { load(demo(), '') }, [])

  async function request(token, batch) {
    const response = await fetch('/api/events', {
      method: batch ? 'POST' : 'GET',
      headers: {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
      body: batch ? JSON.stringify(batch) : undefined,
      cache: 'no-store'
    })
    if (!response.ok) throw Error('API request failed (' + response.status + '). Check your key and backend.')
    return response.json()
  }

  async function run(action) {
    setBusy(true)
    setMessage('')
    try { await action() }
    catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }

  async function append(batch) {
    const data = validate(batch)
    if (!data.length) throw Error('No events to import.')
    if (key) await request(key, data)
    setRows(previous => previous.concat(data).sort((a,b)=>a.time-b.time).slice(-100000))
    setNow(Date.now())
    setQuery('')
  }

  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(rows)], {type:'application/json'}))
    link.download = 'events.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }

  if (!now) return <main>Loading analytics…</main>
  const names = [...new Set(rows.map(row=>row.event))].sort((a,b)=>{
    const order = ['Visit','Sign up','Purchase']
    return (order.includes(a)?order.indexOf(a):3)-(order.includes(b)?order.indexOf(b):3)
  })
  const steps = selection.length ? selection : names.slice(0,3)
  const {counts,events,users,totals} = report(rows,steps,days,now)
  const matches = events.reverse().filter(row=>(!person || row.user===person) && (row.user+' '+row.event).toLowerCase().includes(query.toLowerCase()))
  const rate = steps.length>1 && totals[0] ? (100*totals.at(-1)/totals[0]).toFixed(1)+'%' : '—'
  const peak = Math.max(...counts)
  const date = i=>new Date(now-(days-i-1)*86400000).toISOString().slice(0,10)

  const links = pages.filter(name=>name.toLowerCase().includes(find.toLowerCase()))
  const grouped = ['Product analytics','People','Web analytics','Error tracking'].includes(view)
  const groups = grouped ? breakdown(events,view).filter(g=>g.label.toLowerCase().includes(filter.toLowerCase())) : []
  const activity = view==='Overview' || view==='Activity'
  return <div className="workspace">
    <aside>
      <div className="brand"><span>Y</span> Yarsha Byte</div>
      <a className="jump" href="/intelligence">Business intelligence ↗</a>
      <input id="jump" placeholder="Search tools   Ctrl K" aria-label="Search tools" value={find}
        onChange={e=>setFind(e.target.value)} onKeyDown={e=>{
          if(e.key==='Enter' && links.length) go(links[0])
          if(e.key==='Escape') setFind('')
        }}/>
      <nav>{links.map(name=><button key={name} aria-current={view===name?'page':undefined}
        onClick={()=>{setFilter('');go(name)}}><span aria-hidden="true">{['◈','▥','↗','◎','◉','△','☆','⚙'][pages.indexOf(name)] || "◇"}</span>{name}</button>)}
        {!links.length && <p>No matching tools</p>}
      </nav>
    </aside>
    <div className="canvas">
    <header>
      <b>{key?'Connected workspace':'Demo workspace'}　/　{view}</b>
      {key ? <div>
        <button disabled={busy} onClick={()=>run(async()=>load(await request(key),key))}>Refresh</button>
        <button disabled={busy} onClick={()=>load(demo(),'')}>Disconnect</button>
      </div> : <form onSubmit={e=>{
        e.preventDefault()
        const token = e.currentTarget.elements.token.value
        run(async()=>load(await request(token),token))
      }}>
        <input type="password" name="token" required aria-label="Analytics key" placeholder="Analytics key"/>
        <button disabled={busy} className="primary">Connect to API</button>
      </form>}
    </header>
    <main>
      <div className="row"><h1>{view==='Overview'?'Product overview':view}</h1>
        <select aria-label="Date range" value={days} onChange={e=>setDays(Number(e.target.value))}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </select>
      </div>
      <p>{key ? 'Connected · New events are saved to PostgreSQL' : 'Sandbox · Changes stay in this tab until reload or connection'} · Latest 100,000 events</p>
      <div id="status" role="alert">{busy ? 'Working…' : message}</div>
      {tools.includes(view) && <Tools key={view+Boolean(key)+days} view={view} token={key} rows={events} append={append}/>}
      {!rows.length && view!=='Setup' && <section>No events yet. <button onClick={()=>go('Setup')}>View setup</button></section>}
      {view==='Overview' && <>
      <div className="grid">
        <section>Unique visitors<strong>{users}</strong></section>
        <section>Total events<strong>{events.length}</strong></section>
        <section>Funnel conversion<strong>{rate}</strong></section>
      </div>
      <div className="grid">
        <section><h2>Daily events</h2><p>Peak · {peak} events</p>
          <div id="bars">{counts.map((count,i)=>
            <div key={i} tabIndex={0} title={date(i)+' · '+count+' events'} aria-label={date(i)+' · '+count+' events'}
              style={{height:Math.max(1,100*count/Math.max(peak,1))+'%'}}/>
          )}</div>
          <div className="row"><small>{date(0)}</small><small>{date(days-1)} UTC</small></div>
        </section>
        <section><h2>Conversion funnel</h2>
          <div className="row" id="steps">{steps.map((step,i)=>
            <select key={i} value={step} aria-label={'Step '+(i+1)} onChange={e=>setSelection(steps.map((s,j)=>i===j?e.target.value:s))}>
              {names.map(name=><option key={name}>{name}</option>)}
            </select>)}</div>
          <p>Unique visitors completing each step in order</p>
          {selection.length>0 && <button onClick={()=>setSelection([])}>Reset steps</button>}
          {totals.map((value,i)=><div key={i}>Step {i+1} · {value} visitors<progress value={value} max={totals[0]||1}/></div>)}
        </section>
      </div>
      <form onSubmit={e=>{
        e.preventDefault()
        const title = new FormData(e.currentTarget).get('title').trim()
        if(title) save([...saved,{title,days,steps}])
      }}>
        <input required name="title" maxLength={60} placeholder="Report name" aria-label="Report name"/>
        <button disabled={steps.length<2}>Save funnel on this device</button>
      </form></>}
      {view==='Saved reports' && <section>
        <h2>Saved on this device</h2>
        <p>Reports store step names and the date range. Opening one uses the current workspace.</p>
        {!saved.length && <button onClick={()=>go('Overview')}>Create a funnel in Overview</button>}
        {saved.map((r,i)=><div className="row report" key={i}>
          <div><b>{r.title}</b><p>{r.days} days · {r.steps.join(' → ')}</p></div>
          <button disabled={!r.steps.every(s=>names.includes(s))} onClick={()=>{
            setSelection(r.steps);setDays(r.days);go('Overview')
          }}>{r.steps.every(s=>names.includes(s))?'Open':'Missing events'}</button>
          <button onClick={()=>save(saved.filter((_,j)=>j!==i))}>Remove</button>
        </div>)}
      </section>}
      {view==='Setup' && <section>
        <h2>Bring in events</h2>
        <p>Try Record event in Activity or append a JSON array. For live data, start FastAPI with the Neon connection and enter your analytics key above. Keep both credentials private.</p>
        <code>{JSON.stringify([{user:'visitor-1',event:'Page: /pricing',time:now}])}</code>
        <p>Use anonymous visitor IDs and Unix milliseconds. Send Page: /path for a page view or Error: description for an error. Avoid query strings and personal data.</p>
        <p>For automated collection, send batches from your server to POST /events with Authorization: Bearer followed by your analytics key. Never put the key in public scripts.</p>
        <button onClick={()=>go('Activity')}>Open activity</button>
      </section>}
      {grouped && <section>
        <div className="row"><h2>{view==='People'?'Visitors':view==='Error tracking'?'Reported errors':view==='Web analytics'?'Page views':'Event totals'}</h2>
          <input type="search" aria-label="Filter results" placeholder="Filter results" value={filter} onChange={e=>setFilter(e.target.value)}/>
        </div>
        <table><thead><tr><th>{view==='People'?'Visitor':'Name'}</th><th>Events</th>{view!=='People' && <th>Visitors</th>}<th>Last seen (UTC)</th></tr></thead>
        <tbody>{groups.slice(0,100).map(g=><tr key={g.label}><td>{view==='People'?<button onClick={()=>{go('Activity');setPerson(g.label)}}>{g.label}</button>:g.label}</td>
          <td>{g.count}</td>{view!=='People' && <td>{g.visitors}</td>}<td>{new Date(g.last).toISOString().slice(0,19).replace('T',' ')}</td></tr>)}</tbody></table>
        <p>Showing {Math.min(100,groups.length)} of {groups.length} results</p>
        {!groups.length && <button onClick={()=>go('Setup')}>Check event format</button>}
      </section>}
      {activity && <section>
        {person && <button onClick={()=>setPerson('')}>Visitor: {person} ×</button>}
        <div className="row"><h2>Recent events</h2><input type="search" placeholder="Search events or visitors" aria-label="Search events or visitors" value={query} onChange={e=>setQuery(e.target.value)}/></div>
        <form onSubmit={e=>{
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          run(()=>append([{user:data.get('visitor'), event:data.get('label'), time:Date.now()}]))
        }}>
          <input name="visitor" required maxLength={100} placeholder="Visitor ID" aria-label="Visitor ID"/>
          <input name="label" required maxLength={100} placeholder="Event name" aria-label="Event name"/>
          <button className="primary" disabled={busy}>Record event</button>
          {!key && <button type="button" disabled={busy} onClick={()=>load([],'')}>Start empty</button>}
          <button type="button" onClick={download}>Export JSON</button>
        </form>
        <label>Append JSON <input type="file" accept=".json" disabled={busy} onChange={e=>{
          const file=e.target.files[0]
          e.target.value=''
          if (!file || (key && !confirm('Append to the database? Repeated imports create duplicates.'))) return
          run(async()=>{
            if(file.size>15000000) throw Error('Maximum file size is 15 MB.')
            await append(JSON.parse(await file.text()))
          })
        }}/></label>
        <table><thead><tr><th>Event</th><th>Visitor</th><th>Time (UTC)</th></tr></thead>
          <tbody>{matches.slice(0,50).map((row,i)=><tr key={i}><td>{row.event}</td><td>{row.user}</td><td>{new Date(row.time).toISOString().slice(0,19).replace('T',' ')}</td></tr>)}</tbody>
        </table>
        <p>Showing {Math.min(matches.length,50)} of {matches.length} matches</p>
      </section>}
    </main>
    </div></div>
}
