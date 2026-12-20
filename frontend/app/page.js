'use client'

import {useEffect, useState} from 'react'
import {demo, report, validate} from './analytics.mjs'

export default function Dashboard() {
  const [rows, setRows] = useState([])
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [days, setDays] = useState(7)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState([])
  const [now, setNow] = useState(null)

  function load(data, token) {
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
  const names = [...new Set(rows.map(row=>row.event))]
  const steps = names.slice(0,3).map((name,i)=>selection[i] || name)
  const {counts,events,users,totals} = report(rows,steps,days,now)
  const matches = events.reverse().filter(row=>(row.user+' '+row.event).toLowerCase().includes(query.toLowerCase()))
  const rate = steps.length>1 && totals[0] ? (100*totals.at(-1)/totals[0]).toFixed(1)+'%' : '—'
  const peak = Math.max(...counts)
  const date = i=>new Date(now-(days-i-1)*86400000).toISOString().slice(0,10)

  return <>
    <header>
      <b>◢ YARSHA BYTE　/　Analytics</b>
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
      <div className="row"><h1>Product overview</h1>
        <select aria-label="Date range" value={days} onChange={e=>setDays(Number(e.target.value))}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </select>
      </div>
      <p>{key ? 'Connected · New events are saved to PostgreSQL' : 'Sandbox · Changes stay in this tab until reload or connection'} · Latest 100,000 events</p>
      <div id="status" role="alert">{busy ? 'Working…' : message}</div>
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
          {totals.map((value,i)=><div key={i}>Step {i+1} · {value} visitors<progress value={value} max={totals[0]||1}/></div>)}
        </section>
      </div>
      <section>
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
      </section>
    </main>
  </>
}
