import test from 'node:test'
import assert from 'node:assert/strict'
import {changeMembers,groupNameKey,visibleSongs} from '../public/library.js'
import {separateReadings,fillChinese,needsChinese} from '../public/translation.js'
import {buildTranslationRequest,translationResult} from '../insea.js'

const songs=[{id:'a',title:'一',artist:'Artist A'},{id:'b',title:'二',artist:'Artist A'},{id:'c',title:'三',artist:'Artist C'}]
test('bulk grouping respects search, likes, unrelated groups and ungrouped songs',()=>{
 const groups=[{id:'one',ids:[]},{id:'two',ids:['a']}]
 const filter=(id,term='')=>visibleSongs(songs,groups,['a'],id,term).map(s=>s.id)
 assert.deepEqual(filter('all',' ARTIST a '),['a','b'])
 changeMembers(groups[0],filter('all','artist a'))
 changeMembers(groups[0],['b'])
 assert.deepEqual(groups[0].ids,['a','b'])
 assert.deepEqual(filter('one'),['a','b'])
 assert.deepEqual(filter('ungrouped'),['c'])
 changeMembers(groups[0],['a','b'],false)
 assert.deepEqual(filter('two'),['a'])
 assert.deepEqual(filter('ungrouped'),['b','c'])
 assert.deepEqual(filter('liked'),['a'])
 assert.equal(groupNameKey(' ＹＯＡＳＯＢＩ '),groupNameKey('yoasobi'))
 assert.equal(filter('all').length,3)
})
test('translation workflow sends just japanese_text and exposes only the translated text',()=>{
 assert.deepEqual(buildTranslationRequest({lang:'ja',phrase:'  今日は晴れ。 ',file:'private',context:'private'}),{japanese_text:'今日は晴れ。'})
 for(const phrase of ['',null,'     ','a'.repeat(2001)])assert.equal(buildTranslationRequest({lang:'ja',phrase}),null)
 assert.equal(buildTranslationRequest({lang:'en',phrase:'hi'}),null)
 assert.deepEqual(translationResult({data:{status:'succeeded',outputs:{translation:' 今天晴天。 ',trace:'sensitive'}}}),{zh:'今天晴天。',source:'insea'})
 assert.ok(translationResult({data:{status:'failed',outputs:{translation:'partial'}}}).error)
})
const line=(text,zh='',time=0)=>({words:[{text}],zh,time,end:time+1,grammar:{name:'例'}})
test('Japanese auto-translation skips English-only lines and preserves stored data and timing',async()=>{
 const lines=[line('Hello, world!', '', 2),line('晴れた空', '', 4),line('Goodbye','旧译文',7)]
 assert.equal(await fillChinese(lines,{translate:async phrase=>{
   assert.equal(phrase,'[00:00.00]晴れた空')
   return '[00:00.00]晴朗的天空'
 }}),1)
 assert.deepEqual(lines.map(l=>[l.time,l.zh]),[[2,''],[4,'晴朗的天空'],[7,'旧译文']])
})
test('a saved reading is separated, user translations are retained, repeated rows share a translation',async()=>{
 const lines=[line('今日は晴れ。','Kyou wa hare.',2),line('青い空','蓝天',3),line('今日は晴れ。','',10),line('帰ります。','',14)]
 separateReadings(lines,'ja')
 assert.equal(lines[0].romaji,'Kyou wa hare.')
 assert.equal(needsChinese(lines[0]),true)
 assert.equal(await fillChinese(lines,{translate:async phrase=>{
   assert.equal(phrase,'[00:00.00]今日は晴れ。\n[00:01.00]帰ります。')
   return '[00:01.00]我要回家。\n[00:00.00]今天是晴天。'
 }}),3)
 assert.deepEqual(lines.map(l=>l.zh),['今天是晴天。','蓝天','今天是晴天。','我要回家。'])
 assert.deepEqual(lines.map(l=>l.end),[3,4,11,15])
 assert.equal(lines[2].grammar.name,'例')
})
test('automatic import retries only unmatched lines and keeps existing Chinese and the timeline',async()=>{
 const lines=[line('月','月亮',1),line('山','',2),line('森','',3),line('海','',4)]
 const requests=[]
 const result=await fillChinese(lines,{allowPartial:true,translate:async text=>{
   requests.push(text)
   return requests.length===1?'[00:00.00]山峰\n[00:02.00]大海':'森林'
 }})
 assert.equal(result,3)
 assert.equal(requests.length,2)
 assert.equal(requests[1],'森')
 assert.deepEqual(lines.map(l=>l.zh),['月亮','山峰','森林','大海'])
 assert.deepEqual(lines.map(l=>l.time),[1,2,3,4])
})
test('invalid batch markers, cancellation or an incomplete final batch never shift or overwrite lines',async()=>{
 for(const invalid of ['译文','[00:00.00]译文\n[00:00.00]重复','[00:00.00]译文\n[00:02.00]错误']){
   const lines=[line('一'),line('二')]
   await assert.rejects(fillChinese(lines,{translate:async()=>invalid}))
   assert.ok(lines.every(l=>!l.zh))
 }
 const lines=Array.from({length:19},(_,i)=>line('第'+i+'句'))
 const ctrl=new AbortController()
 await assert.rejects(fillChinese(lines,{signal:ctrl.signal,translate:async text=>{ctrl.abort();return text}}))
 await assert.rejects(fillChinese(lines,{translate:async text=>text.includes('第18句')?'':text}))
 assert.ok(lines.every(l=>!l.zh))
})
