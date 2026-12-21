'use client'
import {useState} from 'react'

export default function Team({token,projects,api}){
  const [members,setMembers]=useState([])
  const [link,show]=useState('')
  const [notice,say]=useState('')
  const [busy,wait]=useState(false)
  async function refresh(path,body){
    wait(true);say('')
    if(path)show('')
    try{
      if(path){
        const result=await api(token,'account/'+path,body)
        if(result.invitation)show(location.origin+'/#invite='+result.invitation)
      }
      setMembers(await api(token,'account/members'))
    }catch(e){say(e.message)}finally{wait(false)}
  }
  return <details className="screen" onToggle={e=>{
    if(e.currentTarget.open)refresh()
    else show('')
  }}>
    <summary>Manage workspace members</summary>
    <p>Editors can update product research. Viewers can read it. Financial reports, integrations and access settings remain owner-only.</p>
    <form onSubmit={e=>{
      e.preventDefault()
      const data=Object.fromEntries(new FormData(e.currentTarget))
      refresh('invite',{...data,project:data.project||null})
    }}>
      <label>Username<input name="username" required pattern={"[a-z0-9][a-z0-9_\\-]{0,47}"} title="Lowercase letters, numbers, hyphens or underscores"/></label>
      <label>Role<select name="role"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>
      <label>Access<select name="project"><option value="">All workspace projects</option>
        {projects.map(p=><option key={p.slug}>{p.slug}</option>)}</select></label>
      <button disabled={busy} className="primary">Create invitation</button>
    </form>
    {link&&<section>
      <p>Share privately with the intended recipient. This one-time link expires in 24 hours and is hidden when you close this panel.</p>
      <input readOnly aria-label="Invitation link" value={link} style={{width:'100%'}} onFocus={e=>e.target.select()}/>
      <button onClick={()=>show('')}>Hide link</button>
    </section>}
    <p role="status">{notice}</p>
    {members.map(m=><article className="row" key={m.id}>
      <b>{m.username}</b><span>{m.role} · {m.project||'All projects'} · {m.state}</span>
      {m.role!=='owner'&&<div>{['reset','disable'].map(action=>
        <button key={action} disabled={busy||(action==='disable'&&m.state==='Disabled')} onClick={()=>{
          if(confirm('Revoke current credentials for '+m.username+' and '+(action==='reset'?'issue a new invitation?':'disable access?')))refresh('members/'+m.id+'/'+action,{})
        }}>{action==='reset'?'Reset access':'Disable'}</button>)}</div>}
    </article>)}
  </details>
}
