// Start only after consent. The host application supplies its own trusted transport.
export function startRecording({send, page}) {
  if (typeof send !== 'function' || typeof page !== 'string' ||
      !/^[a-z0-9/_-]{1,80}$/i.test(page)) throw Error('Provide send and a sanitized page label')
  const emit = event => send({ event, time: Date.now() })
  emit('Page: '+page)
  function click(e) {
    if (!e.isTrusted || e.detail===0 || e.target.closest?.('input,textarea,select,[contenteditable],[data-private]')) return
    const percent = (value,size)=>Math.max(0,Math.min(100,Math.round(value*100/size)))
    emit('Click: '+percent(e.clientX,window.innerWidth)+','+percent(e.clientY,window.innerHeight))
  }
  window.addEventListener('click',click,true)
  return ()=>window.removeEventListener('click',click,true)
}
