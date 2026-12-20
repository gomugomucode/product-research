import test from 'node:test'
import assert from 'node:assert/strict'
import {report,validate} from './app/analytics.mjs'
test('ordered unique steps and UTC boundary',()=>{
 const now=Date.UTC(2025,6,1)
 const rows=['B','A','A','B'].map((event,i)=>({event,user:'a',time:now-10+i}))
 rows.push({event:'A',user:'b',time:now-7*86400000})
 const result=report(validate(rows.reverse()),['A','B'],7,now)
 assert.deepEqual(result.totals,[1,1])
 assert.equal(result.users,1)
 assert.equal(result.events.length,4)
})
test('reject blank IDs',()=>assert.throws(()=>validate([{user:' ',event:'A',time:Date.now()}])))

import {breakdown} from './app/analytics.mjs'
test('page and error counts distinguish visitors from events',()=>{
  const rows = ['Page: /', 'Error: Timeout', 'Error: Timeout', 'Page: /', 'Error: ']
    .map((event,i)=>({event,user:i<3?'a':'b',time:i}))
  assert.deepEqual(breakdown(rows,'Error tracking'),[{label:'Timeout',count:2,visitors:1,last:2}])
  assert.deepEqual(breakdown(rows,'Web analytics'),[{label:'/',count:2,visitors:2,last:3}])
  assert.equal(breakdown(rows,'People')[0].count,3)
})

import {sessions,clicks,results} from './app/sessions.mjs'
test('separate visitors, idle boundary, click attribution and invalid positions',()=>{
  const rows=[
    {user:'a',event:'Page: /pricing',time:1},
    {user:'b',event:'Click: 120,1',time:2},
    {user:'a',event:'Click: 50,20',time:3},
    {user:'a',event:'Click: 0,100',time:1800003}
  ]
  assert.equal(sessions(rows).length,3)
  assert.equal(clicks(rows).pages.get('/pricing'),1)
  assert.equal(clicks(rows).pages.get('Unknown'),1)
  assert.equal(clicks(rows).points.length,2)
})
test('first assignment wins and repeat purchases count once',()=>{
  const rows=['Buy','Experiment: cart:A','Experiment: cart:B','Buy','Buy']
    .map((event,time)=>({user:'a',event,time}))
  assert.deepEqual(results(rows.reverse(),{name:'cart',value:'Buy'}),{A:[1,1],B:[0,0]})
})

import {period,growth} from './app/intelligence/periods.mjs'
test('calendar months include leap day and weekly periods do not overlap',()=>{
  assert.deepEqual(period('month','2024-03-03'),{start:'2024-02-01',end:'2024-02-29',previous:{start:'2024-01-01',end:'2024-01-31'}})
  assert.deepEqual(period('7','2026-01-01'),{start:'2025-12-25',end:'2025-12-31',previous:{start:'2025-12-18',end:'2025-12-24'}})
  assert.equal(growth(10,0),'—')
  assert.equal(growth(12,10),'+20.0%')
})

import {classify,insights,rice,gaps} from './app/research.mjs'
test('feedback signals and decision scores are deterministic',()=>{
  const a=classify({text:'Not easy. Please add export'})
  assert.equal(a.sentiment,'Negative')
  assert.equal(a.request,true)
  assert.equal(classify({text:'Bad',rating:5}).sentiment,'Positive')
  assert.equal(insights([a]).groups[0].pain,1)
  assert.deepEqual(gaps('Chat, search','Search, Video'),['Video'])
  assert.equal(rice({reach:100,confidence:80,impact:2,effort:4}),40)
})
