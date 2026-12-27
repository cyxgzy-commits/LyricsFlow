import test from 'node:test'
import assert from 'node:assert/strict'
import {buildGrammarRequest,grammarResult,runGrammar} from '../insea.js'
import {createGrammar,grammarBatches,cachedGrammar} from '../public/grammar.js'

const payload={lyrics:'窓を開けると\n風が吹いた。\n窓を開けると'}
const analysis=[
 '难度仅供参考：N5 入门，N1 高级。',
 '第 1 句｜窓を開けると — 一打开窗',
 '- [N5]「窓を」：「を」表示动作对象。',
 '- [N4]「と」：连接下句。',
 '第 2 句｜風が吹いた。— 起风了。',
 '- [N5]「吹いた」：「吹く」的过去形。',
 '第 3 句｜窓を開けると — 再次打开窗',
 '- [N4]「と」：这里省略了后续内容。'
].join('\n')
const response=analysis=>({data:{status:'succeeded',outputs:{analysis}}})

test('31861 only receives raw lyrics at the published endpoint',async t=>{
 assert.equal(buildGrammarRequest({lyrics:'（间奏）'}),null)
 assert.equal(buildGrammarRequest({lyrics:'あ'.repeat(4001)}),null)
 assert.equal(buildGrammarRequest({lyrics:Array(13).fill('春').join('\n')}),null)
 assert.deepEqual(buildGrammarRequest({...payload,level:'N1',token:'unused'}),payload)
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   assert.equal(url,'https://ai.insea.io/api/workflows/31861/run')
   assert.deepEqual(JSON.parse(options.body),payload)
   assert.equal(options.headers.Authorization,'Bearer test')
   return Response.json(response(analysis))
 })
 const {lines}=await runGrammar('test',payload)
 assert.deepEqual(lines.map(l=>l.meaning),['一打开窗','起风了。','再次打开窗'])
 assert.deepEqual(lines[0].points.map(p=>p.level),['N5','N4'])
 assert.match(lines[2].points[0].text,/省略/)
})
test('misaligned, ungraded or failed output never shifts explanations onto the wrong line',()=>{
 const {lines}=grammarResult(response(analysis.replace('風が吹いた','雨だ')),payload)
 assert.equal(lines[1],null)
 assert.ok(lines[2].meaning)
 assert.ok(grammarResult(response('无等级的回答'),payload).error)
 assert.ok(grammarResult({data:{status:'failed',error:'private'}},payload).error)
})
test('batch boundaries include neighbors and omit English and interludes',()=>{
 const source=['English only','（间奏）',...Array.from({length:19},(_,i)=>'日文'+i)]
 const batches=grammarBatches(source,[])
 assert.deepEqual(batches.flatMap(b=>b.core),Array.from({length:19},(_,i)=>i+2))
 assert.deepEqual(batches[1].input,[9,10,11,12,13,14,15,16,17,18])
 for(const b of batches)assert.ok(buildGrammarRequest(b))
})
test('opening again reuses in-flight and persisted analyses, retries only missing lines',async()=>{
 const song={id:'t',lang:'ja',lines:payload.lyrics.split('\n').map(text=>({words:[{text}]}))}
 const map=new Map(),store=async(op,row)=>{
   if(op==='put')map.set(row.id,structuredClone(row))
   else if(op==='get')return map.get(row)
   else map.delete(row)
 }
 let count=0,finish
 const ready=()=>new Promise(resolve=>{finish=resolve})
 const service=()=>createGrammar({store,changed:s=>{if(!s.job)finish(s)},storageError:assert.fail,
   request:async lyrics=>{
     assert.equal(lyrics,payload.lyrics)
     const {lines}=grammarResult(response(analysis),payload)
     if(!count++)lines[1]=null
     return lines
   }})
 const api=service()
 let done=ready()
 const state=api.open(song,true)
 assert.equal(api.open(song,true),state)
 assert.ok((await done).error)
 done=ready()
 api.toggle(state)
 assert.equal((await done).results.filter(Boolean).length,3)
 done=ready()
 service().open(song,true)
 assert.equal((await done).results.length,3)
 assert.equal(count,2)
 assert.equal(api.open({...song,lang:'en'},true),null)
 song.lines[0].words[0].text='朝'
 assert.deepEqual(await cachedGrammar(song,store),[])
 api.forget(song.id)
 assert.equal(map.size,0)
})
