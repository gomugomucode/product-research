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
