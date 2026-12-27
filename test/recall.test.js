import test from 'node:test'
import assert from 'node:assert/strict'
import {conjugations,demo} from '../public/course.js'
import {questions,correct,recordGrammar,grammarCounts,grammarPoint} from '../public/learning.js'
import {prepareRecall,songEntries,buildRound,drills} from '../public/recall.js'
import {termRange,selectedTerm,pickTerm} from '../public/term-picker.js'
import {preferenceRecords,applyPreference} from '../public/sync.js'
import {openStore} from '../sync-store.js'

const entry=word=>({word,lang:'ja',songId:'one',title:'练习',i:0})
const verb=entry({text:'書き',base:'書く',reading:'カキ',pos:'动词',group:'五段',meaning:'书写，写（文字）'})
const noun=entry({text:'空',reading:'そら',pos:'名词',meaning:'天空'})

test('recall deduplicates, excludes English and particles, and never invents missing data',()=>{
 const pool=prepareRecall([verb,verb,noun,entry({text:'を',pos:'助词'}),entry({text:'love',meaning:'爱'}),{...noun,lang:'en'},entry({text:'知らない語'})])
 assert.equal(pool.length,2)
 assert.equal(pool[0].baseSound,'かく')
 assert.deepEqual(prepareRecall([entry({text:'月',reading:'つき'})])[0].modes,['kana'])
 assert.ok(prepareRecall(songEntries([demo])).length)
 assert.equal(songEntries([{...demo,lang:'en'}]).length,0)
})

test('input accepts different Chinese glosses and Japanese kana but hiragana questions require hiragana',()=>{
 const pool=prepareRecall([verb])
 const ask=mode=>buildRound(pool,[mode],5,'input')[0]
 assert.equal(ask('zh').face,'書く')
 for(const v of ['书写','写','书写，写（文字）'])assert.ok(correct(ask('zh'),v))
 for(const v of ['書く','かく','書き'])assert.ok(correct(ask('ja'),v))
 assert.equal(ask('kana').face,'書き')
 assert.ok(correct(ask('kana'),'かき'))
 assert.ok(!correct(ask('kana'),'カキ'))
 assert.ok(!correct(ask('kana'),'かく'))
 assert.equal(ask('type').answer,'一类')
 assert.equal(ask('pos').answer,'动词')
})

test('mixed sessions offer every selected question type and use distinct options and keys',()=>{
 const pool=prepareRecall([noun,verb,...songEntries([demo])])
 const round=buildRound(pool,Object.keys(drills),12,'choice')
 assert.deepEqual(new Set(round.slice(0,6).map(q=>q.recall)),new Set(Object.keys(drills)))
 assert.equal(round.length,12)
 assert.equal(new Set(round.map(q=>q.key)).size,round.length)
 for(const q of round){
   assert.ok(correct(q,q.answer))
   if(!q.options)continue
   assert.ok(q.options.includes(q.answer))
   assert.equal(q.options.length,new Set(q.options).size)
   assert.ok(!correct(q,q.options.find(s=>s!==q.answer)))
 }
 const small=buildRound([pool[0]],['zh'],30,'choice')
 assert.equal(small.length,1)
 assert.equal(small[0].options,null)
 assert.deepEqual(buildRound([],['verb'],5),[])
})

test('conjugation rounds start at the dictionary form and support all six forms and kana answers',()=>{
 const round=buildRound(prepareRecall([verb]),['verb'],20,'input')
 assert.equal(round.length,6)
 assert.ok(round.every(q=>q.face==='書く'&&!q.options))
 assert.deepEqual(new Set(round.map(q=>q.answer)),new Set(['書きます','書かない','書いて','書いた','書こう','書けば']))
 assert.ok(correct(round.find(q=>q.answer==='書いた'),'かいた'))
 const forms=(text,group)=>conjugations({text,group,pos:'动词'})
 assert.equal(forms('読む','五段')['た形'],'読んだ')
 assert.equal(forms('行く','五段')['て形'],'行って')
 assert.equal(forms('食べる','一段')['ない形'],'食べない')
 assert.equal(forms('出来る','一段')['意志'],'出来よう')
 assert.equal(forms('勉強する')['た形'],'勉強した')
 assert.equal(forms('ある','五段')['ない形'],'ない')
 const come=buildRound(prepareRecall([entry({text:'来る',pos:'动词',reading:'くる'})]),['verb'],10,'input')
 assert.ok(correct(come.find(q=>q.answer==='来ない'),'こない'))
 assert.ok(correct(come.find(q=>q.answer==='来れば'),'くれば'))
})

test('manual selection handles reversed ranges, ruby-free text, partial tokens and edits',()=>{
 const words=[{text:'🌸'},{text:'作り',reading:'つくり'},{text:'もん'},{text:'さ'}]
 const {chars,start,end}=termRange(words,2,1)
 assert.equal(chars.slice(start,end+1).join(''),'作りもん')
 const result=selectedTerm(words,start,end,'作りもん')
 assert.deepEqual(result.word,{text:'作りもん',base:'作りもん',reading:'つくりもん'})
 assert.deepEqual(selectedTerm(words,start,start+1,'作りもん'),result)
 assert.equal(result.index,1)
 assert.equal(selectedTerm(words,start,start+1,'作り').word,words[1])
 assert.equal(selectedTerm(words,start,end,'作り物').word.base,'作り物')
 assert.equal(selectedTerm(words,start,start,'作').word.reading,undefined)
 assert.equal(words.length,4)
})

test('a dragged selection immediately translates as one term, and stale responses never replace newer edits',async()=>{
 const input={},result={},more={},requests=[]
 const form={isConnected:true,querySelector:s=>s==='input'?input:s==='button'?more:result}
 const modal={open:true,querySelector:()=>form}
 let selected
 pickTerm([{text:'作り'},{text:'もん'},{text:'さ'}],0,1,{
   modal,icon:()=>'',openDialog:(_,title,html)=>{
     assert.equal(title,'选词翻译')
     assert.doesNotMatch(html,/选择整句|整句译文|朗读选段|点击起点|本地翻译|Google|pieces/)
   },
   waitingInline:()=>{},translate:term=>new Promise(resolve=>requests.push({text:term.word.text,resolve})),
   view:item=>{selected=item}
 })
 assert.deepEqual(requests.map(r=>r.text),['作りもん'])
 input.value='作り物'
 input.oninput()
 form.onsubmit({preventDefault(){}})
 assert.equal(requests[1].text,'作り物')
 requests[1].resolve({zh:'仿制品'})
 await Promise.resolve()
 requests[0].resolve({zh:'旧译文'})
 await Promise.resolve()
 assert.equal(result.textContent,'仿制品')
 more.onclick()
 assert.equal(selected.zh,'仿制品')
})

function lesson(id,name){
 return {id,title:id,lang:'ja',lines:['夏','冬'].map(text=>({words:[{text,pos:'名词',meaning:text+'天'}],zh:text+'季',grammar:{name,meaning:'一起',detail:'表示陪伴'}}))}
}
const grammar=(song,events)=>questions(song,'quiz',events).filter(q=>q.kind==='语法理解')

test('each point occurs once in a round and graduates at three cumulative correct answers across songs',()=>{
 const a=lesson('a','～と'),b=lesson('b','〜と'),events=[]
 assert.equal(grammar(a,events).length,1)
 const q=grammar(a,events)[0]
 assert.equal(recordGrammar(events,q,true),1)
 assert.equal(recordGrammar(events,q,false),1)
 const legacy={...q,point:undefined}
 assert.equal(grammarPoint(legacy),grammarPoint(q))
 assert.equal(recordGrammar(events,legacy,true),2)
 assert.equal(grammar(b,events).length,1)
 assert.equal(recordGrammar(events,grammar(b,events)[0],true),3)
 assert.equal(recordGrammar(events,q,true),3)
 assert.equal(events.length,3)
 assert.equal(grammar(a,JSON.parse(JSON.stringify(events))).length,0)
 assert.equal(grammar(b,events).length,0)
 assert.equal(grammar(lesson('c','～は'),events).length,1)
 assert.equal(grammar({...a,lang:'en'},events).length,1)
 assert.ok(questions(a,'quiz',events).some(t=>t.kind==='单词释义'))
 assert.equal(questions(a,'dictation',events).length,2)
 recordGrammar(events,{kind:'单词释义'},true)
 assert.equal(events.length,3)
})

test('two browsers can contribute independent answers without double counting retries',()=>{
 const store=openStore(':memory:')
 try{
   const song=lesson('a','～と'),q=grammar(song,[])[0]
   const first=[],second=[]
   for(const events of [first,first,second])recordGrammar(events,q,true)
   for(const events of [first,second]){
     const changes=[...preferenceRecords({positions:{},grammar:events})].map(([id,value])=>({type:'grammar',key:id.slice(8),base:0,value}))
     store.exchange({changes})
     store.exchange({changes})
   }
   const prefs={}
   for(const row of store.exchange({}).rows){applyPreference(prefs,row);applyPreference(prefs,row)}
   assert.equal(prefs.grammar.length,3)
   assert.equal(grammarCounts(prefs.grammar).get(q.point),3)
   assert.equal(grammar(song,prefs.grammar).length,0)
   assert.throws(()=>store.exchange({changes:[{type:'grammar',key:'bad',base:0,value:{key:'bad',point:3}}]}))
 }finally{store.close()}
})
