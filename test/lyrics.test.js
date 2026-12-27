import test from 'node:test'
import assert from 'node:assert/strict'
import {lyricsResult,buildLyricsRequest} from '../insea.js'
import {searchInput,inspectLyrics,translateDraft} from '../public/lyrics-finder.js'
import {parseLyrics,asLrc,attachTimeline,makeLines} from '../public/learning.js'

const lrc='[ti:Test]\n[ar:Band]\n[00:01.430]A\n[00:04.00]\n[00:07.12]B'
const outputs={lyrics:lrc,format:'LRC',message:'时长：04:19',source:'https://example.org/source',file:{id:'private'}}
const workflow=(fields={})=>lyricsResult({data:{status:'succeeded',outputs:{...outputs,...fields},executed_nodes:[{}]}})
test('send two top-level fields, limit size, exclude local data',()=>{
 const query=searchInput(' Test ','Band',' Live ',258.92)
 assert.deepEqual(query,{song_title:'Test',description:'Band，Live，时长 04:18（258 秒）'})
 assert.deepEqual(buildLyricsRequest({...query,file:'not sent',secret:'not sent'}),query)
 assert.deepEqual(buildLyricsRequest({song_title:'E'}),{song_title:'E',description:''})
 for(const bad of [{song_title:' '},{song_title:'A'.repeat(251)},{song_title:'A',description:'B'.repeat(3001)},{song_title:[]}]){
   assert.equal(buildLyricsRequest(bad),null)
 }
})
test('extract raw and JSON-escaped text and omit private fields',()=>{
 for(const lyrics of [lrc,JSON.stringify(lrc),lrc.replaceAll('\n','\\n'),lrc.replaceAll('\n','\r\n')]){
   const result=workflow({lyrics})
   assert.deepEqual(Object.keys(result).sort(),['format','lyrics','message','source'])
   assert.equal(result.lyrics,lrc)
   assert.equal(result.format,'lrc')
   const info=inspectLyrics(result,258.9)
   assert.equal(info.artist,'Band')
   assert.equal(info.mismatch,false)
   assert.equal(info.timed,true)
   assert.deepEqual(info.rows.map(r=>r.time),[1.43,7.12])
   assert.equal(info.rows[0].end,4)
 }
})
test('ambiguous, empty, failed and untimed results remain distinct',()=>{
 const out=workflow({message:'请提供歌手',lyrics:''})
 assert.equal(out.message,'请提供歌手')
 assert.equal(out.lyrics,'')
 assert.ok(lyricsResult({data:{status:'aborted'}}).error)
 assert.ok(workflow({lyrics:'a'.repeat(24001)}).error)
 assert.equal(inspectLyrics(workflow({format:'txt',lyrics:'A\nB'})).timed,false)
 assert.throws(()=>inspectLyrics(workflow({lyrics:'[00:01]A\nB'})),/不完整/)
 assert.throws(()=>inspectLyrics(workflow({lyrics:'A\nB'})),/不完整/)
 assert.equal(inspectLyrics(workflow(),180).mismatch,true)
 assert.equal(inspectLyrics(workflow(),6).overrun,true)
})
test('adding audio later preserves millisecond cues, stops, and saved learning data',()=>{
 const p=parseLyrics(lrc)
 const original={estimated:false,duration:p.duration,lines:p.rows.map(row=>({...row,words:[{text:row.text}],zh:'译文'}))}
 const updated=attachTimeline(original,258,null)
 assert.equal(updated.estimated,false)
 assert.equal(updated.lines[0].end,4)
 assert.equal(updated.lines[1].time,7.12)
 assert.equal(updated.lines[0].zh,'译文')
 assert.equal(parseLyrics(asLrc(updated)).rows[1].time,7.12)
 assert.equal(parseLyrics(asLrc({lines:[{time:61.437,words:[{text:'A'}]}]})).rows[0].time,61.437)
 assert.throws(()=>attachTimeline(original,6,null),/超出/)
 assert.equal(attachTimeline(original,80,parseLyrics('[00:05]A\n[00:06]B')).lines[0].time,5)
 assert.equal(attachTimeline({...original,estimated:true},80,null).estimated,true)
})
test('LRC offsets, duplicate time translations, repeated cues',()=>{
 const {rows}=inspectLyrics(workflow({lyrics:'[offset:+120]\n[00:02.00][00:03.00]A\n[00:02.00]甲'}))
 assert.deepEqual(rows,[{time:2.12,text:'A',zh:'甲'},{time:3.12,text:'A',zh:''}])
})

test('31857 翻译正文 is normalized, mapped by cue and reused by import and export',async()=>{
 const translation='[ti:Test]\n[ar:Band]\n[00:07.120]乙\n[00:04.00]\n[00:01.43]甲'
 for(const variant of [translation,translation.replaceAll('\n','\\n'),JSON.stringify(translation)]){
   const out=workflow({翻译正文:variant,translation:'其他',trace:'private'})
   assert.equal(out.translation,translation)
   assert.deepEqual(Object.keys(out).sort(),['format','lyrics','message','source','translation'])
   const result=inspectLyrics(out)
   assert.equal(result.translated,2)
   assert.match(result.lyrics,/^\[ti:Test\]\n\[ar:Band\]/)
   const {rows}=parseLyrics(result.lyrics)
   assert.deepEqual(rows,[{time:1.43,text:'A',zh:'甲',end:4},{time:7.12,text:'B',zh:'乙'}])
   const lines=await makeLines(rows,'en',false)
   assert.deepEqual(parseLyrics(asLrc({lines})).rows,rows)
 }
})
test('missing or ambiguous cues never shift, repeated words have independent translations',()=>{
 const lyrics='[offset:+120]\n[00:01.434][00:08.00]言う\n[00:04.20]歩く\n[00:06.22]見る\n[00:09.13]終わる'
 const translation='[00:08.00]告诉你\n[00:01.43]说\n[00:06.22]看\n[00:06.22]望\n[00:09.13]结束'
 const result=inspectLyrics(workflow({lyrics,翻译正文:translation}))
 assert.equal(result.translated,3)
 const {rows}=parseLyrics(result.lyrics)
 assert.deepEqual(rows.map(r=>r.zh),['说','','','告诉你','结束'])
 assert.deepEqual(rows.map(r=>r.time),[1.554,4.32,6.34,8.12,9.25])
})
test('existing Chinese is retained and romaji can be replaced by the new translation',()=>{
 const lyrics='[00:01]山\n[00:01]Yama\n[00:03]雲 | 云朵'
 const out=inspectLyrics(workflow({lyrics,翻译正文:'[00:01]山峰\n[00:03]云'}))
 assert.equal(out.added,1)
 assert.deepEqual(parseLyrics(out.lyrics).rows.map(r=>r.zh),['山峰','云朵'])
 const draft='[00:04.121]山 | 群山\n[00:05]\n[00:08]雲'
 const updated=translateDraft(draft,out.rows)
 assert.equal(updated.added,1)
 assert.deepEqual(parseLyrics(updated.lyrics).rows,[{text:'山',time:4.121,end:5,zh:'群山'},{text:'雲',time:8,zh:'云朵'}])
 assert.equal(translateDraft(draft.replace('雲','風'),out.rows),null)
})
test('Japanese previews and exports exclude romanized tracks while retaining actual English lyrics',()=>{
 const lyrics='[00:02]月を見る\n[00:02]Tsuki wo miru\n[00:04]Clouds above\n[00:04]Clouds above\n[00:06]雨 | Ame\n[00:08]星\n[00:08]Hoshi\n[00:08]星星'
 for(const translation of ['','[00:02]看月亮\n[00:04]头顶的云']){
   const result=inspectLyrics(workflow({lyrics,翻译正文:translation}))
   for(const track of [result.lyrics,result.original])assert.doesNotMatch(track,/Tsuki|Ame|Hoshi/)
   assert.deepEqual(result.rows.map(r=>r.text),['月を見る','Clouds above','雨','星'])
   assert.deepEqual(result.rows.map(r=>r.zh),translation?['看月亮','头顶的云','','星星']:['','','','星星'])
   assert.deepEqual(parseLyrics(result.lyrics).rows,result.rows)
 }
})
test('optional text translations require matching counts and malformed results preserve the original',()=>{
 const plain={lyrics:'Hello\nGoodbye',format:'txt'}
 const translated=inspectLyrics(workflow({...plain,翻译正文:'你好\n再见'}))
 assert.equal(translated.lyrics,'Hello | 你好\nGoodbye | 再见')
 for(const value of ['',null,'单句',{},'x'.repeat(24001),'[00:01]第一句\n第二句']){
   assert.equal(inspectLyrics(workflow({...plain,翻译正文:value})).lyrics,plain.lyrics)
 }
 const mixed=inspectLyrics(workflow({翻译正文:'[00:07.12]乙\n没有时间'}))
 assert.deepEqual(mixed.rows.map(r=>r.zh),['','乙'])
})
