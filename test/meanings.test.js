import test from 'node:test'
import assert from 'node:assert/strict'
import {addMeaning} from '../public/meanings.js'
import {wordInfo,wordsFor,vocabularyGroups,wordTag,verbClass,rawLine} from '../public/course.js'
import {questions} from '../public/learning.js'
import {enrichWord} from '../public/study-card.js'

test('old tokens and new imports get a short Chinese definition without losing the token data',()=>{
 const token=Object.freeze({text:'完璧',reading:'かんぺき',base:'完璧',pos:'名词'})
 const expected={...token,meaning:'完美，无可挑剔'}
 assert.deepEqual(addMeaning(token,'ja'),expected)
 assert.deepEqual(wordInfo(token,'ja'),expected)
 assert.equal(wordInfo({text:'嘘つき'},'ja').meaning,'爱说谎的人，骗子')
})

test('use a specific surface form before the dictionary form, including on legacy imports',()=>{
 assert.equal(addMeaning({text:'信じてる',base:'信じる'},'ja').meaning,'相信着，深信')
 assert.equal(addMeaning({text:'知り',base:'知る',meaning:' '},'ja').meaning,'知道，了解')
 assert.equal(addMeaning({text:'願っ',base:'願う'},'ja').meaning,'祈愿，希望')
})

test('recognize absent-mindedness without replacing the movement sense elsewhere',()=>{
 const token=wordInfo({text:'抜けてる',base:'抜ける'},'ja')
 const corrected=addMeaning(token,'ja','彼は抜けてるところがある。')
 assert.match(corrected.meaning,/迷糊/)
 assert.match(corrected.translation,/迷糊/)
 assert.equal(addMeaning(token,'ja','今トンネルを抜けてる。').meaning,'穿过')
 assert.equal(addMeaning({...token,meaning:'有些粗心'},'ja','抜けてるところ').meaning,'有些粗心')
})

test('preserve custom and lesson definitions',()=>{
 const word={text:'完璧',meaning:'尽善尽美',example:'完璧な計画だ。'}
 assert.equal(addMeaning(word,'ja'),word)
 assert.deepEqual(wordInfo(word,'ja'),word)
 const known=wordInfo({text:'君'},'ja')
 assert.match(known.meaning,/你/)
 assert.equal(addMeaning(known,'ja'),known)
})

test('English lookups are limited to English lessons',()=>{
 assert.equal(addMeaning({text:'Grace'},'ja').meaning,undefined)
 assert.equal(addMeaning({text:'Grace'},'en').meaning,'恩典，优雅')
 assert.equal(wordInfo({text:'HEART'},'en').meaning,'心，内心')
 assert.equal(addMeaning({text:'完璧'},'en').meaning,undefined)
})

test('Japanese vocabulary excludes English including cached translations without changing the lyrics',()=>{
 const english=['Oh','ＹＯＵ','you’re','re','sky-blue','B'].map(text=>({text,meaning:'旧释义',pos:'名词'}))
 const song={lang:'ja',lines:[{words:english,zh:'旧译文'},{words:[english[0],{text:'エリア',pos:'名词'},{text:'A駅',pos:'名词'}]}]}
 assert.deepEqual(wordsFor(song).map(w=>w.text),['エリア','A駅'])
 assert.equal(rawLine(song.lines[0]),english.map(w=>w.text).join(''))
 assert.equal(wordsFor({...song,lang:'en'}).length,8)
 for(const mode of ['blank','quiz','dictation']){
   const items=questions(song,mode)
   assert.ok(items.length&&items.every(q=>q.i===1))
   assert.ok(items.every(q=>!q.options?.includes('旧释义')))
 }
})

test('POS groups retain the first occurrence and sentence of each distinct base',()=>{
 const song={lang:'ja',lines:[
   {words:[{text:'読ん',base:'読む',pos:'五段动词'},{text:'空',pos:'名词'},{text:'は',pos:'助词'}]},
   {words:[{text:'読む',pos:'动词'},{text:'晴れ',pos:'名词・副词'},{text:'見る',pos:'一段动词'},{text:'好き',pos:'な形容词'},{text:'静か',pos:'形容動詞'},{text:'未分類'}]}
 ]}
 const groups=vocabularyGroups(wordsFor(song))
 assert.deepEqual(groups.map(([name,items])=>[name,items.map(w=>w.text)]),[
   ['名词',['空','晴れ']],['动词',['読ん','見る']],['形容词',['好き','静か']],['其他',['未分類']]
 ])
 assert.deepEqual(groups[1][1].map(w=>w.i),[0,1])
})

test('show Japanese verb classes on surface forms, including after card enrichment',()=>{
 const know={text:'知り',base:'知る',pos:'动词',group:'五段'}
 assert.equal(wordTag(know,'ja'),'动词（一类）')
 assert.equal(wordTag(know,'ja',true),'动词（一类）')
 assert.equal(wordTag({...know,pos:'动词（一类）'},'ja'),'动词（一类）')
 assert.equal(wordTag(know,'en'),'动词')
 const see=enrichWord({text:'見た',base:'見る',pos:'一段动词'},{fields:{pos:'动词'}})
 assert.equal(wordTag(see,'ja'),'动词（二类）')
 assert.equal(verbClass({text:'する',pos:'サ变动词'}),'三类')
 assert.equal(verbClass({text:'来た',base:'来る',pos:'动词'}),'三类')
 assert.equal(verbClass({text:'勉強する',pos:'动词'}),'三类')
 assert.equal(verbClass({text:'帰る',pos:'动词'}),'')
 assert.equal(verbClass({text:'静か',pos:'形容动词'}),'')
 assert.equal(verbClass({text:'静か',pos:'な形容词（形动词）'}),'')
})

test('unknown terms, punctuation and inherited object properties remain untranslated',()=>{
 for(const text of ['。','未知の単語','constructor','__proto__']){
   const token={text}
   assert.equal(addMeaning(token,'ja'),token)
 }
})
