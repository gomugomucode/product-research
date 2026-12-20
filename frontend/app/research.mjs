const lexicon={
  Positive:'love loved amazing excellent good great helpful fast easy intuitive reliable affordable useful happy smooth recommend beautiful simple best perfect convenient like'.split(' '),
  Negative:'hate hated awful terrible bad slow broken confusing expensive overpriced bug bugs crash crashes crashed frustrating frustrated difficult unreliable disappointed poor worst annoying laggy useless missing hard confusingly failed fails failure'.split(' ')
}
const themes={
  Performance:/\b(slow|speed|lag\w*|fast|loading|latency|performance)\b/i,
  Reliability:/\b(crash\w*|bug\w*|broken|fail\w*|unreliable|freeze\w*)\b/i,
  Pricing:/\b(expensive|pricing|price|cost|affordable|subscription|billing|overpriced)\b/i,
  Usability:/\b(confusing|onboarding|navigation|intuitive|hard|easy|usability|interface|design)\b/i,
  Integrations:/\b(integrat\w*|sync|api|export|import|webhook\w*)\b/i,
  Support:/\b(support|response|helpdesk|service)\b/i,
  Access:/\b(login|log in|password|privacy|security|account)\b/i
}
export function classify(item){
  const words=item.text.toLowerCase().match(/[a-z']+/g)||[]
  let score=0
  words.forEach((word,i)=>{
    const sign=lexicon.Positive.includes(word)?1:lexicon.Negative.includes(word)?-1:0
    const neg=words.slice(Math.max(0,i-2),i).some(w=>['not','never','no',"isn't","don't","wasn't"].includes(w))
    score+=neg?-sign:sign
  })
  let sentiment=score>0?'Positive':score<0?'Negative':'Neutral'
  if(item.rating)sentiment=item.rating>=4?'Positive':item.rating<=2?'Negative':'Neutral'
  if(item.sentiment && item.sentiment!=='Auto')sentiment=item.sentiment
  const tags=item.theme?[item.theme]:Object.keys(themes).filter(k=>themes[k].test(item.text))
  const request=/\b(wish|please|would like|could you|missing|needs? (an?|to)|feature request|should add|can you add|would love)\b/i.test(item.text)
  return {...item,sentiment,tags:tags.length?tags:['Other'],request}
}

export function insights(rows){
  const groups=new Map(), terms=new Map(), sources=new Set()
  const counts={Positive:0,Neutral:0,Negative:0}
  for(const row of rows){
    counts[row.sentiment]++
    sources.add(row.source)
    for(const label of row.tags){
      const g=groups.get(label)||{label,count:0,pain:0,requests:0}
      g.count++
      if(row.sentiment==='Negative')g.pain++
      if(row.request)g.requests++
      groups.set(label,g)
    }
    for(const w of new Set(row.text.toLowerCase().match(/[a-z]{4,}/g)||[])){
      if(!'this that with from have been would please they your when there their very into about just more what could should need like want'.split(' ').includes(w))
        terms.set(w,(terms.get(w)||0)+1)
    }
  }
  return {counts,sources:sources.size,groups:[...groups.values()].sort((a,b)=>b.pain-a.pain||b.count-a.count),
    terms:[...terms].sort((a,b)=>b[1]-a[1]).slice(0,12)}
}
export function rice(i){return i.reach*i.impact*i.confidence/100/i.effort}
export function gaps(own='',other=''){
  const set=new Set(own.toLowerCase().split(',').map(v=>v.trim()))
  return other.split(',').map(v=>v.trim()).filter(v=>v&&!set.has(v.toLowerCase()))
}
