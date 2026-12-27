import test from 'node:test'
import assert from 'node:assert/strict'
import {translationResult} from '../insea.js'
import {parseStudyCard,studyNotes,enrichWord,readingParts,focusParts,fetchCard,fetchWordCard,cardTerm} from '../public/study-card.js'
import {fillChinese} from '../public/translation.js'

test('accept the optional Markdown output and keep trace data out of a word and its notes',()=>{
 const study_card=`## 静か（しずか）
**词头：**静か（しずか）｜な形容词
**释义：**安静，无声。
**例句：**夜（よる）は静（しず）かです。
**中文：**夜晚很安静。
**近义词、反义词：**
- 近义词：穏やか（おだやか）— 平静
- 反义词：騒（さわ）がしい — 吵闹
| 中文标签 | 日语写法 | 假名读法 |
|---|---|---|
| 否定 | 静かではない | しずかではない |`
 const result=translationResult({data:{status:'succeeded',outputs:{translation:'安静',study_card,extra:'ignored'}}})
 assert.deepEqual(result,{zh:'安静',source:'insea',studyCard:study_card})
 const c=parseStudyCard(result)
 assert.equal(c.fields.pos,'な形容词')
 assert.equal(c.fields.example,'夜は静かです。')
 assert.equal(c.fields.translation,'夜晚很安静。')
 assert.equal(c.fields.syn,'穏やか（平静）')
 assert.equal(c.fields.ant,'騒がしい（吵闹）')
 assert.equal(c.readings.get('騒がしい'),'さわがしい')
 assert.equal(c.fields.forms,'否定 静かではない')
 const edited=enrichWord({text:'静か',meaning:'静谧',example:'自定义例句'},c,true)
 assert.equal(edited.meaning,'静谧')
 assert.equal(edited.example,'自定义例句')
 assert.equal(edited.translation,undefined)
})
test('a noun card does not replace a conjugated verb with the same spelling',async t=>{
 const requested=[]
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
   const {phrase}=JSON.parse(opts.body)
   requested.push(phrase)
   const verb=phrase==='見える'
   return Response.json({zh:verb?'看得见':'面子',studyCard:'词性：'+(verb?'动词':'名词')})
 })
 const w={text:'見え',pos:'动词',group:'一段',base:'見える'}
 assert.equal((await fetchWordCard(w)).fields.pos,'动词')
 assert.equal(cardTerm(w),'見える')
 assert.equal((await fetchWordCard({text:'見え',pos:'名词'})).fields.pos,'名词')
 assert.deepEqual(requested,['見え','見える'])
})
test('standalone example, related words and safe fallback when Markdown labels differ',()=>{
 const c=parseStudyCard({zh:'完美',studyCard:`## 完璧（かんぺき）
**词性：**名词・な形容词
**例句：**
完璧（かんぺき）な計画（けいかく）です。
这是个完美的计划。
**近义词：**完全（かんぜん）— 完全
**反义词：**不完全（ふかんぜん）— 不完整`})
 assert.equal(c.fields.example,'完璧な計画です。')
 assert.equal(c.fields.translation,'这是个完美的计划。')
 assert.equal(c.fields.syn,'完全（完全）')
 assert.equal(c.fields.ant,'不完全（不完整）')
 assert.ok(!studyNotes('<img onerror=1>',v=>v.replaceAll('<','&lt;')).includes('<img'))
 assert.deepEqual(parseStudyCard({zh:'补译'}).fields,{meaning:'补译'})
})
test('an unlabeled list does not imply the second term is an antonym',()=>{
 const list='**近义词、反义词：**\n- 完全（かんぜん）— 完全\n- 非の打ち所がない（ひのうちどころがない）— 无可挑剔\n- 不完全（ふかんぜん）— 不完美'
 const c=parseStudyCard({zh:'完美',studyCard:'## 完璧（かんぺき）\n'+list})
 assert.equal(c.fields.ant,'不完全（不完美）')
 assert.equal(c.relatedTerms[0].kind,'syn')
 const unknown=parseStudyCard({zh:'未知',studyCard:list})
 assert.equal(unknown.fields.ant,undefined)
 assert.equal(unknown.relatedTerms.length,3)
})
test('cached Markdown groups examples under their particle and skips a separate kana line',()=>{
 const response={schema:2,zh:'弄乱',studyCard:[
   '## 荒らす（あらす）','### 例句','畑を荒らした。','（はたけを あらした。）','糟蹋了田地。',
   '### 常用短语搭配','- **畑を荒らす（はたけをあらす）**—糟蹋田地',
   '### 常用助词搭配','- **名词＋を荒らす**：表示对象。  ',
   '  猫（ねこ）が畑（はたけ）を荒らした。—猫糟蹋了田地。',
   '- **場所＋で**：表示场所。','  公園（こうえん）で — 在公园',
   '### 常用形式','| 过去 | 荒らした | あらした |'
 ].join('\n')}
 const c=parseStudyCard(JSON.parse(JSON.stringify(response)))
 assert.equal(c.fields.example,'畑を荒らした。')
 assert.equal(c.fields.translation,'糟蹋了田地。')
 assert.equal(c.readings.get(c.fields.example),'はたけを あらした。')
 assert.deepEqual(readingParts('畑を荒らす','はたけをあらす'),[{text:'畑',reading:'はたけ'},{text:'を'},{text:'荒',reading:'あ'},{text:'らす'}])
 assert.equal(readingParts('畑を荒らす','はたけにあらす'),null)
 assert.equal(c.phrases[0].reading,'はたけをあらす')
 assert.equal(c.particles.length,2)
 assert.equal(c.particles[0].examples[0].term,'猫が畑を荒らした。')
 assert.equal(c.particles[1].examples[0].note,'在公园')
})
test('automatic lookup shares a pending request, and reuses the full card',async t=>{
 const request=t.mock.method(globalThis,'fetch',async (url,options)=>{
   assert.equal(url,'/api/translate')
   assert.deepEqual(JSON.parse(options.body),{lang:'ja',phrase:'勉強'})
   return Response.json({zh:'学习',studyCard:'## 常用短语搭配\n- 勉強する — 学习'})
 })
 const [a,b]=await Promise.all([fetchCard('勉強'),fetchCard('勉強')])
 assert.equal(a,b)
 assert.equal(a.phrases[0].note,'学习')
 assert.equal(await fetchCard('勉強'),a)
 assert.equal(request.mock.callCount(),1)
})
test('numbered InSea cards treat star bullets as separate pairings and associate nested examples',()=>{
 const c=parseStudyCard({zh:'词',studyCard:[
   '1. **词头**：言葉（ことば）｜名词。释义：语言。',
   '2. **例句**：','   * 言葉を選ぶ。','   * （斟酌措辞。）',
   '3. **近义词、反义词**：','   * 近义词：単語（たんご）— 单词；発言（はつげん）— 发言',
   '4. **常用短语搭配**：','   * 言葉遣い（ことばづかい）：措辞','   * 言葉を交わす（ことばをかわす）：交谈',
   '5. **常用助词搭配**：','   * 言葉 + を + 动词：表示对象。','     * 实例：言葉を選ぶ（斟酌措辞）。',
   '   * 言葉 + に + する：化为言语。','     * 例句：言葉にする。（表达出来。）',
   '6. **常用形式**：','   * 名词'
 ].join('\n')})
 assert.equal(c.fields.pos,'名词')
 assert.equal(c.fields.meaning,'语言。')
 assert.equal(c.fields.translation,'斟酌措辞。')
 assert.equal(c.relatedTerms[0].value,'発言（发言）')
 assert.deepEqual(c.phrases.map(r=>r.term),['言葉遣い','言葉を交わす'])
 assert.deepEqual(c.particles.map(r=>r.examples[0].note),['斟酌措辞','表达出来。'])
})
test('separates Japanese phrases, Chinese definitions and usage notes in word cards',()=>{
 const c=parseStudyCard({zh:'面子',studyCard:[
   '常用短语搭配：',
   '- 見えを切る | 摆架子、摆姿态（源自歌舞伎术语）',
   '- 見えを張る｜死要面子、摆阔',
   '常用助词搭配：',
   '- 〜に無敵（对……无敌）：表示在某一领域实力最强。',
   '  例句：彼は恋愛に関しては無敵だ。— 他在恋爱方面是无敌的。'
 ].join('\n')})
 assert.deepEqual(c.phrases.map(p=>p.term),['見えを切る','見えを張る'])
 assert.equal(c.phrases[1].note,'死要面子、摆阔')
 const [usage]=c.particles
 assert.equal(usage.meaning,'对……无敌')
 assert.equal(usage.note,'表示在某一领域实力最强。')
 assert.equal(usage.examples[0].note,'他在恋爱方面是无敌的。')
})
test('focus stays on the headword as kana arrive without splitting compound readings',()=>{
 const text='見えを張ると見えが変わる'
 const word={text:'見え'}
 for(const parts of [[{text}],readingParts(text,'みえをはるとみえがかわる')]){
   const marked=focusParts(parts,word)
   assert.equal(marked.map(p=>p.text).join(''),text)
   assert.equal(marked.filter(p=>p.focus).map(p=>p.text).join(''),'見え見え')
   assert.deepEqual(marked.filter(p=>p.reading).map(p=>p.reading),parts.filter(p=>p.reading).map(p=>p.reading))
 }
 assert.deepEqual(focusParts([{text:'無敵',reading:'むてき'}],{text:'敵'}),[{text:'無敵',reading:'むてき'}])
})
test('full song enrichment matches notes by exact source sentence only',async()=>{
 const lines=['こんにちは。','元気ですか。'].map(text=>({words:[{text}]}))
 await fillChinese(lines,{translate:async()=>({zh:'[00:00.00]你好。\n[00:01.00]你好吗？',studyCard:'## ① こんにちは。\n语法说明\n## ② 其他句子\n无关信息'})})
 assert.equal(lines[0].studyCard,'## ① こんにちは。\n语法说明')
 assert.equal(lines[1].studyCard,undefined)
})
