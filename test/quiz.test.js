import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildQuizRequest,quizResult,runQuiz} from '../insea.js'
import {gradeChoices,quizContext,quizItems,quizProgress} from '../public/quiz.js'
import {createQuizRounds,lyricsChanged} from '../public/quiz-rounds.js'
import {recordGrammar} from '../public/learning.js'
import {updateMistakes} from '../public/mistakes.js'
import {preferenceRecords,applyPreference} from '../public/sync.js'
import {openStore} from '../sync-store.js'

const song={id:'lesson',title:'练习',lang:'ja',lines:[
 {words:[{text:'読む',reading:'よむ',meaning:'读',pos:'动词'}],zh:'读',grammar:{name:'辞书形',meaning:'原形'}},
 {words:[{text:'English only'}],zh:'英语'}
]}
const payload={song_id:song.id,context:'読む（よむ）读。',...quizProgress([])}
const multi={question_id:'m',type:'multiple_choice',skill:'meaning',knowledge_id:'v.読む',knowledge_name:'词汇：読む',
 stem:'选出正确释义',options:[{id:'X',text:'读'},{id:'Y',text:'跑'},{id:'Z',text:'阅读'}]}
const single={...multi,question_id:'s',type:'single_choice',skill:'grammar',knowledge_id:'g.tai.desire',knowledge_name:'～たい'}
const quiz={song_id:song.id,status:'ok',questions:[multi,single],answer_key:[
 {question_id:'s',correct_option_ids:['X'],explanation:'表示愿望'},
 {question_id:'m',correct_option_ids:['Z','X'],explanation:'読む表示阅读。',evidence:'読む'}
]}
const output=(q=quiz)=>({data:{status:'succeeded',outputs:{quiz:q},secret:'private'}})
const normalized=quizResult(output(),payload).questions

const flush=()=>new Promise(resolve=>setImmediate(resolve))
function quizFixture(request=async()=>({questions:normalized})){
 const saved=new Map(),calls=[]
 const prefs={grammar:[],mastery:3}
 const store=async(op,key)=>{
   if(op==='put')saved.set(key.id,structuredClone(key))
   if(op==='get')return structuredClone(saved.get(key))
   if(op==='delete')saved.delete(key)
 }
 const reload=()=>createQuizRounds({store,changed(){},storageError:assert.fail,
   request(...args){calls.push(args);return request(...args)}})
 return {saved,prefs,calls,reload}
}
test('resume the same in-flight request, feedback and result, even after reopening the page',async()=>{
 const {prefs,calls,reload}=quizFixture()
 let book=reload()
 const round=book.open(song,prefs,true)
 assert.equal(book.open(song,prefs,true),round)
 await flush()
 assert.equal(calls.length,1)
 const feedback=gradeChoices(round.items[0],['2','0'])
 Object.assign(round,{feedback,score:1})
 book.save(round)
 book=reload()
 const restored=book.open(song,prefs,true)
 await flush()
 assert.deepEqual(restored.feedback,feedback)
 assert.equal(restored.score,1)
 Object.assign(restored,{index:2,feedback:null})
 book.save(restored)
 book=reload()
 const completed=book.open(song,prefs,true)
 await flush()
 assert.equal(completed.index,completed.items.length)
 assert.equal(completed.score,1)
 assert.equal(calls.length,1)
 const replay=book.open(song,prefs,true,'replay')
 assert.deepEqual(replay.items,round.items)
 assert.equal(replay.score,0)
 assert.equal(replay.index,0)
 assert.equal(calls.length,1)
 replay.index=2
 const next=book.open(song,prefs,true,'challenge')
 assert.equal(book.open(song,prefs,true),next)
 await flush()
 assert.equal(calls.length,2)
 assert.equal(next.index,0)
})
test('keep the last completed set through service failures or an empty replacement',async()=>{
 const {prefs,calls,reload}=quizFixture(async()=>{
   if(calls.length===1)return {questions:normalized}
   if(calls.length===2)throw TypeError('fetch failed')
   return {questions:[],message:'暂无新题'}
 })
 const book=reload(),round=book.open(song,prefs,true)
 await flush()
 round.index=2;round.score=2;book.save(round)
 for(const reason of [/连接/,/暂无新题/]){
   const failed=book.open(song,prefs,true,'challenge')
   await flush()
   assert.match(failed.notice,reason)
   assert.equal(failed.score,2)
   assert.equal(failed.items.length,2)
 }
 const restored=reload().open(song,prefs,true)
 await flush()
 assert.equal(restored.index,2)
 assert.equal(calls.length,3)
})
test('cache per song, filter only pending mastered points, and retain local practice',async()=>{
 const {prefs,calls,reload,saved}=quizFixture()
 const book=reload(),other={...song,id:'second'}
 const round=book.open(song,prefs,true)
 const local=book.open(other,prefs,false)
 await flush()
 assert.ok(local.items.length)
 round.feedback=gradeChoices(round.items[0],['2','0'])
 book.save(round)
 for(const q of round.items)for(let i=0;i<3;i++)recordGrammar(prefs.grammar,q,true)
 const next=reload(),resume=next.open(song,prefs,true),second=next.open(other,prefs,true)
 await flush()
 assert.equal(resume.items.length,1)
 assert.deepEqual(resume.feedback,round.feedback)
 assert.deepEqual(second.items,local.items)
 assert.equal(calls.length,1)
 next.forget(other.id)
 assert.deepEqual([...saved.keys()],[song.id])
 assert.equal(lyricsChanged(song,{...song,title:'改名'}),false)
 assert.equal(lyricsChanged(song,{...song,lines:song.lines.slice(1)}),true)
})
test('discard late replies on explicit cancellation or deletion, not on navigation',async()=>{
 const replies=[]
 const {prefs,calls,reload,saved}=quizFixture(()=>new Promise(ok=>replies.push(ok)))
 const book=reload(),other={...song,id:'other'}
 const first=book.open(song,prefs,true)
 book.open(other,prefs,true)
 await flush()
 assert.equal(book.open(song,prefs,true),first)
 assert.equal(calls.length,2)
 assert.equal(calls[0][2].aborted,false)
 const fallback=book.open(song,prefs,true,'local')
 book.forget(other.id)
 assert.ok(calls.every(call=>call[2].aborted))
 for(const finish of replies)finish({questions:normalized})
 await flush()
 assert.deepEqual(saved.get(song.id).items,fallback.items)
 assert.equal(saved.has(other.id),false)
})

test('31860 receives an explicit threshold, counts and higher-priority exclusions only',()=>{
 const input={...payload,progress:[{knowledge_id:'v.読む',correct_count:3,other:'skip'},{knowledge_id:'p.本を読む',correct_count:1}],
   mastered_ids:['g.tai.desire'],other:'private'}
 const result=buildQuizRequest(input)
 assert.equal(result.mastery_threshold,3)
 assert.deepEqual(result.mastered_ids,['g.tai.desire','v.読む'])
 assert.ok(!JSON.stringify(result).includes('private'))
 assert.ok(!JSON.stringify(result).includes('skip'))
 assert.equal(buildQuizRequest({...input,progress:[{knowledge_id:'ja|と',correct_count:1}]}),null)
 assert.equal(buildQuizRequest({...input,mastery_threshold:0}),null)
 assert.equal(buildQuizRequest({...input,progress:[{knowledge_id:'v.読む',correct_count:-1}]}),null)
})

test('join answer IDs independently of order, grade exact sets, and retain a retryable mistake',()=>{
 const [q,one]=quizItems(song,normalized,[])
 assert.equal(q.i,0)
 assert.equal(one.i,-1)
 assert.equal(q.answer,'A. 读　C. 阅读')
 assert.equal(gradeChoices(one,['0']).right,true)
 assert.equal(gradeChoices(q,['0','1','2']).right,false)
 const attempt=gradeChoices(q,['0'])
 assert.equal(attempt.right,false)
 const missed=updateMistakes([],q,attempt.given,false)
 const stored=JSON.parse(JSON.stringify(missed))[0]
 assert.equal(gradeChoices(stored,['2','0']).right,true)
 assert.deepEqual(updateMistakes(missed,stored,'',true),[])
})

test('mastered points stay excluded across songs and return when the app raises its target',()=>{
 const events=[{point:'ja|と'}]
 const [q]=quizItems(song,normalized,events)
 for(const answer of [true,false,true,true])recordGrammar(events,q,answer)
 const next=quizItems({...song,id:'two'},normalized,events)
 assert.equal(next.length,1)
 assert.deepEqual(quizProgress(events),{mastery_threshold:3,progress:[{knowledge_id:'v.読む',correct_count:3}],mastered_ids:['v.読む']})
 assert.deepEqual(quizProgress(events,8).mastered_ids,[])
 assert.equal(quizItems(song,normalized,events,8).length,2)
 assert.equal(recordGrammar(events,q,true,8),4)
 assert.equal(quizProgress(events,3).progress[0].correct_count,4)
})

test('bad answer keys, foreign lessons and repeated or excluded points cannot become scored questions',()=>{
 assert.ok(quizResult(output({...quiz,answer_key:[]}),payload).error)
 assert.ok(quizResult(output({...quiz,song_id:'other'}),payload).error)
 assert.equal(quizResult(output({...quiz,questions:[single,single,multi]}),{...payload,mastered_ids:['v.読む']}).questions.length,1)
 assert.deepEqual(quizResult(output({...quiz,questions:[],answer_key:[],message:'材料不足'}),payload),{questions:[],message:'材料不足'})
 assert.ok(!JSON.stringify(normalized).includes('private'))
})
test('context only includes this lesson and relevant study text',()=>{
 const entry={word:{text:'読む',forms:'読んで',example:'本を読む'},songId:song.id,lang:'ja'}
 const context=quizContext(song,[entry,{...entry,songId:'other',word:{text:'别首歌'}}],[],()=> '测试问答')
 for(const word of ['辞书形','读','本を読む','読んで','测试问答'])assert.ok(context.includes(word))
 assert.doesNotMatch(context,/English only|别首歌/)
})

test('workflow credentials stay on the server and API failures do not leak response data',async t=>{
 t.mock.method(globalThis,'fetch',async(url,request)=>{
   assert.equal(url,'https://ai.insea.io/api/workflows/31860/run/dev')
   assert.equal(request.headers.Authorization,'Bearer test-token')
   assert.equal(request.redirect,'error')
   assert.deepEqual(JSON.parse(request.body),payload)
   return Response.json({private:'not for client'},{status:403})
 })
 const result=await runQuiz('test-token',payload)
 assert.match(result.error,/授权/)
 assert.doesNotMatch(JSON.stringify(result),/test-token|not for client/)
})

test('mastery setting and per-answer events can be synced without storing credentials',()=>{
 const db=openStore(':memory:')
 const prefs={positions:{},mastery:8,grammar:[]}
 recordGrammar(prefs.grammar,quizItems(song,normalized,[])[0],true,8)
 const changes=[...preferenceRecords(prefs)].map(([id,value])=>{
   const [type,key]=id.split(':')
   return {type,key,value,base:0}
 })
 db.exchange({changes})
 const other={positions:{}}
 for(const change of changes)applyPreference(other,change)
 assert.equal(other.mastery,8)
 assert.deepEqual(quizProgress(other.grammar,other.mastery).progress,[{knowledge_id:'v.読む',correct_count:1}])
 db.close()
})
