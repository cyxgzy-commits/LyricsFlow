import test from 'node:test'
import assert from 'node:assert/strict'
import {cardHistory,priorTurns,threadId} from '../public/chat.js'
import {buildTutorRequest} from '../insea.js'
import {openStore} from '../sync-store.js'

const card={lang:'ja',word:{text:'空'},songId:'a'}
const other={...card,word:{text:'見る'}}
const turn=(word,question,answer)=>({word,question,answer,lineNumber:4,sentence:'空を見る'})
const legacy=[turn('空','怎么读？','そら'),turn('見る','动词类型？','二类'),turn('空','这里是什么意思？','天空')]

test('card history separates displayed forms and languages and follows the same term across songs',()=>{
 assert.notEqual(threadId(card),threadId(other))
 assert.notEqual(threadId(card),threadId({...card,lang:'en'}))
 assert.notEqual(threadId(other),threadId({...other,word:{text:'見た',base:'見る'}}))
 assert.equal(threadId(card),threadId({...card,songId:'b',i:10}))
})
test('copying a mixed song chat is non-destructive and idempotent after sync',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 const initial=cardHistory(card,[],legacy)
 assert.deepEqual(initial.map(h=>h.answer),['そら','天空'])
 const key=threadId(card)
 const changes=[{type:'chat',key,value:initial,base:0,seed:true}]
 db.exchange({changes})
 const saved=db.exchange({changes}).rows.find(r=>r.key===key).value
 assert.deepEqual(cardHistory(card,saved,legacy),initial)
 assert.deepEqual(cardHistory(other,[],legacy).map(h=>h.question),['动词类型？'])
 assert.equal(legacy.length,3)
 assert.ok(!legacy[0].id)
})
test('concurrent retries keep one successful copy without merging separate questions',()=>{
 const first={...legacy[0],id:'1'}
 const second={...first,id:'2'}
 const failed={...first,answer:'',error:'timeout'}
 assert.deepEqual(cardHistory(card,[failed,first,second,failed]),[first,second])
})
test('a targeted follow-up includes just the selected chain, even after a later question',()=>{
 const original=cardHistory(card,[],legacy)
 const follow={...turn('空','还有别的读音吗？','から'),id:'f',parentId:original[0].id}
 const history=original.concat(follow,{...turn('空','无关的问题','另一个回答'),id:'other'})
 const prior=priorTurns(history,'f')
 assert.deepEqual(prior.map(h=>h.question),[legacy[0].question,follow.question])
 assert.deepEqual(priorTurns(history,'missing'),[])
 assert.equal(priorTurns(history).length,4)
 assert.deepEqual(priorTurns(history,original[1].id),[legacy[2]])
})
test('InSea request omits unrelated questions from older song-based clients',()=>{
 const payload=buildTutorRequest({lang:'ja',question:'解释一下',context:{text:'空',sentence:'空を見る'},history:legacy})
 assert.ok(payload.context.includes('怎么读？'))
 assert.ok(!payload.context.includes('动词类型？'))
 assert.ok(!payload.context.includes('本曲此前'))
})
