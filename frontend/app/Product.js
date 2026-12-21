'use client'
import {useState,useEffect} from 'react'
import {classify,insights,rice,gaps} from './research.mjs'
import Trend from './intelligence/Trend'

const today=()=>new Date().toISOString().slice(0,10)
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
const score=x=>Math.round(100*x)/100
const fields=form=>Object.fromEntries(new FormData(form))
const tabs=['Brief','Discover','Feedback','Competition','KPIs & behavior','Roadmap','Report']
function Link({url,children}){return /^https?:\/\//i.test(url||'')?<a href={url} rel="noreferrer" target="_blank">{children||'Source ↗'}</a>:null}
function Card({title,value,detail}){return <section><small>{title}</small><strong>{value}</strong><small>{detail}</small></section>}
function Signals({rows,filter}){
  const stats=insights(rows)
  return <>
    <div className="grid">
      <Card title="Feedback entries" value={rows.length} detail={stats.sources+' sources'}/>
      <Card title="Positive" value={pct(stats.counts.Positive,rows.length)} detail={stats.counts.Positive+' entries'}/>
      <Card title="Negative" value={pct(stats.counts.Negative,rows.length)} detail={stats.counts.Neutral+' neutral or unclassified'}/>
      <Card title="Possible requests" value={rows.filter(x=>x.request).length} detail="Matched request language"/>
    </div>
    <section><h2>Recurring themes</h2>
      <p>Ranked by negative mentions. One entry can mention several themes.</p>
      {!rows.length?<p>Add feedback to see patterns.</p>:<><div className="table"><table>
        <thead><tr><th>Theme</th><th>Mentions</th><th>Negative</th><th>Requests</th></tr></thead>
        <tbody>{stats.groups.map(g=><tr key={g.label}><td>{filter?<button onClick={()=>filter(g.label)}>{g.label}</button>:g.label}</td>
          <td>{g.count}</td><td>{g.pain}</td><td>{g.requests}</td></tr>)}</tbody>
      </table></div><p>{stats.terms.map(([k,v])=>k+' ('+v+')').join(' · ')}</p></>}
      <small>English keyword rules. Manual labels take priority, then star ratings, then wording. Check source text for sarcasm, mixed feedback or unsupported languages.</small>
    </section>
  </>
}

export function Welcome({children}){
  const [text,write]=useState('')
  const rows=text.split('\n').map(x=>x.trim()).filter(Boolean).map(text=>classify({text,source:'Pasted'}))
  return <main className="bi pi">
    <div className="mast"><div><b>◈　PRODUCT INTELLIGENCE</b>
      <h1>What do people think of your product?</h1>
      <p>Explore customer feedback, compare alternatives and decide what to build next.</p>
      <div className="stripe"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div>
    </div><div>{children}</div></div>
    <section><div className="row"><h2>Quick feedback analysis</h2><small>Private to this tab · Unsaved</small></div>
      <textarea aria-label="Paste feedback" maxLength={40000} placeholder="Paste one review per line to explore sentiment and common requests." value={text} onChange={e=>write(e.target.value)}/>
      <button onClick={()=>write('')}>Clear</button>
    </section>
    {!!rows.length && <Signals rows={rows}/>}
  </main>
}

function Discover({profile,api,save}){
  const [provider,change]=useState('Hacker News')
  const [query,type]=useState(profile.title)
  const [results,set]=useState(null)
  const [pending,wait]=useState(false)
  const [message,say]=useState('')
  return <section><h2>Find public evidence</h2>
    <p>Search public discussion by name or domain, GitHub issues by repository, or US App Store listings by name. Review relevance before importing. Posters may not be customers.</p>
    <form onSubmit={async e=>{
      e.preventDefault();say('');set(null);wait(true)
      try{set(await api('discover',{source:provider,query}))}catch(err){say(err.message)}finally{wait(false)}
    }}>
      <select disabled={pending} aria-label="Provider" value={provider} onChange={e=>{change(e.target.value);set(null);say('')}}>
        <option>Hacker News</option><option>GitHub</option><option>App Store</option></select>
      <input required maxLength={160} aria-label="Product search" value={query} onChange={e=>type(e.target.value)}/>
      <button disabled={pending} className="primary">{pending?'Searching…':'Search'}</button>
    </form>
    <p>{message || (results?.length===0?'No matching results. Try a different name.':'')}</p>
    {results?.map((r,i)=><article key={i}><Link url={r.url}>{r.name||r.source} ↗</Link>
      <p>{r.text||r.notes}</p>
      <div className="row"><small>{r.day||[r.price,r.rating?score(r.rating)+' / 5':'Unrated',r.count+' ratings'].join(' · ')}</small>
        {r.name?<button onClick={()=>save('item',{kind:'rival',title:r.name.slice(0,160),url:r.url,price:r.price,notes:r.notes})}>Save competitor</button>:
        <button onClick={()=>save('feedback',[r])}>Save feedback</button>}</div>
    </article>)}
  </section>
}

function Inbox({rows,save,admin,survey,query,search,theme,filter,plan}){
  const [sent,set]=useState('')
  const [source,pick]=useState('')
  const [only,requests]=useState(false)
  const [start,since]=useState('')
  const [end,until]=useState('')
  const [limit,more]=useState(40)
  const visible=rows.filter(r=>(!theme||r.tags.includes(theme))&&(!sent||sent===r.sentiment)&&
    (!source||source===r.source)&&(!only||r.request)&&(!start||r.day>=start)&&(!end||r.day<=end)&&r.text.toLowerCase().includes(query.toLowerCase()))
  return <>
    <section><h2>Collect feedback</h2>
      <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const v=fields(form)
        save('feedback',[{...v,url:v.url||null,rating:v.rating||null}],form)}}>
        <textarea name="text" required maxLength={4000} placeholder="Customer comment or review" aria-label="Customer comment"/>
        <input name="source" required defaultValue="Interview" aria-label="Source"/>
        <input type="url" name="url" placeholder="Source URL"/>
        <input type="date" name="day" required defaultValue={today()} aria-label="Feedback date"/>
        <input name="theme" placeholder="Optional theme" maxLength={80}/>
        <select name="rating" aria-label="Star rating"><option value="">No rating</option>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select>
        <select name="sentiment" aria-label="Sentiment"><option>Auto</option><option>Positive</option><option>Neutral</option><option>Negative</option></select>
        <button className="primary">Save feedback</button>
      </form>
      <details><summary>Import review or survey CSV</summary>
        <p>Use authorized exports from Reddit, Google Play, App Store, YouTube, G2, Trustpilot, Product Hunt or other sources. Remove personal details. Up to 500 rows per batch.</p>
        <code>text,source,url,rating,day,theme,sentiment</code>
        <p>Only text is required. Dates use YYYY-MM-DD, ratings use 1–5. Omitted dates use today.</p>
        <form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget
          const file=form.elements.upload.files[0]
          if(file.size>1000000){alert('Choose a CSV under 1 MB');return}
          save('feedback-csv',{text:await file.text()},form)}}>
          <input type="file" name="upload" accept=".csv" required/><button>Import CSV</button>
        </form>
      </details>
      {admin && <details><summary>Share a customer survey</summary>
        <p>Anyone with the link can submit a rating and comment. Creating a new link closes the previous one.</p>
        <form onSubmit={e=>{e.preventDefault();save('survey',{question:fields(e.currentTarget).question,active:true})}}>
          <input name="question" maxLength={160} required placeholder="What should we improve?"/><button>Create survey link</button>
        </form>
        {survey?.token && <><p>{survey.question}</p><input style={{width:'100%'}} aria-label="Survey link" readOnly onFocus={e=>e.target.select()} value={window.location.origin+'/survey#'+survey.token}/>
          <button onClick={()=>save('survey',{question:survey.question,active:false})}>Close survey</button></>}
      </details>}
    </section>
    <section><h2>Feedback inbox</h2>
      <div className="row"><input value={query} onChange={e=>search(e.target.value)} placeholder="Search comments"/>
        {[[source,pick,'All sources',rows.map(r=>r.source)],[theme,filter,'All themes',rows.flatMap(r=>r.tags)],[sent,set,'All sentiment',['Positive','Neutral','Negative']]].map(([value,fn,name,options])=>
          <select key={name} aria-label={name} value={value} onChange={e=>fn(e.target.value)}><option value="">{name}</option>
            {[...new Set(options)].map(x=><option key={x}>{x}</option>)}</select>)}
        <label>From<input type="date" value={start} onChange={e=>since(e.target.value)}/></label>
        <label>To<input type="date" value={end} onChange={e=>until(e.target.value)}/></label>
        <label><input type="checkbox" checked={only} onChange={e=>requests(e.target.checked)}/> Requests</label>
      </div>
    </section>
    <Signals rows={visible}/>
    <section><h2>{visible.length} matching entries</h2>
      {visible.slice(0,limit).map(r=><article key={r.id}>
        <small>{r.day} · {r.source} · {r.sentiment} {r.rating?'· '+r.rating+'/5':''} · {r.tags.join(', ')} {r.request?' · Request':''}</small>
        <p>{r.text}</p><div className="row"><Link url={r.url}/><button onClick={()=>plan(r)}>Plan from this feedback</button></div>
      </article>)}
      {visible.length>limit&&<button onClick={()=>more(limit+40)}>Show more</button>}
    </section>
  </>
}

function Profile({item={},kind,save}){
  return <form key={item.title} onSubmit={e=>{
    e.preventDefault(); const v=fields(e.currentTarget)
    save('item',{...v,url:v.url||null,kind},kind==='rival'?e.currentTarget:null)
  }}>
    <input name="title" required maxLength={160} defaultValue={item.title} placeholder="Product name"/>
    <input type="url" name="url" required={kind==='rival'} defaultValue={item.url||''} placeholder="Public evidence URL"/>
    <input name="price" defaultValue={item.price} placeholder="Price and billing cycle" maxLength={160}/>
    <input name="audience" defaultValue={item.audience} placeholder="Target customer" maxLength={300}/>
    <textarea name="features" defaultValue={item.features} placeholder="Features separated by commas" maxLength={1500}/>
    <textarea name="notes" defaultValue={item.notes} placeholder="Positioning, technology and evidence" maxLength={3000}/>
    {['strengths','weaknesses','opportunities','threats'].map(k=><label className="capitalize" key={k}>{k}
      <input name={k} defaultValue={item[k]} maxLength={600}/></label>)}
    <button className="primary">{kind==='rival'?'Save competitor':'Update profile'}</button>
  </form>
}

function Comparison({profile,rivals,save,print}){
  const [edit,pick]=useState(null)
  return <>
    {!print && <section><h2>Competitor research</h2>
      <p>Capture published evidence. Saving an existing name updates the comparison.</p>
      <Profile item={edit||{}} kind="rival" save={save}/>{edit&&<button onClick={()=>pick(null)}>New competitor</button>}
    </section>}
    <section><h2>Feature and pricing comparison</h2>
      <p>Gaps are exact, case-insensitive differences from your recorded feature list. Verify equivalent names before prioritizing.</p>
      <div className="table"><table><thead><tr><th>Product</th><th>Price</th><th>Audience</th><th>Features</th><th>Potential gaps</th></tr></thead>
        <tbody>{[profile,...rivals].map((r,i)=><tr key={i}><td>{r.title}<small>{r.changed?.slice(0,10)}</small><Link url={r.url}/></td>
          <td>{r.price||'Unknown'}</td><td>{r.audience}</td><td>{r.features||'Not recorded'}</td>
          <td>{i&&profile.features&&r.features?gaps(profile.features,r.features).join(', ')||'None listed':'—'}</td></tr>)}</tbody>
      </table></div>
      {[profile,...rivals].map((r,i)=><article key={i}><b>{r.title}</b><p>{r.notes}</p>
        {['strengths','weaknesses','opportunities','threats'].map(k=>r[k]?<p key={k}><span className="capitalize">{k}</span> · {r[k]}</p>:null)}
        {i>0&&!print?<button onClick={()=>{pick(r);window.scrollTo(0,0)}}>Edit comparison</button>:null}
      </article>)}
    </section>
  </>
}

function Performance({items,journey,save,print}){
  const [metric,pick]=useState('')
  const names=[...new Set(items.map(i=>i.title))]
  const chosen=names.includes(metric)?metric:names[0]
  const series=items.filter(i=>i.title===chosen).sort((a,b)=>a.day.localeCompare(b.day))
  const j=journey
  return <>
    {!print&&<section><h2>Record a KPI</h2>
      <p>Use a consistent unit for each metric. A matching name and date replaces that observation.</p>
      <form onSubmit={e=>{e.preventDefault();const v=fields(e.currentTarget);pick(v.title);save('item',{...v,kind:'kpi'})}}>
        <input name="title" required placeholder="Metric name"/><input type="date" name="day" required defaultValue={today()}/>
        <input type="number" step="any" required name="value" placeholder="Actual"/>
        <select name="direction" aria-label="Target direction"><option>At least</option><option>At most</option></select>
        <input type="number" step="any" name="target" required placeholder="Target"/>
        <input name="unit" placeholder="Unit" maxLength={32}/><button className="primary">Record KPI</button>
      </form>
    </section>}
    {!!names.length && <><div className="grid">{names.map(name=>{
      const last=items.filter(x=>x.title===name).sort((a,b)=>b.day.localeCompare(a.day))[0]
      const ok=last.direction==='At least'?last.value>=last.target:last.value<=last.target
      return <Card key={name} title={name+' · '+last.day} value={last.value+' '+last.unit} detail={(ok?'On target':'Off target')+' · '+last.direction+' '+last.target}/>
    })}</div>
    <section><select value={chosen} aria-label="KPI chart" onChange={e=>pick(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select>
      <Trend data={series} metric="value"/></section></>}
    {!print&&<section><h2>Analyze product behavior</h2>
      <p>Upload an event dashboard JSON export or an array of objects with user, event and time in Unix milliseconds. Up to 20,000 events. Use pseudonymous IDs. This replaces the saved funnel summary, not your event source.</p>
      <form onSubmit={async e=>{
        e.preventDefault();const v=fields(e.currentTarget)
        if(v.upload.size>3500000){alert('Maximum 3.5 MB');return}
        let rows
        try{rows=JSON.parse(await v.upload.text())}catch{alert('Invalid JSON');return}
        save('funnel',{rows,steps:v.steps.split(',').map(s=>s.trim())})
      }}>
        <input type="file" accept=".json" required name="upload"/>
        <input required name="steps" placeholder="Steps" defaultValue="Visit,Sign up,Purchase"/>
        <button>Analyze funnel</button>
      </form><a href="/events" target="_blank" rel="noreferrer">Open event explorer, replay and heatmaps ↗</a>
    </section>}
    {j&&<section><h2>Journey · {new Date(j.start).toISOString().slice(0,10)} – {new Date(j.end).toISOString().slice(0,10)}</h2>
      <p>{j.visitors} visitors · {j.sessions} sessions · {j.events} events · {pct(j.counts.at(-1),j.counts[0])} completed funnel</p>
      {j.steps.map((s,i)=><div key={i}>{s} · {j.counts[i]} visitors {i>0?' · '+(j.counts[i-1]-j.counts[i])+' dropped off':''}<progress max={j.counts[0]||1} value={j.counts[i]}/></div>)}
      <p>Week 1 retention · {pct(j.returned,j.eligible)} ({j.returned} of {j.eligible}). Returned on days 7–13 after first observed activity, with 14 days of observation.</p>
      {j.pages.map(([p,n])=><p key={p}>{p} · {n} page views</p>)}
    </section>}
  </>
}

function Roadmap({items,decisions,rows,save,draft,edit,print}){
  return <>
    {!print&&<section><h2>Prioritize an opportunity</h2>
      <p>RICE = reach × impact × confidence fraction ÷ effort in person-months. Use the same reach window for all initiatives.</p>
      {draft?.evidence && <p>Linked feedback · {rows.find(r=>r.id===draft.evidence)?.text}</p>}
      <form key={draft?.title||'new'} onSubmit={e=>{e.preventDefault();save('item',{...fields(e.currentTarget),kind:'initiative',evidence:draft?.evidence||''},e.currentTarget)}}>
        <input required name="title" maxLength={160} placeholder="Opportunity" defaultValue={draft?.title}/>
        <input name="owner" placeholder="Owner" maxLength={100} defaultValue={draft?.owner}/>
        <select name="status" defaultValue={draft?.status||'Next'}>{['Now','Next','Later','Delivered'].map(n=><option key={n}>{n}</option>)}</select>
        {[['reach','Reach',100,0,1000000000],['impact','Impact (0–3)',1,0,3],['confidence','Confidence %',80,0,100],['effort','Effort',1,0.01,100000]].map(([k,name,v,min,max])=>
          <label key={k}>{name}<input required type="number" step={k==='reach'?1:0.01} name={k} min={min} max={max} defaultValue={draft?.[k]??v}/></label>)}
        <textarea name="notes" maxLength={3000} placeholder="Expected outcome and supporting evidence" defaultValue={draft?.notes}/>
        <button className="primary">Save opportunity</button><button type="button" onClick={()=>edit(null)}>Clear link</button>
      </form>
    </section>}
    <section><h2>Roadmap · ranked by RICE</h2>
      {!items.length&&<p>No initiatives yet.</p>}
      {items.map(i=><article key={i.title}><div className="row"><b>{i.status} · {i.title}</b><b>{score(rice(i))} RICE</b></div>
        <p>{i.owner}　{ i.notes }</p>
        {i.evidence&&<blockquote>{rows.find(r=>r.id===i.evidence)?.text||'Evidence outside current selection'}</blockquote>}
        {!print&&<button onClick={()=>{edit(i);window.scrollTo(0,0)}}>Edit priority</button>}</article>)}
    </section>
    <section><h2>Decision log</h2>
      {!print&&<form onSubmit={e=>{e.preventDefault();save('item',{...fields(e.currentTarget),kind:'decision'},e.currentTarget)}}>
        <input required name="title" placeholder="Decision"/><input name="owner" placeholder="Decision owner"/>
        <textarea required name="notes" maxLength={3000} placeholder="Evidence, alternatives and rationale"/><button>Log decision</button></form>}
      {decisions.map((d,i)=><article key={i}><b>{d.title}</b><small>{d.changed.slice(0,10)} · {d.owner}</small><p>{d.notes}</p></article>)}
    </section>
  </>
}

export default function Product({api,project,admin,viewer}){
  const [tab,open]=useState(0)
  const [data,set]=useState(null)
  const [busy,wait]=useState(false)
  const [notice,say]=useState('')
  const [query,search]=useState('')
  const [theme,filter]=useState('')
  const [draft,edit]=useState(null)
  async function save(path,body,form){
    if(busy)return
    wait(true);say('')
    try{
      const result=path?await api(path,body):null
      set(await api('product'))
      if(result){
        say('Saved '+result.saved+(result.duplicates?' · '+result.duplicates+' duplicates skipped':''))
        form?.reset()
        if(body.kind==='initiative')edit(null)
      }
    }catch(e){say(e.message)}finally{wait(false)}
  }
  useEffect(()=>{save()},[])
  if(!data)return <section role="status">{busy?'Loading product…':notice} <button disabled={busy} onClick={()=>save()}>Retry</button></section>
  const list=kind=>data.records.filter(x=>x.kind===kind).map(x=>({...x.details,changed:x.changed,id:x.title}))
  const profile=list('profile')[0]||{title:project.split('/')[1]}
  const rows=list('feedback').map(classify).sort((a,b)=>b.day.localeCompare(a.day))
  const rivals=[...list('rival'),...list('competitor')]
  const initiatives=list('initiative').sort((a,b)=>rice(b)-rice(a))
  const print=tab===6
  const common={save,print:print||viewer}
  const groups=insights(rows).groups
  return <div className="pi">
    <div className="row"><h1>{profile.title}</h1><Link url={profile.url}/><button disabled={busy} onClick={()=>save()}>Refresh</button></div>
    <nav>{tabs.map((name,i)=><button key={i} aria-current={tab===i?'page':undefined} onClick={()=>{say('');open(i)}}>{name}</button>)}</nav>
    <p role="status" className="screen">{busy?'Working…':notice}</p>
    {data.truncated&&<p className="danger">Limited to the newest 5,000 records. Counts are partial.</p>}
    {viewer&&<p>Read-only workspace access</p>}
    {tab===0&&!viewer&&<section><div className="row">
      <h2>Product brief</h2><button className="primary" onClick={()=>open(1)}>Find public feedback ↗</button></div>
      <p>{profile.notes||'Record your target audience and features, then collect feedback and compare alternatives.'}</p>
      <details><summary>Edit profile and SWOT</summary><Profile item={profile} kind="profile" save={save}/></details>
    </section>}
    {print&&<div className="row"><p>Research report · {today()} · All loaded feedback</p><button onClick={()=>window.print()}>Print or save PDF</button></div>}
    {(tab===0||print)&&<>
      <Signals rows={rows} filter={print||viewer?null:t=>{filter(t);search('');open(2)}}/>
      <section><h2>Evidence for review</h2>
        <p>{groups[0]?.pain?groups[0].label+' has the most negative mentions ('+groups[0].pain+').':'No negative theme identified.'} {initiatives.length?'Highest RICE score: '+initiatives[0].title+' ('+score(rice(initiatives[0]))+').':''}</p>
        <p>Sources · {[...new Set(rows.map(r=>r.source))].join(', ')||'None'}. Feedback is a selected sample. Counts represent entries, not unique customers.</p>
        {rows.filter(r=>r.request||r.sentiment==='Negative').slice(0,5).map(r=><article key={r.id}><small>{r.day} · {r.source}</small><p>{r.text}</p><Link url={r.url}/></article>)}
      </section>
      <section><h2>Market findings</h2>{list('research').map(r=><p key={r.id}><Link url={r.url}>{r.title}</Link> · {r.notes}</p>)}
        <button onClick={()=>history.pushState(null,'','/intelligence/analytics')}>Open market research</button>
      </section>
    </>}
    {viewer&&tab===1&&<section>Discovery requires editor access.</section>}
    {tab===1&&!viewer&&<Discover profile={profile} api={api} save={save}/>}
    {viewer&&tab===2&&<section>{rows.map(r=><article key={r.id}><small>{r.source} · {r.day} · {r.sentiment}</small><p>{r.text}</p><Link url={r.url}/></article>)}</section>}
    {tab===2&&!viewer&&<Inbox rows={rows} save={save} admin={admin} survey={list('survey-link')[0]} query={query} search={search} theme={theme} filter={filter}
       plan={row=>{edit({title:'Improve '+row.tags[0]+' · '+row.id.slice(0,6),evidence:row.id});open(5);window.scrollTo(0,0)}}/>}
    {(tab===3||print)&&<Comparison {...common} profile={profile} rivals={rivals}/>}
    {(tab===4||print)&&<Performance {...common} items={list('kpi')} journey={list('journey')[0]}/>}
    {(tab===5||print)&&<Roadmap {...common} rows={rows} items={initiatives} decisions={list('decision')} draft={draft} edit={edit}/>}
  </div>
}
