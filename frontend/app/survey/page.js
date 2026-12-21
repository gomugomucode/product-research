'use client'
import {useEffect,useState} from 'react'
export default function Survey(){
  const [question,set]=useState('')
  const [state,say]=useState('Loading…')
  const [pending,wait]=useState(false)
  const send=(action,data={})=>fetch('/api/bi/response/'+action,{
    method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,token:location.hash.slice(1)})
  })
  useEffect(()=>{
    send('question').then(async r=>{
      if(!r.ok)throw Error()
      set((await r.json()).question);say('')
    }).catch(()=>say('This survey link is unavailable.'))
  },[])
  return <main className="bi"><section className="mx-auto max-w-xl">
    <small>Product feedback</small><h1>{question}</h1><p role="status">{state}</p>
    {question && <form onSubmit={async e=>{
      e.preventDefault();wait(true)
      const data=Object.fromEntries(new FormData(e.currentTarget))
      try{
        const r=await send('submit',data)
        if(!r.ok)throw Error()
        set('');say('Thank you. Your response has been recorded.')
      }catch{say('Could not submit. Check the link or try later.')}finally{wait(false)}
    }}>
      <label>Rating<select name="rating" required defaultValue=""><option disabled value="">Choose 1–5</option>
        {[1,2,3,4,5].map(v=><option key={v}>{v}</option>)}</select></label>
      <textarea name="text" required maxLength={1200} aria-label="Your feedback" placeholder="What worked? What could be better?"/>
      <small>Your response goes to the product team. Leave out personal and sensitive information.</small>
      <button disabled={pending} className="primary">Submit feedback</button>
    </form>}
  </section></main>
}
