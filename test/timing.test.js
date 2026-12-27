import test from 'node:test'
import assert from 'node:assert/strict'
import {initialTiming,adjustTiming,resolveTiming,saveTiming,cueAt,cueEnd,timeLabel,alignmentLabel,parseAlignmentTime,setInterlude,
 characters,characterCounts,characterTimes,characterAt,setCharacter,retainAlignment} from '../public/timing.js'
import {parseLyrics,asLrc,makeLines,questions} from '../public/learning.js'
import {quizContext} from '../public/quiz.js'

const source={
 id:'test',duration:30,estimated:false,
 lines:[{time:.7,end:4.86},{time:8.06,end:13.9},{time:20.187,end:28}].map((l,i)=>({...l,zh:'译文',words:[{text:'sample'+i}]}))
}
const original=initialTiming(source)

test('alignment fields match the preview clock and accept milliseconds or signed offsets',()=>{
 assert.equal(alignmentLabel(155369),'02:35.36')
 assert.equal(alignmentLabel(155369),timeLabel(155369))
 assert.equal(parseAlignmentTime('02:35.369'),155369)
 assert.equal(parseAlignmentTime('155.369'),155369)
 assert.equal(parseAlignmentTime('０２：３５．３６'),155360)
 assert.equal(parseAlignmentTime('1:03.2'),63200)
 assert.equal(parseAlignmentTime('-.125',true),-125)
 for(const offset of [0,61020,-350,-60000])
   assert.equal(parseAlignmentTime(alignmentLabel(offset,true),true),offset)
 for(const invalid of ['','0:60','1:','-00:01.00','-2','+.','1.2345','1:2:3','abc'])
   assert.equal(parseAlignmentTime(invalid),null)
})

const short={duration:12,lines:['青い 空','海辺','春'].map((text,i)=>({time:i*4,words:[{text}]}))}
const base=initialTiming(short)
const timed=draft=>resolveTiming(draft,short.duration,characterCounts(short,draft))

test('visible characters are graphemes, ignoring spaces and reading annotations',()=>{
 assert.deepEqual(characters('か\u3099 👩‍💻  明日'),['か\u3099','👩‍💻','明','日'])
 assert.deepEqual(characterTimes(timed(base).rows,0,3,12000),[0,1333,2667,4000])
})
test('late syllables and a manual release overlap the next lyric without moving its start',()=>{
 const draft=setCharacter(setCharacter(base,0,2,4101),0,3,4625)
 const {rows,message}=timed(draft)
 assert.equal(message,'')
 assert.deepEqual(rows[0].times,[0,2051,4101,4625])
 assert.equal(cueEnd(rows,0,12000),4625)
 assert.deepEqual([3999,4000,4101,4625].map(t=>cueAt(rows,t)),[0,1,1,1])
 assert.deepEqual([3999,4000,4101,4625].map(t=>characterAt(rows[0].times,t)),[1,1,2,-1])
 const saved=JSON.parse(JSON.stringify(saveTiming(short,draft)))
 assert.deepEqual(saved.lines[0].charMs,{2:4101,3:4625})
 assert.deepEqual(saved.lines[0].words,short.lines[0].words)
 assert.equal(saved.lines[1].time,4)
 assert.deepEqual(timed(initialTiming(saved)).rows,rows)
 assert.equal(saveTiming(saved,saved.alignmentBase).lines[0].charMs,undefined)
 assert.equal(base.cues[0].charMs,undefined)
})
test('auto release follows a late anchor, and clearing all marks restores line timing',()=>{
 const one=setCharacter(base,0,2,4100)
 assert.ok(timed(one).rows[0].times.at(-1)>4100)
 const cleared=setCharacter(one,0,2,null)
 assert.deepEqual(cleared,base)
 assert.equal(saveTiming(short,cleared).alignmentDraft,undefined)
 const early=timed(setCharacter(base,0,3,3100)).rows
 assert.equal(cueAt(early,3100),-1)
 assert.equal(cueAt(early,4000),1)
})
test('song edits keep compatible character marks without copying them to repeated lyrics',()=>{
 const saved=saveTiming(short,setCharacter(base,0,2,4150))
 const renamed=retainAlignment(saved,{...short,title:'test'})
 assert.equal(renamed.alignmentDraft,saved.alignmentDraft)
 assert.deepEqual(renamed.lines[0].charMs,{2:4150})
 const lines=[short.lines[0],{...short.lines[0],time:4},short.lines[2]]
 const revised=retainAlignment(saved,{...short,lines})
 assert.deepEqual(revised.lines[0].charMs,{2:4150})
 assert.equal(revised.lines[1].charMs,undefined)
 const withGap=retainAlignment(saved,{...short,lines:[{...lines[0],interlude:3},...lines.slice(1)]})
 assert.equal(withGap.lines[0].charMs,undefined)
})
test('global and sentence moves carry character anchors, first-character edits preserve later absolute times',()=>{
 const draft=setCharacter(base,1,1,5205)
 const shifted=adjustTiming(draft,1,4250,true)
 assert.deepEqual(timed(shifted).rows[1].times,[4250,5455,8250])
 const first=setCharacter(shifted,1,0,4400)
 assert.deepEqual(timed(first).rows[1].times,[4400,5455,8250])
 const moved=adjustTiming(first,1,4500,false)
 assert.deepEqual(timed(moved).rows[1].times,[4500,5555,8250])
 assert.deepEqual(timed(draft).rows[1].times,[4000,5205,8000])
})
test('invalid marks cannot overwrite lyrics, overlap a gap, or extend into a third line',()=>{
 const late=setCharacter(base,0,2,4100)
 for(const draft of [setCharacter(late,0,1,4100),setCharacter(late,0,3,4099),
   setCharacter(late,0,3,8001),setCharacter(late,0,4,4500),setCharacter(late,2,1,12001),
   setInterlude(late,0,3200),setInterlude(setCharacter(late,0,3,5200),1,5000)]){
   assert.throws(()=>saveTiming(short,draft))
 }
 const gap=timed(setInterlude(setCharacter(base,0,2,3000),0,3200)).rows
 assert.equal(cueEnd(gap,0,12000),3200)
 assert.equal(cueAt(gap,3200),-1)
})

test('interludes retain paused positions, survive offsets and can be removed after saving',()=>{
 const draft=setInterlude({...original,offset:-200},0,3123)
 assert.equal(draft.cues[0].interlude,3323)
 const next=setInterlude(draft,2,29000)
 const updated=saveTiming(source,next)
 assert.equal(updated.lines[0].interlude,3.123)
 assert.equal(updated.lines[2].interlude,29)
 assert.equal(updated.lines[0].end,4.66)
 assert.equal(updated.lines.length,source.lines.length)
 const {rows}=resolveTiming(next,source.duration)
 assert.equal(cueAt(rows,3122),0)
 assert.equal(cueAt(rows,3123),-1)
 assert.equal(cueAt(rows,7860),1)
 const shifted=saveTiming(updated,{...updated.alignmentDraft,offset:100})
 assert.equal(shifted.lines[0].interlude,3.423)
 const removed=saveTiming(updated,setInterlude(updated.alignmentDraft,0,null))
 assert.equal(removed.lines[0].interlude,undefined)
 assert.equal(removed.lines[2].interlude,29)
 assert.deepEqual(saveTiming(removed,removed.alignmentBase).lines,source.lines)
 assert.equal(source.lines[0].interlude,undefined)
 for(const at of [0,700,8060,8100])assert.throws(()=>saveTiming(source,setInterlude(original,0,at)))
 assert.throws(()=>saveTiming(source,setInterlude(original,2,30000)))
})

test('LRC interludes remain timing metadata and never become words or questions',async()=>{
 const lyrics='[00:00]海\n[00:01.250]（间奏）\n[00:05]空\n[00:08](间奏)'
 const {rows}=parseLyrics(lyrics,10)
 assert.deepEqual(rows.map(r=>r.text),['海','空'])
 const lines=await makeLines(rows,'en',false)
 const song={id:'test',lang:'ja',lines}
 assert.deepEqual(parseLyrics(asLrc(song),10).rows,rows)
 assert.equal(lines[0].interlude,1.25)
 assert.equal(lines[1].interlude,8)
 assert.doesNotMatch(quizContext(song,[],[]),/间奏/)
 assert.doesNotMatch(JSON.stringify(questions(song,'dictation')), /间奏/)
})

test('export keeps existing silence cues and interludes in time order',()=>{
 const draft=setInterlude(setInterlude(original,0,3123),2,29000)
 const output=asLrc(saveTiming(source,draft))
 assert.match(output,/\[00:03\.123\] （间奏）\n\[00:04\.86\]/)
 assert.match(output,/\[00:28\.00\]\n\[00:29\.00\] （间奏）$/)
 const {rows,duration}=parseLyrics(output)
 assert.equal(rows.length,3)
 assert.equal(rows[0].end,4.86)
 assert.equal(rows[0].interlude,3.123)
 assert.equal(rows[2].interlude,29)
 assert.ok(duration>29)
})

test('whole-track alignment retains pauses, translations, and precise LRC export',()=>{
 const draft=adjustTiming(original,1,8345,true)
 const updated=saveTiming(source,draft)
 assert.equal(updated.alignmentDraft.offset,285)
 assert.deepEqual(updated.lines.map(l=>l.time),[.985,8.345,20.472])
 assert.deepEqual(updated.lines.map(l=>l.end),[5.145,14.185,28.285])
 assert.deepEqual(parseLyrics(asLrc(updated),30).rows.map(r=>r.time),[.985,8.345,20.472])
 assert.equal(updated.lines[0].zh,'译文')
 assert.equal(source.lines[0].time,.7)
 const {rows}=resolveTiming(draft,30)
 assert.deepEqual([984,985,5144,5145,8345].map(t=>cueAt(rows,t)),[-1,0,0,-1,1])
})
test('a single change after a global shift keeps neighboring starts and supports restoration',()=>{
 const first=saveTiming(source,{...original,offset:-100})
 const draft=adjustTiming(first.alignmentDraft,1,9267,false)
 const updated=saveTiming(first,draft)
 assert.deepEqual(updated.lines.map(l=>l.time),[.6,9.267,20.087])
 const reset=saveTiming(updated,updated.alignmentBase)
 assert.deepEqual(reset.lines,source.lines)
 assert.equal(reset.alignmentBase,undefined)
 assert.equal(reset.alignmentDraft,undefined)
})
test('editing estimated lyrics disables the estimate label until restored',()=>{
 const edited=saveTiming({...source,estimated:true},adjustTiming(original,0,1500,false))
 assert.equal(edited.estimated,false)
 assert.equal(saveTiming(edited,edited.alignmentBase).estimated,true)
})
test('first cue can roll back to zero, invalid ordering or out-of-audio cues cannot save',()=>{
 const shifted=saveTiming(source,{...original,offset:-1000})
 assert.equal(shifted.lines[0].time,0)
 assert.equal(shifted.lines[0].end,3.86)
 assert.throws(()=>saveTiming(source,{...original,offset:-9000}))
 for(const point of [-1,700,20187,30000,NaN]){
   assert.throws(()=>saveTiming(source,adjustTiming(original,1,point,false)))
 }
 assert.equal(timeLabel(59999),'00:59.99')
 assert.equal(timeLabel(60000),'01:00.00')
})
test('a stop cut short by the next line is kept within bounds',()=>{
 const updated=saveTiming(source,adjustTiming(original,1,3300,false))
 assert.equal(updated.lines[0].end,3.3)
 const shortened=saveTiming(source,adjustTiming(original,2,29000,false))
 assert.equal(shortened.lines[2].end,30)
})
