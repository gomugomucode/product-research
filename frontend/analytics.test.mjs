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
