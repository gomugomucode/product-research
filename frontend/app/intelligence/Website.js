'use client'
import {useState,useEffect} from 'react'
import Trend from './Trend'
import {period,growth} from './periods.mjs'

const tabs=['Overview','Traffic Trends','User Behavior','Search Performance','Market Research']
const ga=['active_users','sessions','page_views','conversions','engagement_rate','seconds_per_session']
const search=['clicks','impressions','ctr','position']
const labels={active_users:'Active users',page_views:'Page views',engagement_rate:'Engagement %',seconds_per_session:'Engaged seconds / session',ctr:'CTR %',position:'Avg. position',conversions:'Key events'}
const label=k=>labels[k]||k[0].toUpperCase()+k.slice(1)
const fmt=v=>v==null?'—':Number(v).toLocaleString('en-US',{maximumFractionDigits:2})
const time=t=>new Date(t).toLocaleString()
const dates=r=>'start='+r.start+'&end='+r.end
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kathmandu'})

function Grid({rows,columns}){
  if(!rows?.length)return <p>No reported rows in this period.</p>
  return <div className="table"><table>
    <thead><tr>{columns.map(c=><th key={c}>{label(c)}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}>{columns.map(c=>
      <td key={c}>{['day','label','coverage'].includes(c)?r[c]:fmt(r[c])}</td>)}</tr>)}</tbody>
  </table></div>
}

export default function Website({api}){
  const [tab,open]=useState(0)
  const [preset,choose]=useState('7')
  const [custom,setCustom]=useState(period('7',today()))
  const [group,setGroup]=useState('day')
  const [compare,toggle]=useState(true)
  const [metric,select]=useState('sessions')
  const [dim,detail]=useState('channel')
  const [notes,setNotes]=useState(null)
  const [data,setData]=useState(null)
  const [extra,setExtra]=useState(null)
  const [problem,error]=useState('')
  const [reload,retry]=useState(0)
  const range=period(preset,today(),custom)
  const source=tab===3?'search':'ga4'
  const metrics=tab===3?search:ga
  const key=metrics.includes(metric)?metric:metrics[0]
  const span=range?dates(range):''
  const previous=range?dates(range.previous):''
  const configured=notes?.sources.includes(source)
  useEffect(()=>{
    let active=true
    setNotes(null);error('')
    if(span)api('web-notes?'+span).then(v=>{if(active)setNotes(v)}).catch(e=>{if(active)error(e.message)})
    return ()=>{active=false}
  },[span,reload])
  useEffect(()=>{
    let active=true
    setData(null);setExtra(null)
    if(!span||!configured||tab===4)return
    error('')
    const get=(s,dimension='summary')=>api('web?'+s+'&source='+source+'&group='+group+'&detail='+dimension)
    Promise.all([get(span),compare?get(previous).catch(()=>null):null])
      .then(([current,prior])=>{if(active)setData({current,prior})})
      .catch(e=>{if(active)error(e.message)})
    if([0,2,3].includes(tab))get(span,tab===0?'live':dim)
      .then(r=>{if(active)setExtra(r)}).catch(e=>{if(active)setExtra({warning:e.message})})
    return ()=>{active=false}
  },[span,previous,group,configured,compare,source,tab,dim,reload])
  const current=data?.current,prior=data?.prior
  const dimensions=tab===3?['query','page','country','device']:['channel','device','browser','country','city','page']
  return <div className="website">
    <h2>Website Analytics & Market Trends</h2>
    <nav>{tabs.map((t,i)=><button key={t} aria-current={i===tab?'page':undefined} onClick={()=>{
      open(i);detail(i===3?'query':'channel');select(i===3?'clicks':'sessions');error('')
    }}>{t}</button>)}</nav>
    <div className="row filters">
      <select aria-label="Date preset" value={preset} onChange={e=>{choose(e.target.value);if(e.target.value==='month')setGroup('month')}}>
        {Object.entries({'today':'Today','yesterday':'Yesterday',7:'Last 7 complete days',30:'Last 30 complete days',90:'Last 90 complete days',month:'Last calendar month',custom:'Custom dates'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
      {preset==='custom' && ['start','end'].map(k=><label key={k}>{k} <input type="date" max={today()} value={custom[k]} onChange={e=>setCustom({...custom,[k]:e.target.value})}/></label>)}
      {tab!==4 && <><select aria-label="Grouping" value={group} onChange={e=>setGroup(e.target.value)}>
        <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select>
        <label><input type="checkbox" checked={compare} onChange={e=>toggle(e.target.checked)}/> Compare previous period</label></>}
    </div>
    {!range?<p role="alert">Choose a valid range of 1 to 366 days.</p>:<>
      <p>{range.start} – {range.end}{compare&&tab!==4?' vs '+range.previous.start+' – '+range.previous.end:''} · Nepal date presets</p>
      {problem && <p role="alert" className="danger">{problem} <button onClick={()=>retry(reload+1)}>Retry</button></p>}
      {!notes&&!problem && <p>Loading source status…</p>}
      {tab!==4 && notes && !configured && <section>
        <h2>Connect {source==='ga4'?'Google Analytics 4':'Search Console'}</h2>
        <p>Ask your administrator to configure this project in BI_SOURCES and grant the service account read access. No sample metrics are included.</p>
      </section>}
      {configured && tab!==4 && !current && !problem && <p>Loading provider reports…</p>}
      {current && configured && tab!==4 && <>
        <p>Report fetched {time(current.synced)} · Last saved import {current.last_import?time(current.last_import):"none"} · Recent dates can change. Weekly buckets start Monday.</p>
        {[...current.warnings,...(prior?.warnings||[])].map((w,i)=><p key={i} className="danger">{w}</p>)}
        {!!current.missing && <p className="danger">{current.missing} days have no reported data. Gaps are not zero.</p>}
        {compare && (!prior||prior.missing>0) && <p className="danger">Prior period is unavailable or incomplete.</p>}
        <div className="grid">{metrics.map(k=><section key={k}>{label(k)}<strong>{fmt(current.totals[k])}</strong>
          {compare && <small>Previous {fmt(prior?.totals[k])} · {growth(current.totals[k],prior?.totals[k])}</small>}</section>)}</div>
        {current.alerts.map(a=><p className="danger" key={a}>{a}</p>)}
        {tab===0 && <section><h2>Real-time active users</h2>
          <strong>{fmt(extra?.rows?.[0]?.active_users)}</strong>
          <p>{extra?.warning || (extra?.synced?'Checked '+time(extra.synced):'Checking…')}</p>
          <button onClick={()=>retry(reload+1)}>Refresh · 60 second cache</button></section>}
        <section><div className="row"><h2>{label(key)}</h2>
          <select aria-label="Chart metric" value={key} onChange={e=>select(e.target.value)}>{metrics.map(m=><option key={m} value={m}>{label(m)}</option>)}</select></div>
          <Trend data={current.series} metric={key}/>
          <Grid rows={current.series} columns={['day','coverage',...metrics]}/></section>
        {[2,3].includes(tab) && <section>
          <select aria-label="Breakdown" value={dim} onChange={e=>detail(e.target.value)}>
            {dimensions.map(d=><option key={d} value={d}>{label(d)}</option>)}</select>
          <p>Top 50 by {tab===3?'clicks':dim==='page'?'views':'sessions'}. {extra?.warning}</p>
          <Grid rows={extra?.rows} columns={['label',...(tab===3?search:ga.slice(0,4))]}/>
          {dim==='query' && extra?.rows?.filter(r=>r.impressions>=1000&&r.ctr<2).map(r=>
            <p key={r.label}>Review “{r.label}” · {fmt(r.impressions)} impressions and {fmt(r.ctr)}% CTR</p>)}
        </section>}
      </>}
      {tab===2 && notes && <section><h2>Clarity · daily snapshots</h2>
        {!notes.clarity_enabled && <p>Configure CLARITY_TOKENS on the API and worker to collect 24-hour snapshots.</p>}
        {notes.clarity_enabled&&!notes.clarity.length && <p>No snapshots for these dates.</p>}
        {notes.clarity.map(row=><details key={row.first_day}><summary>{time(row.synced_at)}</summary>
          {row.payload.map(m=><div key={m.label}><b>{m.label}</b><pre>{JSON.stringify(m.metrics,null,2)}</pre></div>)}</details>)}
        <a href="/events">Open separate event dashboard and session replay</a></section>}
      {tab===4 && notes && <Research api={api} range={range} notes={notes} refresh={()=>retry(reload+1)}/>}
    </>}
  </div>
}

function Research({api,range,notes,refresh}){
  const [terms,setTerms]=useState('')
  const [country,geo]=useState('NP')
  const [category,cat]=useState('0')
  const [error,say]=useState('')
  const [busy,wait]=useState(false)
  const words=terms.split(',').map(s=>s.trim()).filter(Boolean)
  const url='https://trends.google.com/trends/explore?'+new URLSearchParams({
    q:words.join(','),geo:country,cat:category,date:range.start+' '+range.end
  })
  const valid=words.length>=1&&words.length<=5&&/^[A-Z]{2}$/.test(country)
  return <section><h2>Google Trends research</h2>
    <p>Compare up to five comma-separated terms. Interest is relative, not search volume. Review related topics and rising searches on Google Trends, then record the evidence here.</p>
    <form onSubmit={async e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      wait(true)
      try{
        await api('records',{kind:'research',title:data.get('title'),url,
          notes:words.join(', ')+' · '+country+' · '+range.start+' – '+range.end+' · '+data.get('notes')})
        refresh()
      }catch(err){say(err.message)}finally{wait(false)}
    }}>
      <input aria-label="Search terms" required maxLength={230} placeholder="Web design, Digital marketing" value={terms} onChange={e=>setTerms(e.target.value)}/>
      <label>Country code <input required size="3" maxLength={2} value={country} onChange={e=>geo(e.target.value.toUpperCase())}/></label>
      <label>Category <select value={category} onChange={e=>cat(e.target.value)}>
        <option value="0">All categories</option><option value="5">Computers & electronics</option>
        <option value="12">Business & industrial</option><option value="18">Shopping</option></select></label>
      {valid && <a target="_blank" rel="noreferrer" href={url}>Compare on Google Trends ↗</a>}
      <input required name="title" placeholder="Finding title" maxLength={120}/>
      <textarea required name="notes" maxLength={1150} placeholder="Rising terms, related topics, seasonal changes and next steps"/>
      <button className="primary" disabled={!valid||busy}>Save finding</button>
    </form>
    <p>{error || 'Reusing a finding title updates it. All saved project findings appear below.'}</p>
    <button onClick={()=>window.print()}>Print research report</button>
    {notes.records.map(r=><article key={r.kind+r.title}>
      <small>{time(r.changed)} · {r.kind}</small><h3>{r.title}</h3>
      <p>{r.details.price} {r.details.notes}</p>
      <a target="_blank" rel="noreferrer" href={r.details.url}>Open source</a></article>)}
  </section>
}
