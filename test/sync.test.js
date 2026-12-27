import {updateMistakes,mistakeSelection} from '../public/mistakes.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {openStore} from '../sync-store.js'
import {preferenceRecords,applyPreference} from '../public/sync.js'
import {parseStudyCard,cardPrefix} from '../public/study-card.js'
import {viewedCards,rememberView,viewId,viewPrefix} from '../public/card-history.js'
import {removeFromLibrary} from '../public/library.js'
import {removeSavedWords} from '../public/word-book.js'

test('removing bookmarks syncs by key, preserves history and mistakes, and can be undone in order',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 const words=['春','夏','秋','冬'].map(text=>({key:'ja|'+text,lang:'ja',word:{text}}))
 const viewed={...words[0],songId:'four',viewedAt:1}
 const missed=[{key:'quiz',prompt:'春'}]
 const prefs={words,positions:{},missed}
 const rec=(type,key,value,base=0)=>({type,key,value,base})
 const seed=db.exchange({changes:[
   ...words.map(w=>rec('words',w.key,w)),
   rec('viewed',viewId(viewed),viewed),rec('missed','quiz',missed[0])
 ]})
 const before=preferenceRecords(prefs)
 const {count,undo}=removeSavedWords(prefs,new Set(['ja|夏','ja|春','absent']))
 assert.equal(count,2)
 assert.deepEqual(prefs.words,words.slice(2))
 assert.deepEqual(prefs.missed,missed)
 const after=preferenceRecords(prefs)
 const deleted=seed.rows.filter(r=>before.has(r.type+':'+r.key)&&!after.has(r.type+':'+r.key))
 const update=db.exchange({cursor:seed.cursor,changes:deleted.map(r=>rec(r.type,r.key,null,r.version))})
 const other={words:words.slice()}
 for(const row of update.rows)applyPreference(other,row)
 assert.deepEqual(other.words,prefs.words)
 assert.equal(db.exchange({}).rows.filter(r=>r.type==='viewed'&&r.value).length,1)
 undo()
 assert.deepEqual(prefs.words,words)
 const restored=db.exchange({cursor:update.cursor,changes:update.rows.map(r=>rec('words',r.key,before.get('words:'+r.key),r.version))})
 for(const row of restored.rows)applyPreference(other,row)
 assert.equal(other.words.length,4)
})

test('undo preserves a newer copy of a removed word and unrelated additions',()=>{
 const prefs={words:[{key:'ja|春'},{key:'ja|夏'}]}
 const {undo}=removeSavedWords(prefs,new Set(['ja|夏']))
 prefs.words.unshift({key:'ja|夏',edited:true},{key:'ja|秋'})
 undo()
 assert.deepEqual(prefs.words,[{key:'ja|夏',edited:true},{key:'ja|秋'},{key:'ja|春'}])
})

test('review keeps one entry per question, preserves other records and removes mastered items',()=>{
 const question={key:'q1',songId:'a',title:'A',i:1,kind:'歌词填空',prompt:'＿＿＿です',answer:'晴れ'}
 const old={...question,key:'q0',kind:'语法理解',given:'旧答案'}
 let records=updateMistakes([old],question,'雨',false)
 assert.equal(records[0].attempts,1)
 records=updateMistakes(records,question,'雪',false)
 assert.equal(records.length,2)
 assert.equal(records[0].given,'雪')
 assert.equal(records[0].attempts,2)
 assert.deepEqual(updateMistakes(records,question,'晴れ',true),[old])
 assert.equal(updateMistakes([old],old,'曇り',false)[0].attempts,2)
})

test('review filters target the selected song and type and recover after the last match is mastered',()=>{
 const records=[{key:'a1',songId:'a',title:'A',kind:'单词释义'},{key:'b1',songId:'b',title:'B',kind:'单词释义'},{key:'b2',songId:'b',title:'B',kind:'歌词填空'}]
 const filter={song:'b',kind:'歌词填空'}
 assert.deepEqual(mistakeSelection(records,filter).items,[records[2]])
 assert.deepEqual(mistakeSelection(records.slice(0,2),filter).items,[records[1]])
 assert.equal(filter.kind,'')
 assert.deepEqual(mistakeSelection([records[0]],filter).items,[records[0]])
 assert.deepEqual(mistakeSelection([],filter).items,[])
})

const song={id:'trial',lang:'ja',title:'練習',artist:'demo',duration:10,lines:[{time:0,words:[{text:'風'}]}]}
const change=(type,key,value,base=0,seed=false)=>({type,key,value,base,seed})
test('deleting songs on one client preserves unstarred cards, bookmarks in the word book and chat for another',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 const data=new Map()
 const storage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}
 const entry={word:{text:'風',reading:'かぜ',meaning:'风'},key:'ja|風',lang:'ja',songId:'trial',title:song.title,line:'風',zh:'风',i:0}
 rememberView(entry,storage)
 rememberView({...entry,word:{...entry.word,example:'風が吹く。'}},storage)
 assert.equal(storage.length,1)
 const [view]=viewedCards('ja',[],[],storage)
 assert.equal(view.word.example,'風が吹く。')
 const key=viewId(view)
 const prefs={likes:['trial','other'],groups:[{ids:['trial','other','trial-2']}],marked:['trial|1','other|2'],positions:{'trial':8,other:2},words:[{key:'ja|雨',word:{text:'雨'}}],missed:[{key:'trial|1',prompt:'听写'}]}
 const chat=[{question:'怎么读？',answer:'かぜ'}]
 const initial=db.exchange({changes:[change('song','trial',song),change('viewed',key,view),change('chat','trial',chat),change('card','風',{zh:'风',studyCard:'释义：风'})]})
 removeFromLibrary(prefs,['trial','trial-2'])
 assert.deepEqual(prefs.groups[0].ids,['other'])
 assert.deepEqual(prefs.likes,['other'])
 assert.deepEqual(prefs.marked,['other|2'])
 assert.deepEqual(prefs.positions,{other:2})
 assert.equal(prefs.words[0].word.text,'雨')
 assert.equal(prefs.missed.length,1)
 db.exchange({cursor:initial.cursor,changes:[change('song','trial',null,initial.rows.find(r=>r.type==='song').version)]})
 const {rows}=db.exchange({})
 const second=Object.fromEntries(rows.map(r=>[r.type,r.value]))
 assert.equal(second.song,null)
 assert.deepEqual(second.chat,chat)
 assert.equal(second.card.zh,'风')
 assert.deepEqual(second.viewed,JSON.parse(storage.getItem(viewPrefix+key)))
 assert.equal(db.exchange({changes:[change('viewed',key,{...view,viewedAt:1},0,true)]}).rows.find(r=>r.type==='viewed').value.viewedAt,view.viewedAt)
})
test('old dictionary cache supplies only previously fetched cards, not all lyric words',t=>{
 const data=new Map([[cardPrefix+'星',JSON.stringify({zh:'星星',studyCard:'常用短语搭配：\n- 星の光：星光',schema:2})]])
 const storage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
 t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage})
 const songs=[{...song,lines:[{words:[{text:'星',reading:'ほし'},{text:'が'},{text:'光る'}]}]}]
 const views=viewedCards('ja',songs,[],storage)
 assert.deepEqual(views.map(e=>e.word.text),['星'])
 assert.equal(views[0].line,'星が光る')
 rememberView(views[0],storage)
 const [restored]=viewedCards('ja',[],[],storage)
 assert.equal(restored.word.reading,'ほし')
 assert.equal(restored.word.meaning,'星星')
 assert.equal(restored.songId,'trial')
 assert.equal(viewedCards('en',[],[],storage).length,0)
})
test('two clients can upload and recover audio, edits and permanent deletions, even after stale imports',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 const bytes=Buffer.from('test fixture'),hash=createHash('sha256').update(bytes).digest('hex')
 const item={...song,audio:{name:'sample.mp3',type:'audio/mpeg',hash}}
 assert.throws(()=>db.upload(hash,Buffer.from('bad')))
 assert.throws(()=>db.exchange({changes:[change('song',song.id,item)]}))
 db.upload(hash,bytes);db.upload(hash,bytes)
 assert.deepEqual(Buffer.from(db.audio(hash)),bytes)
 const first=db.exchange({changes:[change('song',item.id,item,0,true)]})
 const second=db.exchange({changes:[change('song',song.id,song,0,true),change('groups','group1',{id:'group1',name:'music',ids:['trial']})]})
 assert.deepEqual(second.rows[0].value,item)
 assert.deepEqual(db.exchange({cursor:first.cursor}).rows.map(r=>r.type),['groups'])
 const edit={...item,title:'renamed'}
 const updated=db.exchange({cursor:second.cursor,changes:[change('song',item.id,edit,first.cursor)]})
 assert.equal(updated.rows[0].value.title,edit.title)
 assert.deepEqual(db.exchange({cursor:second.cursor,changes:[change('song',item.id,song,first.cursor)]}).conflicts,['trial'])
 const removed=db.exchange({cursor:updated.cursor,changes:[change('song',item.id,null,updated.cursor)]})
 assert.equal(removed.rows[0].value,null)
 assert.equal(db.exchange({cursor:removed.cursor,changes:[change('song',item.id,item,0,true)]}).rows.length,0)
 assert.equal(db.exchange({cursor:removed.cursor,changes:[change('song',item.id,item,updated.cursor)]}).rows.length,0)
})
test('offline merges retain independent study entries, edits, two chat histories and membership changes',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 const group={id:'group',ids:['a'],name:'old'}
 const batch=db.exchange({changes:[change('groups','group',group),change('chat','trial',[{question:'1',answer:'a'}]),change('positions','trial',33)]})
 const before=change('groups','group',{...group,ids:['a','c']},batch.rows[0].version)
 db.exchange({changes:[change('groups','group',{...group,ids:['a','b'],name:'edited'},batch.rows[0].version)]})
 const merged=db.exchange({changes:[{...before,before:group},change('chat','trial',[{question:'2',answer:'b'}],0,true),change('positions','trial',0,0,true)]}).rows
 assert.deepEqual(merged.find(r=>r.type==='groups').value,{id:'group',name:'edited',ids:['a','b','c']})
 assert.equal(merged.find(r=>r.type==='chat').value.length,2)
 assert.equal(merged.find(r=>r.type==='positions').value,33)
})
test('invalid records roll back a batch and unrelated browser values stay private',t=>{
 const db=openStore(':memory:')
 t.after(()=>db.close())
 assert.throws(()=>db.exchange({changes:[change('setting','zh',false),change('setting','active','foo')]}))
 assert.equal(db.exchange({}).cursor,0)
 const prefs={active:'solo',lang:'ja',volume:0,positions:{demo:5},likes:['trial'],autoCard:true}
 assert.deepEqual([...preferenceRecords(prefs).keys()].sort(),['likes:trial','positions:demo','setting:autoCard'])
 applyPreference(prefs,change('likes','trial',null))
 assert.deepEqual(prefs.likes,[])
})
test('collocations support annotated phrases, Japanese particles, examples and older heading variants',()=>{
 const c=parseStudyCard({zh:'依靠',studyCard:'# 頼る（たよる）\n- **詞性：**动词\n## 例句\n**家族（かぞく）に頼（たよ）る。**\n依靠家人。\n## 常用短语搭配\n- **親（おや）に頼（たよ）る**—依靠父母\n## 常用助词搭配\n- **人＋に頼る**：表示对象。\n  例：**先生（せんせい）に頼（たよ）る。**—依靠老师。\n## 常用形式\n| 过去 | 頼った | たよった |'})
 assert.equal(c.phrases[0].reading,'おやにたよる')
 assert.equal(c.phrases[0].term,'親に頼る')
 assert.equal(c.particles.length,1)
 assert.equal(c.particles[0].examples[0].note,'依靠老师。')
 assert.equal(c.fields.pos,'动词')
 assert.equal(c.fields.example,'家族に頼る。')
 assert.equal(c.fields.translation,'依靠家人。')
 assert.equal(c.fields.forms,'过去 頼った')
 assert.equal(parseStudyCard({zh:'去',studyCard:'**常用介词搭配：**\n- 駅に行く — 去车站'}).particles[0].note,'去车站')
})
