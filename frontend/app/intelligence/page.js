'use client'
import Product,{Welcome} from '../Product'
import Website from './Website'
import {usePathname} from 'next/navigation'
import Team from './Team'
import {useState,useEffect} from 'react'
import Trend from './Trend'

const tabs=['Executive','Integrations','Projects','Competitors','Client report']
const iso=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10)
const number=n=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2})
const fields=form=>Object.fromEntries(new FormData(form))
const identity=p=>p.org+'/'+p.slug
const title=s=>s.replaceAll('_',' ')
const risk=t=>t.status!=='Done' && (t.status==='Blocked'||t.due<iso(0))

async function api(token,path,body){
  const r=await fetch('/api/bi/'+path,{method:body?'POST':'GET',cache:'no-store',
    headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined})
  const value=await r.json().catch(()=>null)
  if(!r.ok || !value) throw Error(typeof value?.detail==='string'?value.detail:'Check your access, fields and API connection ('+r.status+').')
  return value
}

export default function Intelligence(){
  const path=usePathname()
  const website=path==='/intelligence/analytics'
  const [session,setSession]=useState(null)
  const [message,say]=useState('')
  const [busy,wait]=useState(false)
  const [activate,mode]=useState(false)
  useEffect(()=>{
    const value=new URLSearchParams(location.hash.slice(1)).get('invite')
    if(value){mode(value);history.replaceState(null,'',location.pathname)}
  },[])
  async function login(e){
    e.preventDefault()
    const body=fields(e.currentTarget)
    if(activate)body.invitation=activate
    wait(true);say('')
    try{
      const {token}=await api('',activate?'account/activate':'account/login',body)
      const info=await api(token,'projects')
      setSession({...info,token})
      mode(false)
    }catch(err){say(err.message)}finally{wait(false)}
  }
  async function logout(){
    const token=session.token
    setSession(null)
    try{await api(token,'account/logout',{})}
    catch{say('Local sign-out complete. Server revocation could not be confirmed.')}
  }
  if(session) return <Workspace path={path} website={website} session={session} logout={logout}/>
  const signin=<>
    <small>Private workspace · Invitation required</small>
    <section className="mx-auto max-w-xl">
      <b>PRODUCT INTELLIGENCE</b><h1>{path==='/'?'Open your workspace':website?'Website Analytics & Market Trends':'Business intelligence'}</h1>
      <p>Sign in to save feedback, compare competitors and plan your roadmap.</p>
      <form onSubmit={login}>
        {activate?<p>Set a private passphrase of at least 15 characters. Your invitation works once.</p>:<>
          <label>Workspace ID<input required name="org" maxLength={48} autoCapitalize="none"/></label>
          <label>Username<input required name="username" maxLength={48} autoComplete="username" autoCapitalize="none"/></label>
        </>}
        <label>{activate?'New passphrase':'Passphrase'}<input required type="password" name="password" autoComplete={activate?'new-password':'current-password'} minLength={activate?15:1} maxLength={256}/></label>
        <button className="primary" disabled={busy}>{activate?'Activate account':'Sign in'}</button>
      </form>
      {activate?<button onClick={()=>mode(false)}>Back to sign-in</button>:<small>New here? Ask your workspace owner for a private invitation link.</small>}
      <p role="alert">{message}</p>
    </section>
  </>
  return path==='/'?<Welcome>{signin}</Welcome>:<main className="bi">{signin}</main>
}

function Workspace({session,logout,website,path}){
  const analytics=website
  const [projects,setProjects]=useState(session.projects)
  const [project,pick]=useState(projects[0]?identity(projects[0]):'')
  const [tab,open]=useState(tabs[0])
  const [range,change]=useState({start:iso(29),end:iso(0)})
  const [message,say]=useState('')
  const [busy,wait]=useState(false)
  async function create(e){
    e.preventDefault()
    const form=e.currentTarget
    wait(true)
    try{
      const raw=fields(form)
      const name=raw.product?.trim()
      if(raw.product!==undefined&&!name)throw Error('Enter a product name or URL.')
      if(/^https?:\/\//i.test(name||''))new URL(name)
      const slug=raw.slug||name?.toLowerCase().replace(/^https?:\/\//,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48)||'product-'+Date.now()
      const p=await api(session.token,'projects',{org:session.org,slug,currency:raw.currency||'USD'})
      setProjects([...projects,p]);pick(identity(p));form.reset();say('')
      if(name){
        const url=/^https?:\/\//i.test(name)?name:undefined
        await api(session.token,identity(p)+'/item',{kind:'profile',title:name,url})
      }
    }catch(err){say(err.message)}finally{wait(false)}
  }
  return <main className="bi">
    <div className="row screen"><b>◈ Product Intelligence</b><small>{session.username} · {session.org} · {session.role}</small><button onClick={logout}>Sign out</button></div>
    {session.admin && <Team token={session.token} projects={projects} api={api}/>}
    <nav className="screen">{[['/','Product research'],['/intelligence','Business KPIs'],['/intelligence/analytics','Website & market trends']].filter(([url])=>session.admin||url!=='/intelligence').map(([url,label])=><button key={url} aria-current={path===url?'page':undefined} onClick={()=>history.pushState(null,'',url)}>{label}</button>)}</nav>
    <div className="row"><b>{project || 'New workspace'}</b>
      {!!projects.length && <select className="screen" aria-label="Project" value={project} onChange={e=>pick(e.target.value)}>
        {projects.map(p=><option key={identity(p)}>{identity(p)}</option>)}
      </select>}
    </div>
    {session.admin && <details className="screen" open={!projects.length}>
      <summary>Add product or project</summary>
      <form onSubmit={create}>
        {path==='/'?<><label>Workspace ID<input name="org" value={session.org} readOnly pattern={"[a-z0-9][a-z0-9_\\-]*"} required maxLength={48}/></label>
          <label>Product name or URL<input name="product" placeholder="Product or https://…" maxLength={160} required/></label></>:['org','slug'].map(name=><label key={name}>{name==='org'?'Organization':'Project'}
          <input name={name} defaultValue={name==='org'?session.org:''} readOnly={name==='org'} required pattern={"[a-z0-9][a-z0-9_\\-]*"} maxLength={48} placeholder={name==='org'?'yarshabyte':'website'}/></label>)}
        <label>Currency<input name="currency" pattern="[A-Z]{3}" required defaultValue="NPR" size="5"/></label>
        <button disabled={busy}>{path==='/'?'Add product':'Create project'}</button>
      </form><p role="alert">{message}</p>
    </details>}
    {!session.admin && path==='/intelligence'?<section>Business reports are limited to the workspace owner. Select Product research to continue.</section>:project && path==='/' ? <Product key={project} admin={session.admin} viewer={session.role==='viewer'} project={project} api={(path,body)=>api(session.token,project+'/'+path,body)}/> : project && analytics ? <Website project={project} key={project} api={(path,body)=>api(session.token,project+'/'+path,body)}/> : project ? <>
      <nav>{tabs.map(x=><button key={x} aria-current={tab===x?'page':undefined} onClick={()=>open(x)}>{x}</button>)}</nav>
      <form onSubmit={e=>{e.preventDefault();change(fields(e.currentTarget))}}>
        <label>From<input type="date" required name="start" defaultValue={range.start}/></label>
        <label>Through<input type="date" required name="end" defaultValue={range.end}/></label>
        <button>Apply dates</button>
      </form>
      <Panel key={project+range.start+range.end} project={project} tab={tab} token={session.token}
        currency={projects.find(p=>identity(p)===project).currency} range={range}/>
    </>:<p>No projects available.</p>}
  </main>
}

function Panel({project,token,tab,currency,range}){
  const [data,set]=useState(null)
  const [notice,say]=useState('')
  const [metric,choose]=useState('')
  const [busy,wait]=useState(false)
  const [csv,edit]=useState('day,metric,amount\n')
  const [snapshot,select]=useState('')
  const [draft,fill]=useState(null)
  useEffect(()=>{fill(null)},[tab])
  const [source,connect]=useState('')
  async function update(path,body){
    wait(true);say('')
    try{
      const saved=path?await api(token,project+'/'+path,body):null
      const next=await api(token,project+'/report?'+new URLSearchParams(range))
      set(next);select('');fill(null)
      if(saved)say(saved.saved?'Saved '+saved.saved+' row(s).':'No data returned for this date.')
    }catch(e){say(e.message)}finally{wait(false)}
  }
  useEffect(()=>{update()},[])
  const status=<p role="status">{busy?'Loading…':notice}</p>
  if(!data)return <>{status}<button onClick={()=>update()}>Retry</button></>
  const records=k=>data.records.filter(r=>r.kind===k)
  const tasks=data.records.filter(r=>['task','milestone'].includes(r.kind)).map(r=>r.details)
  const atRisk=tasks.filter(risk)
  const client=tab==='Client report'
  const snap=client && records('snapshot').find(r=>r.title===snapshot)
  const report=snap?snap.details:data
  const metrics=[...new Set(report.daily.flatMap(d=>Object.keys(d)))].filter(s=>s!=='day')
  const selected=metrics.includes(metric)?metric:metrics[0]
  const cards={...report.totals,profit:report.profit,'ROI (%)':report.roi,'Next day revenue estimate':report.forecast}
  return <>
    {status}
    {(client || tab==='Executive') && <>
      {client && <div className="row screen">
        <select aria-label="Report version" value={snapshot} onChange={e=>select(e.target.value)}>
          <option value="">Current dates</option>
          {records('snapshot').map(r=><option key={r.title} value={r.title}>30 days ending {r.title}</option>)}
        </select><button onClick={()=>window.print()}>Print or save PDF</button>
      </div>}
      <h2>{client?'Client performance':'Business overview'} · {snap?snap.details.start:range.start} – {snap?snap.title:range.end} · {currency}</h2>
      {!!snap?.details.sync_errors?.length && <p className="danger">Some scheduled imports failed. Check source coverage before sharing.</p>}
      {!metrics.length?<section>No metrics in this period. Import a CSV or sync a source in Integrations.</section>:
        <><div className="grid">{Object.entries(cards).map(([label,value])=>
          <section key={label}><span className="capitalize">{title(label)}</span><strong>{number(value)}</strong></section>)}</div>
        <section>
          <select value={selected} aria-label="Trend metric" onChange={e=>choose(e.target.value)}>
            {metrics.map(m=><option key={m} value={m}>{title(m)}</option>)}</select>
          <Trend data={report.daily} metric={selected}/>
          <p>Totals use imported days only. Active users are displayed daily. Profit needs matching revenue and expense dates. ROI is profit divided by investment. The estimate uses a linear trend after seven consecutive revenue days.</p>
          <div className="table"><table><thead><tr><th>Day</th>{metrics.map(m=><th key={m}>{title(m)}</th>)}</tr></thead>
            <tbody>{report.daily.map(d=><tr key={d.day}><td>{d.day}</td>{metrics.map(m=><td key={m}>{number(d[m])}</td>)}</tr>)}</tbody></table></div>
        </section></>}
      {!client && <section><h2>Project health today</h2>
        <p>{tasks.filter(t=>t.status==='Done').length} of {tasks.length} complete · {atRisk.length} blocked or overdue</p>
        {atRisk.map(t=><p className="danger" key={t.kind+t.title}>{t.title} · {t.owner} · due {t.due}</p>)}
        {report.profit<0 && <p className="danger">Expenses exceed revenue by {number(-report.profit)} {currency}.</p>}
      </section>}
    </>}
    {tab==='Integrations' && <>
      <section><h2>Daily synchronization</h2>
        <p>Configure project sources on the server. Repeating a sync updates that day.</p>
        {['github','ga4','search'].map((s,i)=><button key={s} disabled={!data.sources.includes(s)} onClick={()=>connect(s)}>
          {['GitHub commits','Google Analytics 4','Search Console'][i]} {data.sources.includes(s)?'':'· unconfigured'}</button>)}
        {source && <form onSubmit={e=>{e.preventDefault();update('sync/'+source+'?day='+fields(e.currentTarget).day,{})}}>
          <input type="date" name="day" aria-label="Sync date" required max={iso(1)} defaultValue={iso(3)}/>
          <button disabled={busy}>Sync {source}</button></form>}
      </section>
      <section><h2>Import daily totals</h2>
        <p>Use revenue, expenses, investment, leads or sales. Amounts use {currency}. Existing values for matching dates and metrics will be replaced.</p>
        <input type="file" accept=".csv" aria-label="CSV file" onChange={async e=>{
          const file=e.target.files[0]
          if(file && file.size<=500000)edit((await file.text()).replace(/^\uFEFF/,''))
          else say('Choose a CSV up to 500 KB.')
        }}/>
        <textarea aria-label="CSV data" value={csv} onChange={e=>edit(e.target.value)}/>
        <button disabled={busy} onClick={()=>update('import',{text:csv})}>Import CSV</button>
      </section>
    </>}
    {['Projects','Competitors'].includes(tab) && <section>
      <h2>{tab==='Projects'?'Tasks and milestones':'Public product comparisons'}</h2>
      <p>Saving the same title and type updates its record.</p>
      <form key={tab+draft?.title+draft?.kind} onSubmit={e=>{
        e.preventDefault()
        const body=fields(e.currentTarget)
        if(tab==='Competitors')body.kind='competitor'
        update('records',body)
      }}>
        <label>Title<input required maxLength={120} name="title" defaultValue={draft?.title}/></label>
        {tab==='Projects'?<>
          <select name="kind" aria-label="Type" defaultValue={draft?.kind}><option>task</option><option>milestone</option></select>
          <label>Owner<input name="owner" required defaultValue={draft?.owner}/></label>
          <label>Due<input name="due" required type="date" defaultValue={draft?.due}/></label>
          <select aria-label="Status" name="status" defaultValue={draft?.status}><option>Open</option><option>Blocked</option><option>Done</option></select>
        </>:<>
          <label>Public source<input required type="url" name="url" defaultValue={draft?.url}/></label>
          <label>Published price<input name="price" defaultValue={draft?.price}/></label>
        </>}
        <textarea name="notes" aria-label="Notes" maxLength={1500} defaultValue={draft?.notes}
          placeholder={tab==='Projects'?'Deliverables and dependencies':'Features, public SEO observations and positioning'}/>
        <button disabled={busy} className="primary">Save</button>
        {draft && <button type="button" onClick={()=>fill(null)}>Cancel</button>}
      </form>
      <div className="table"><table><thead><tr><th>Title</th><th>{tab==='Projects'?'Owner':'Price'}</th>
        <th>{tab==='Projects'?'Status':'Source'}</th><th>Notes</th><th>Action</th></tr></thead>
        <tbody>{data.records.filter(r=>tab==='Projects'?['task','milestone'].includes(r.kind):r.kind==='competitor').map(({details:r,changed})=>
          <tr key={r.kind+r.title}><td>{r.title}<small>{r.kind}</small></td><td>{r.owner || r.price}</td>
            <td>{r.url?<a href={r.url} target="_blank" rel="noreferrer">Source · {changed.slice(0,10)}</a>:<span className={risk(r)?'danger':''}>{r.status} · {r.due}</span>}</td>
            <td>{r.notes}</td><td><button onClick={()=>fill(r)}>Edit</button></td></tr>)}</tbody></table></div>
    </section>}
  </>
}
