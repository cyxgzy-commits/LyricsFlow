import {addMeaning,isEnglishText} from './meanings.js'

export const languages = {
 ja:{name:'日语',locale:'ja-JP',flag:'jp',readings:true,placeholder:'[00:00.00] 夏の風が吹く | 夏风吹来'},
 en:{name:'英语',locale:'en-US',flag:'us',readings:false,placeholder:'[00:00.00] The sky is blue | 天空是蓝色的'}
}
export const demoId='summer'
const verses=[
 ['夕暮れ の 空 に 星 が ひとつ','黄昏的天空中，有一颗星星','名词＋に','表示存在的地点','「空に」指出星星所在的位置。句末省略了「ある」，让画面停在一颗星星上。','夕暮れの空=黄昏的天空|空に=在天空中|星がひとつ=一颗星星'],
 ['いつも の 駅 で 君 を 待ってる','我在老地方的车站等你','～てる','正在做某事','口语里「待っている」常省略「い」。动词「待つ」变成て形「待って」，再加「いる」表示动作正在持续。','いつもの=平常的|いつもの駅=平时去的车站|駅で=在车站|君を待ってる=正在等你'],
 ['夏 の 風 が そっと 髪 を 揺らす','夏日的风，轻轻吹动我的发梢','名词＋の＋名词','用前面的名词修饰后面的名词','「夏の風」是夏日的风。「が」标出吹动头发的是风，「を」标出受到动作影响的是头发。','夏の風=夏日的风|風が=风（作主语）|髪を揺らす=吹动头发|そっと髪を揺らす=轻轻吹动头发'],
 ['遠く で 電車 の 音 が する','远处传来了电车的声音','～がする','感受到声音、气味等','「音がする」表示听到声音，不强调谁在听。也可以说「いい匂いがする」，意思是闻到香味。','遠くで=在远处|電車の音=电车的声音|音がする=传来声音|電車の音がする=传来电车的声音'],
 ['改札 を 抜けて 君 が 笑う','你穿过检票口，笑了起来','动词て形','连接先后发生的动作','「抜ける」去掉「る」加「て」，连接后面的「笑う」。这里的「を」标记经过的地方。','改札を抜けて=穿过检票口|君が笑う=你笑了'],
 ['二人 の 影 が 長く 伸びる','我们俩的影子越拉越长','い形容词＋く','修饰后面的动作','「長い」去掉「い」再加「く」，说明影子伸展的状态。类似的用法有「速く走る」，跑得快。','二人の影=两个人的影子|長く伸びる=拉得很长'],
 ['青い 橋 を 渡り ながら','一边走过那座蓝色的桥','～ながら','一边……一边……','用「渡ります」去掉「ます」后的部分接「ながら」。同一个人同时做两个动作，主要动作在下一句。','青い橋=蓝色的桥|橋を渡りながら=一边过桥|渡りながら=一边渡过'],
 ['明日 の 話 を しよう','一边聊聊明天的事吧','～しよう','邀请对方一起做某事','「しよう」是「する」的意志形。「話をする」是聊天，「話をしよう」是亲近自然的邀请。','明日の話=明天的事|話をしよう=一起聊聊吧'],
 ['信号 が 赤 に 変わっても','就算信号灯变成红色','～ても','即使……也……','「変わる」的て形是「変わって」，加「も」表示让步，后面的心情不会因为红灯而改变。','信号が=信号灯（作主语）|赤に変わっても=即使变成红色'],
 ['今日 は 少し うれしい','今天的我却有一点开心','～は','提出话题或形成对比','「今日」后加「は」，带出今天和往常的不同。「少し」修饰「うれしい」，把喜悦说得很轻。','今日は=今天呢|少しうれしい=有一点开心'],
 ['帰り道 を 遠回り しよう','回家的路，我们绕远一点吧','名词＋する','把动作名词变成动词','「遠回りする」就是绕远路。这里把「する」变成「しよう」，表达想和对方一起绕路的心情。','帰り道を=在回家的路上|遠回りしよう=一起绕远一点吧'],
 ['もう 少し 君 と いたい','想再和你多待一会儿','～たい','想做某事','「いる」的ます形是「います」，去掉「ます」加「たい」就是「いたい」。这里的「と」表示陪伴。','もう少し=再一会儿|君と=和你一起|君といたい=想和你待在一起']
]
const vocabulary=`
夕暮れ|ゆうぐれ|名词|黄昏，傍晚|夕暮れの川は静かだ。|傍晚的河面很安静。|夕方（傍晚）|夜明け（黎明）
空|そら|名词|天空|窓から空を見る。|从窗户望向天空。|大空（广阔的天空）|地上（地面，空间对比）
星|ほし|名词|星星|星がきれいだね。|星星真美啊。|星々（群星）
ひとつ|ひとつ|数量词|一个，一颗|りんごをひとつください。|请给我一个苹果。|一個（一个）
いつも|いつも|副词|平时，总是|いつもここに座る。|我总是坐在这里。|普段（平日）|たまに（偶尔）
駅|えき|名词|车站|駅まで歩こう。|走到车站吧。|停車場（车站）
君|きみ|代词|你，亲近的称呼|君の声が聞こえる。|能听到你的声音。|あなた（你，语气不同）
待ってる|まってる|五段动词|等待，正等着|ここで友達を待つ。|我在这里等朋友。|待ち受ける（等候）||待つ
夏|なつ|名词|夏天|夏が来た。|夏天来了。|夏季（夏季）|冬（冬天）
風|かぜ|名词|风|海から風が吹く。|风从海上吹来。|そよ風（微风）|無風（无风状态）
そっと|そっと|副词|轻轻地，悄悄地|そっとドアを閉める。|轻轻关上门。|静かに（轻轻地）|乱暴に（粗暴地）
髪|かみ|名词|头发|髪を短く切った。|把头发剪短了。|髪の毛（头发）
揺らす|ゆらす|五段动词|使摇动，轻轻摇晃|風が木の枝を揺らす。|风吹动树枝。|揺り動かす（摇动）|固定する（固定，语义对比）
遠く|とおく|名词・副词|远处，远方|遠くに山が見える。|能看见远处的山。|遠方（远方）|近く（附近）
電車|でんしゃ|名词|电车，电气列车|電車で学校に行く。|我坐电车上学。|列車（列车，范围更广）
音|おと|名词|声音，声响|雨の音が好きだ。|我喜欢下雨的声音。|響き（声响）|無音（无声）
する|する|サ变动词|做，产生某种感觉|甘い香りがする。|闻到甜甜的香气。|行う（做，限动作义）
改札|かいさつ|名词|检票，检票口|改札の前で会おう。|在检票口前见吧。|改札口（检票口）
抜けて|ぬけて|一段动词|穿过，走出|森を抜けると海が見える。|穿过树林就能看到海。|通り抜ける（穿过）||抜ける
笑う|わらう|五段动词|笑，露出笑容|妹が楽しそうに笑う。|妹妹开心地笑了。|ほほ笑む（微笑）|泣く（哭）
二人|ふたり|数量词|两个人|二人で映画を見た。|两个人一起看了电影。|両人（两人）
影|かげ|名词|影子|壁に影が映る。|墙上投出影子。|人影（人影）|光（光，语义对比）
長く|ながく|い形容词|长，长久地|長い手紙を書いた。|我写了一封长信。|長め（偏长）|短い（短）|長い
伸びる|のびる|一段动词|伸展，变长|髪が伸びた。|头发长长了。|延びる（延长）|縮む（缩短）
青い|あおい|い形容词|蓝色的|青い鳥を見つけた。|发现了一只蓝色的鸟。|青色の（蓝色的）
橋|はし|名词|桥|川に橋が架かっている。|河上架着一座桥。|橋梁（桥梁）
渡り|わたり|五段动词|渡过，横穿|横断歩道を渡る。|走过人行横道。|横切る（横穿）||渡る
明日|あした|名词|明天|明日は晴れるかな。|明天会放晴吗？|明日（あす，偏正式）|昨日（昨天）
話|はなし|名词|谈话，故事，事情|面白い話を聞いた。|听了个有趣的故事。|物語（故事）
しよう|しよう|サ变动词|一起做吧|ここで休憩しよう。|在这里休息吧。|しましょう（礼貌邀请）||する
信号|しんごう|名词|信号，交通信号灯|信号をよく見てね。|要看好信号灯哦。|信号機（信号灯）
赤|あか|名词|红色|赤がいちばん好きだ。|我最喜欢红色。|赤色（红色）
変わっても|かわっても|五段动词|变化，即使改变|季節が変わる。|季节更替。|変化する（变化）|変わらない（不变）|変わる
今日|きょう|名词|今天|今日は休みです。|今天休息。|本日（今日，正式）
少し|すこし|副词|稍微，一点|少し休もう。|稍微休息一下吧。|ちょっと（一点）|たくさん（很多）
うれしい|うれしい|い形容词|高兴，开心|会えてうれしい。|很高兴见到你。|喜ばしい（可喜的）|悲しい（悲伤）
帰り道|かえりみち|名词|归途，回家的路|帰り道にパンを買った。|我在回家路上买了面包。|帰路（归途）|行き道（去时的路）
遠回り|とおまわり|名词・サ变|绕远，绕远路|公園まで遠回りする。|绕远路去公园。|回り道（绕路）|近道（近路）
もう|もう|副词|再，还，已经|もう一度聞きたい。|想再听一次。|さらに（再）
いたい|いたい|一段动词|想待着，想在一起|ずっとここにいたい。|想一直待在这里。|滞在したい（想停留）||いる
の|の|助词|连接名词，表示修饰或所属|私の本です。|是我的书。
に|に|助词|表示地点、目标或时间|机に本がある。|桌上有书。
が|が|助词|提示主语|雨が降る。|下雨了。
を|を|助词|标记动作的对象或经过的地点|水を飲む。|喝水。
で|で|助词|表示动作地点或方式|家で読む。|在家读。
ながら|ながら|接续助词|一边……一边……|歌いながら歩く。|边唱边走。
は|は|助词|提示话题，读作 wa|私は学生です。|我是学生。
と|と|助词|和，与|友達と行く。|和朋友去。
夜|よる|名词|夜晚|静かな夜だ。|是个安静的夜晚。|夜間（夜间）|昼（白天）
駆ける|かける|一段动词|奔跑，快跑|草原を駆ける。|在草原上奔跑。|走る（跑）|立ち止まる（停下）
愛|あい|名词|爱|愛を伝える。|表达爱意。|愛情（爱情）|憎しみ（憎恨）
夢|ゆめ|名词|梦，梦想|夢を見た。|做了一个梦。||現実（现实）
雨|あめ|名词|雨|雨が降る。|下雨了。||晴れ（晴天）
私|わたし|代词|我|私は本を読む。|我读书。
僕|ぼく|代词|我|僕の番だ。|轮到我了。
桜|さくら|名词|樱花|桜が咲く。|樱花开了。
好き|すき|な形容词|喜欢|音楽が好きです。|我喜欢音乐。||嫌い（讨厌）
見る|みる|一段动词|看|空を見る。|仰望天空。
行く|いく|五段动词|去，前往|海へ行く。|去海边。
歩く|あるく|五段动词|步行|道を歩く。|走在路上。|歩む（走）
会う|あう|五段动词|见面|友達に会う。|见朋友。
心|こころ|名词|心，内心|心に残る。|留在心中。
笑顔|えがお|名词|笑脸|笑顔で答えた。|微笑着回答。
手|て|名词|手|手をつなぐ。|牵手。
世界|せかい|名词|世界|世界は広い。|世界很大。
声|こえ|名词|嗓音，人声|声が聞こえる。|听得到人声。
光|ひかり|名词|光，光亮|光が差す。|光照进来。||闇（黑暗）
花|はな|名词|花|花を飾る。|用花装饰。
時間|じかん|名词|时间|時間がある。|有时间。
大丈夫|だいじょうぶ|な形容词|没事，没关系|もう大丈夫です。|已经没事了。
ありがとう|ありがとう|感叹词|谢谢|いつもありがとう。|谢谢你一直以来的照顾。
`
const dict=new Map()
for(const row of vocabulary.trim().split('\n')){
 const [text,reading,pos,meaning,example,translation,syn='',ant='',base=text]=row.split('|')
 const word={text,reading,pos,meaning,example,translation,syn,ant,base}
 dict.set(text,word)
 if(!dict.has(base)) dict.set(base,{...word,text:base,reading:'',meaning:meaning.split('，')[0]})
}
export function wordInfo(raw,lang){
 if(lang!=='ja')return addMeaning({base:raw.text,...raw},lang)
 const known=dict.get(raw.text)||dict.get(raw.base)
 const w={...known,...raw}
 if(known){
   w.pos=known.pos;w.reading=raw.reading||known.reading;w.base=known.base
   if(raw.text!==known.text && !raw.reading)w.reading=''
 }
 return addMeaning(w,lang)
}
export function forms(w){
 if(w.forms)return w.forms
 let b=w.base||w.text, p=w.pos||''
 if(p==='名词・サ变')b+='する'
 if(p.includes('い形容词')&&b.endsWith('い')){
   const root=b==='いい'?'よ':b.slice(0,-1)
   return '否定 '+root+'くない　过去 '+root+'かった　过去否定 '+root+'くなかった　て形 '+root+'くて　副词 '+root+'く　假定 '+root+'ければ'
 }
 if(p==='名词'||p==='代词'||p.includes('な形容词')){
   return '肯定 '+b+'だ　礼貌 '+b+'です　否定 '+b+'ではない　过去 '+b+'だった　过去否定 '+b+'ではなかった　假定 '+b+'なら'
 }
 return Object.entries(conjugations({...w,base:b})).map(([label,value])=>label+' '+value).join('　')
}

// Cards and drills use the same dictionary form, independent of the wording in a cached card.
export function conjugations(w){
 const b=w.base||w.text,type=verbClass(w)
 let i,a,e,o,te,ta,can,passive,cause,order
 const stem=b.slice(0,-1),end=b.slice(-1)
 if(b==='ある'||b==='有る'||b==='在る'){
   return {'ます形':stem+'ります','ない形':'ない','て形':stem+'って','た形':stem+'った','假定':stem+'れば'}
 }
 if(b.endsWith('する')&&type!=='一类'){
   const s=b.slice(0,-2);i=a=s+'し';e=s+'すれ';o=s+'しよう';te=s+'して';can=s+'できる';passive=s+'される';cause=s+'させる';order=s+'しろ'
 }else if(type==='三类'&&(b.endsWith('来る')||b==='くる')){
   const kana=b==='くる'
   i=kana?'き':stem;a=kana?'こ':stem;e=stem+'れ';o=a+'よう';te=i+'て';can=passive=a+'られる';cause=a+'させる';order=a+'い'
 }else if((type==='二类'||w.group==='一段')&&end==='る'){
   i=a=stem;e=stem+'れ';o=stem+'よう';te=stem+'て';can=passive=stem+'られる';cause=stem+'させる';order=stem+'ろ'
 }else if((type==='一类'||w.group==='五段')&&'うくぐすつぬぶむる'.includes(end)){
   const x='うくぐすつぬぶむる'.indexOf(end)
   i=stem+'いきぎしちにびみり'[x];a=stem+'わかがさたなばまら'[x];e=stem+'えけげせてねべめれ'[x]
   o=stem+'おこごそとのぼもろ'[x]+'う'
   te=stem+(/行く$|^いく$/.test(b)?'って':/^(問|請|乞|厭)う$/.test(b)?'うて':['って','いて','いで','して','って','んで','んで','んで','って'][x])
   can=e+'る';passive=a+'れる';cause=a+'せる';order=e
   if(/(?:くださる|下さる|なさる|いらっしゃる|おっしゃる|仰る|ござる)$/.test(b))order=i=stem+'い'
 }else return {}
 ta=te.slice(0,-1)+(te.endsWith('で')?'だ':'た')
 return {'ます形':i+'ます','礼貌否定':i+'ません','礼貌过去':i+'ました','礼貌过去否定':i+'ませんでした',
   'ない形':a+'ない','过去否定':a+'なかった','て形':te,'た形':ta,'进行 / 状态':te+'いる','意志':o,'假定':e+'ば',
   '条件':ta+'ら','可能':can,'被动':passive,'使役':cause,'使役被动':cause.slice(0,-1)+'られる','命令':order,'禁止':b+'な','愿望':i+'たい'}
}
export const demo={
 id:demoId,lang:'ja',title:'夏の帰り道',artist:'Sora',duration:60,
 lines:verses.map(([sentence,zh,name,meaning,detail,phrases],i)=>({
   time:i*5,words:sentence.split(' ').map(text=>dict.get(text)),zh,grammar:{name,meaning,detail},
   phrases:Object.fromEntries(phrases.split('|').map(t=>t.split('=')))
 }))
}
export const rawLine=l=>l.words.map(w=>w.text).join('')
export const useful=(w,lang)=>/[\p{L}\p{N}]/u.test(w.text)&&!['助词','接续助词','助动词','符号'].includes(w.pos)&&
 !(lang==='ja'&&isEnglishText(w.text))
export function wordsFor(song){
 const slots=new Map()
 song.lines.forEach((l,i)=>l.words.forEach(w=>{
   if(useful(w,song.lang)&&!slots.has(w.base||w.text))slots.set(w.base||w.text,{...w,i})
 }))
 return [...slots.values()]
}

// Group by the primary part of speech. Keep the original forms and tags on the word cards.
const wordClasses=['名词','动词','形容词','副词','代词','数量词','连体词','接续词','感叹词','拟声词','接头词','接尾词','句型','其他']
export function wordClass(word){
 const tag=(word.pos||'').split(/[・·、，,\/（(]/,1)[0].trim().replaceAll('詞','词').replaceAll('動','动')
 if(/形容动词|形动词/.test(tag))return '形容词'
 if(/代名词/.test(tag))return '代词'
 if(/感动词|フィラー/.test(tag))return '感叹词'
 if(/助动词/.test(tag))return '其他'
 if(/数词|量词/.test(tag))return '数量词'
 return wordClasses.find(name=>tag.includes(name))||'其他'
}
export function verbClass(word){
 if(wordClass(word)!=='动词')return ''
 // Trust conjugation metadata before the spelling. 知る and 見る both end in る.
 for(const hint of [word.group,word.pos]){
   if(/五段|[一1１]类/.test(hint))return '一类'
   if(/一段|[二2２]类/.test(hint))return '二类'
   if(/[サカさか][变変]|[三3３]类|不规则/.test(hint))return '三类'
 }
 const base=word.base||word.text
 if(/(?:する|来る|^くる)$/.test(base))return '三类'
 if(/[うくぐすつぬぶむ]$/.test(base))return '一类'
 return ''
}
export function wordTag(word,lang,compact=false){
 const pos=word.pos||''
 const type=lang==='ja'&&verbClass(word)
 if(type){
   if(compact)return '动词（'+type+'）'
   if(/[一二三1-3１-３]类/.test(pos))return pos
   return pos.replace(/动词|動詞/,'动词（'+type+'）')
 }
 return compact&&pos.length>8?pos.split(/[（(，、；・]/,1)[0]:pos
}
export function vocabularyGroups(words){
 const groups=new Map(wordClasses.map(name=>[name,[]]))
 for(const word of words)groups.get(wordClass(word)).push(word)
 return [...groups].filter(([,items])=>items.length)
}
