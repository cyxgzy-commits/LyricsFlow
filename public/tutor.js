import {forms} from './course.js'
import {attachChat} from './chat.js'

const yuku=['两种读法','いく','ゆく','「行く」有两种读法。日常对话更常用「いく」，歌词和书面语也常用「ゆく」，读来更有抒情感。这里没有发生连读或省音。']
const readings={
 'ゆく':yuku,'いく':yuku,
 '明日':['同字异读','あした','あす','两者都指明天。「あした」常用于日常对话，「あす」也常见于播报和歌词。「みょうにち」更正式。'],
 '信じてる':['口语省略','しんじている','しんじてる','「ている」在口语中常省去中间的「い」，仍然是持续相信的状态。写正式文章时可恢复为「信じている」。'],
 '待ってる':['口语省略','まっている','まってる','「待っている」省去「い」，意思还是正在等。'],
 'してた':['口语省略','していた','してた','「していた」省去了「い」，过去的状态由「た」保留。'],
 '信じれない':['口语省略','しんじられない','しんじれない','一段动词的可能形在口语中有时省略「ら」，叫「ら抜き言葉」。考试和正式书写用「信じられない」。'],
 'そのたんび':['口语变体','そのたび','そのたんび','「たび」中间多了一个「ん」，意思仍是每一次。「たんび」偏口语，正式场合用「たび」。'],
 'んだ':['口语缩约','のだ','んだ','「の」缩成「ん」，常用来解释原因、补充背景或说出自己的心情。'],
 'って':['口语引用','と','って','说话时可以用「って」引出别人说的话。正式转述时通常用「と」接「言う」。'],
 'は':['助词读法','は','わ','当「は」是提示话题的助词时读 wa，写法仍是「は」。'],
 'へ':['助词读法','へ','え','表示方向的助词「へ」读作 e。'],
 'を':['助词读法','を','お','作助词时，「を」在现代标准日语里通常读作 o。']
}
const particles={'は':'わ','へ':'え','を':'お'}
export function pronunciation(w){
 return (w.pos==='助词'&&particles[w.text])||w.reading||w.text
}
export function readingTip(w){
 if(Object.hasOwn(particles,w.text)&&w.pos!=='助词')return null
 if(w.text==='行く')return yuku
 if(w.spoken==='i'&&w.reading){
   const full=w.reading.slice(0,-1)+'い'+w.reading.slice(-1)
   return ['口语省略',full,w.reading,'「'+w.text.slice(0,-1)+'い'+w.text.slice(-1)+'」在口语里省略了「い」。结尾的「る」表示非过去，「た」表示过去。']
 }
 if(w.spoken==='ra'&&w.reading){
   const full=w.reading.slice(0,-3)+'られない'
   return ['口语省略',full,w.reading,'「'+w.text.slice(0,-3)+'られない」口语中有时省略「ら」，表示做不到。正式场合保留「ら」。']
 }
 if(Object.hasOwn(readings,w.text))return readings[w.text]
 if(w.text.endsWith('てる')&&w.base?.endsWith('る')&&w.text!==w.base&&w.reading?.endsWith('てる')){
   return ['口语省略',w.reading.slice(0,-1)+'いる',w.reading,'「ている」在会话中常省去中间的「い」，表示动作正在进行或状态持续。']
 }
 return null
}

const steps={
 'しまいたくて':[
  ['忘れる → 忘れて','一段动词去掉「る」加「て」。第一个「て」把“忘记”接到后面的补助动词上。'],
  ['忘れて＋しまう','「～てしまう」强调把事情做完。这里是把那些事彻底忘掉，语境里不一定含有后悔。'],
  ['しまう → しまい＋たい','「しまう」是五段动词，接「たい」时词尾「う」变为「い」。「たい」表示想要，愿望指向整个“彻底忘掉”。'],
  ['たい → たくて','「たい」像い形容词一样变化。去掉末尾的「い」再加「くて」，把愿望接到下一动作上。结合后面的“封存”，可理解成“因为想彻底忘掉，所以……”。']
 ],
 '笑えなくなっていた':[
  ['笑う → 笑える','五段动词变可能形，表示能笑出来。'],['笑える → 笑えない','可能形变否定，表示笑不出来。'],
  ['笑えない → 笑えなくなる','「ない」变成「なく」再接「なる」，表示从原来能笑变成笑不出来。'],['なる → なっていた','「なる」的て形加「いた」，回顾当时已经形成并持续的状态。']
 ],
 '信じていたい':[['信じる → 信じて','一段动词去掉「る」接「て」。'],['信じて＋いる','保持相信的状态。'],['いる → い＋たい','把愿望加在持续状态上。和「信じたい」相比，多了“想一直相信下去”的意思。']],
 '信じれない':[['信じる → 信じられる','一段动词去「る」加「られる」，这里表示能够相信。'],['信じられる → 信じられない','去掉最后的「る」加「ない」，表示无法相信。'],['信じられない → 信じれない','口语中省略「ら」。和「信じない」的“不相信”有区别。']],
 '見つけられる':[['見つける → 見つけ','一段动词去掉「る」。'],['見つけ＋られる','同一个形式可以表示被动或可能。这里在说具备找到某物的可能，所以译作“能找到”。']],
 '分かり合える':[['分かる → 分かり','五段动词取连用形。'],['分かり＋合う','「合う」表示双方相互做这个动作。'],['分かり合う → 分かり合える','末尾的「う」变成「える」，表示能互相理解。']],
 '零れそう':[['零れる → 零れ','去掉一段动词词尾「る」。'],['零れ＋そう','接连用形是“眼看就要洒出来”。若用「零れるそうだ」，则变成“听说会洒出来”。']],
 '忘れて':[['忘れる → 忘れて','一段动词去「る」接「て」。'],['忘れて＋しまう','这里的「て」把“忘记”和表示彻底完成的「しまう」接起来。'],['しまい＋たい → しまいたくて','表达想彻底忘掉的愿望，再通过「くて」引出后面的动作。']],
 '離さないで':[['離す → 離さない','五段动词把「す」变成「さ」再接「ない」。'],['離さない＋で','用于请求对方别做某事。补上「ください」会更礼貌。']],
 'いよう':[['いる → い','一段动词去掉「る」。'],['い＋よう','意志形用于提出一起做某件事的邀请。这里是邀请对方待在一起。']],
 '釣られて':[['釣る → 釣られる','五段动词变被动，这里引申为受到别人的影响。'],['釣られる → 釣られて','用て形连接下一动作，表示不知不觉也跟着做了。']],
 '差し伸べて':[['差し伸べる → 差し伸べて','一段动词变为て形。'],['～て＋くれた','「くれる」的过去式表示对方为我做了某事，带出受益的视角。']],
 '繋いだ':[['繋ぐ → 繋いだ','「ぐ」结尾的五段动词，过去式变成「いだ」，て形则是「いで」。'],['た形＋名词','放在名词之前，描述先前已经发生的动作。']],
 '沈み出した':[['沈む → 沈み','五段动词变成连用形。'],['沈み＋出す → 沈み出した','「出す」在这里标志动作开始，「した」表示过去。']],
 '怖くない':[['怖い → 怖く','い形容词去掉「い」加「く」。'],['怖く＋ない','用「ない」否定，结合语境可以是“不可怕”或“我不怕”。']],
 'してた':[['する → して','「する」的て形不规则，直接变成「して」。'],['して＋いた → してた','「いた」是「いる」的过去式。这里省略「い」，形容当时的神情。']],
 '信じてる':[['信じる → 信じて','去掉「る」再接「て」。'],['信じて＋いる → 信じてる','「いる」表示状态持续。口语省掉「い」，仍有“一直相信”的语感。']],
 '言いたい':[['言う → 言い','把五段动词变为连用形。'],['言い＋たい','「たい」接连用形表示说话人的愿望。否定形式是「言いたくない」。']]
}
export function breakdown(w,line=''){
 if(w.text==='忘れて'&&!line.includes('忘れてしまいたくて'))return steps[w.text].slice(0,1)
 if(w.text==='しまいたくて'&&!line.includes('忘れてしまいたくて'))return [
   ['～て＋しまう','表示完成前面的动作，有时带有遗憾的语气。'],
   ['しまう → しまい＋たい','五段动词用连用形接「たい」，表达想要完成的愿望。'],
   ['たい → たくて','像い形容词一样把「い」换成「くて」，再接后文。']
 ]
 if(Object.hasOwn(steps,w.text))return steps[w.text]
 if(w.spoken==='i')return [[w.text.slice(0,-1)+'い'+w.text.slice(-1)+' → '+w.text,'省略「い」后，动作或状态的时态不变。']]
 if(w.spoken==='ra')return [[w.base+' → '+w.text.slice(0,-3)+'られない → '+w.text,'一段动词去「る」接「られない」，口语里有时省略「ら」。']]
 if(inContext(w,line)){
   if(line.includes('溶けて'))return [['溶ける → 溶けて','一段动词去掉「る」再接「て」。'],['溶けて＋'+w.text,'这里描述融化不断进行，可以译为“一点点融化”。「いく」和「ゆく」都能表达这层意思。']]
   if(line.includes('落ちて'))return [['落ちる → 落ちて','一段动词去掉「る」再接「て」。'],['落ちて＋'+w.text,'突出不断往下落的过程。这里的「ゆく」是补助动词。']]
   return [['动词て形＋'+w.text,'前面是移动动作时，常表示向远处而去。前面表示变化时，常表示变化持续下去。']]
 }
 const tags=[['ていた','描述当时正在发生的动作或持续的状态。'],['ている','表示动作正在进行或结果持续。'],['てる','「ている」省去「い」的说法。'],['たい','动词连用形接「たい」，表示想做这件事。'],['なくて','「ない」变成「なくて」，连接后面的原因或状态。'],['ない','这个词尾表示否定。']]
 const tag=tags.find(([suffix])=>w.text.endsWith(suffix))
 if(tag&&w.base&&w.base!==w.text)return [[w.base+' → '+w.text,tag[1]]]
 return []
}
const followups={
 '为什么有两个て？':'第一个在「忘れて」里，让动词接上「しまう」。第二个在「たくて」里，是愿望表达「たい」的て形，负责连接后半句。这里的原因关系来自前后文，不能把所有「くて」都译成“因为”。',
 '为什么不用たい？':'「たい」可以直接结束一句话。「たくて」还要往下接。比如「会いたい」是“想见你”，「会いたくて電話した」是“因为想见你，所以打了电话”。',
 '去掉しまう可以吗？':'可以。「忘れたくて」是“因为想忘记”。加上「しまう」后变成“因为想把它彻底忘掉”，更突出摆脱这段记忆的心情。',
 '有后悔的意思吗？':'「てしまう」有时表示遗憾，也可以单纯强调彻底完成。这里紧跟「たい」，说的是想彻底忘掉的愿望，不宜直接解释成已经忘记并为此后悔。',
 '能换成いく吗？':'在「～てゆく」这类表达里，换成「～ていく」通常保留原意，语气更日常。过去式通常说「行った（いった）」，て形说「行って（いって）」。',
 '和てくる有何不同？':'「ていく」常从现在看向以后，「てくる」常从过去看到现在。比如「寒くなってきた」是“最近冷起来了”，「寒くなっていく」是“接下来会越来越冷”。'
}

const speakLabels={'いく':'iku','ゆく':'yuku','あした':'ashita','あす':'asu'}
const inContext=(w,line)=>['ゆく','いく'].includes(w.text)&&(line.includes('て'+w.text)||line.includes('で'+w.text))
export function contextualWord(e){
 const {word:w,line=''}=e
 if(e.edited||e.lang!=='ja')return w
 if(inContext(w,line)){
   const movement=/駆け出して|吹き抜けて/.test(line)
   return {...w,pos:'补助动词',group:'五段',syn:'',ant:'',
     meaning:movement?'向前或向远处移动':'表示变化逐渐持续下去',
     example:movement?'鳥が遠くへ飛んで'+w.text+'。':'雪が少しずつ溶けて'+w.text+'。',
     translation:movement?'鸟儿向远处飞去。':'积雪在一点点融化。'}
 }
 if(w.text==='しまいたくて'&&line.includes('忘れて'))return {...w,
   pos:'补助动词',group:'五段',meaning:'因为想彻底忘掉……',
   example:'宿題を終えてしまいたくて、早く帰った。',translation:'因为想把作业全部做完，我早早就回家了。'}
 if(w.text==='明日'&&w.syn?.includes('另一读法'))return {...w,syn:''}
 return w
}

function guide(e,grammar){
 const {word:w,lang,line,zh}=e
 const ja=lang==='ja'
 const tip=ja&&readingTip(w)
 const parts=ja?breakdown(w,line):[]
 const shimai=ja&&['忘れて','しまいたくて'].includes(w.text)&&line.includes('忘れてしまいたくて')
 const yuku=tip===readings['ゆく']
 const why=pronunciation(w)==='ゆく'?'为什么唱ゆく？':'いく和ゆく怎么选？'
 const answers={}
 if(shimai){
   for(const key of ['为什么有两个て？','为什么不用たい？','去掉しまう可以吗？','有后悔的意思吗？'])answers[key]=followups[key]
 }else if(yuku){
   answers[why]='「ゆく」是「行く」原本就有的读法。写「行く」时要看语境，写成假名「ゆく」时就读 yuku。两种读法都是两拍，区别主要在语气。'
   if(pronunciation(w)==='ゆく')answers['能换成いく吗？']=followups['能换成いく吗？']
   else answers['能换成ゆく吗？']='在表示变化的「～ていく」中可以换成「～てゆく」，语气更偏书面或抒情。日常说话用「いく」很自然。'
   answers['和てくる有何不同？']=followups['和てくる有何不同？']
 }else if(tip)answers['两种说法有什么区别？']=tip[3]
 if(parts.length)answers['怎么变来的？']=parts.map(([step,note])=>step+'　'+note).join('\n')
 if(grammar?.detail)answers['这句怎么理解？']=[grammar.name,grammar.meaning,grammar.detail].filter(Boolean).join('　')
 if(w.example&&w.translation)answers['举个例子']=w.example+'\n'+w.translation
 if(w.reading)answers['怎么读？']=w.text+' 读作「'+pronunciation(w)+'」。'+(tip?tip[3]:'')
 if(w.meaning)answers['什么意思？']=[w.pos,w.meaning,zh&&'整句可以译成“'+zh+'”'].filter(Boolean).join('　')
 const list=forms(w)
 if(list)answers['有哪些变形？']=list.split('　').join('\n')
 const related=[w.syn&&'近义词　'+w.syn,w.ant&&'反义词　'+w.ant].filter(Boolean).join('\n')
 if(related)answers['有哪些相关词？']=related
 function find(q){
   if(Object.hasOwn(answers,q))return answers[q]
   const s=q.toLowerCase().replace(/[\s「」“”。，？！?]/g,'')
   if(!s)return ''
   if(/例子|例句|造句|举例|example/.test(s))return answers['举个例子']
   if(/同义|近义|反义|相关词/.test(s))return related
   if(yuku&&/くる|kuru|来る/.test(s))return followups['和てくる有何不同？']
   if(yuku&&/换成|可以用|改成|替换/.test(s))return answers['能换成ゆく吗？']||answers['能换成いく吗？']
   if(yuku&&/过去|た形|て形/.test(s))return followups['能换成いく吗？']
   if(yuku&&/ゆく|いく|口语|yuku|iku|区别|怎么读|发音|语感|唱/.test(s))return answers[why]
   if(shimai){
     if(/后悔|遗憾|可惜|不小心/.test(s))return followups['有后悔的意思吗？']
     if(/去掉|不加|没有しまう|省略|不用しまう|忘れたくて/.test(s))return followups['去掉しまう可以吗？']
     if(/两个|2个|第一个|第二个|为啥有て|て的作用/.test(s))return followups['为什么有两个て？']
     if(/为什么.*い|能.*たい|为什么.*く|原因|因为|区别|为什么.*ta(i|kute)/.test(s))return followups['为什么不用たい？']
     if(/たい|たくて|しまう|て形|tai|shimau|takute|teform|てform/.test(s))return answers['怎么变来的？']
   }
   if(tip&&/区别|口语|省略|正式|缩略|语气|语感|不同/.test(s))return tip[3]
   if(/读|音|假名/.test(s))return answers['怎么读？']
   const form=list?.split('　').find(part=>part.includes(' ')&&s.includes(part.split(' ')[0]))
   if(form)return (w.base||w.text)+' 的'+form+'。'
   if(/怎么变|构成|拆|为什么|分析|语法|用法|怎么用/.test(s))return answers['怎么变来的？']||answers['这句怎么理解？']
   if(/活用|变形|原形|辞书形/.test(s))return answers['有哪些变形？']
   if(/整句|这句|歌词|上下文/.test(s))return answers['这句怎么理解？']||zh
   if(/意思|含义|翻译|释义|词性/.test(s))return answers['什么意思？']
   return ''
 }
 return {tip,parts,answers,find}
}

export function mountTutor(modal,e,grammar,{esc,icon,backend}){
 const root=modal.querySelector('#tutor')
 const {tip,parts,find}=guide(e,grammar)
 const w=e.word
 let panels=''
 if(tip){
   const isParticle=tip[0]==='助词读法'
   const choices=tip.slice(1,3).map((v,i)=>{
     const text=esc(v)
     if(isParticle&&!i)return '<span>写作 '+text+'</span>'
     const current=pronunciation(w)===v
     return '<button type="button" class="variant'+(current?' current':'')+'" data-act="say-term" data-sound="'+text+'" aria-label="试听'+text+'">'+icon('volume-2',16)+
       '<strong lang="ja">'+text+'</strong>'+(speakLabels[v]?'<small>'+speakLabels[v]+'</small>':'')+(current?'<em>本句</em>':'')+'</button>'
   }).join('')
   panels+='<section class="reading-tip"><h3>读法与语气 <small>'+esc(tip[0])+'</small></h3><div class="variants">'+choices+'</div><p>'+esc(tip[3])+'</p></section>'
 }
 if(parts.length)panels+='<section class="breakdown"><h3>语法拆解</h3><ol>'+parts.map(([jp,note])=>
   '<li><b lang="ja" data-kana="'+esc(jp)+'">'+esc(jp)+'</b><p>'+esc(note)+'</p></li>').join('')+'</ol></section>'
 const content=modal.querySelector('.word-content')
 const first=content.querySelector('.card-example,.relations,.word-section')
 if(first)first.insertAdjacentHTML('beforebegin',panels)
 else content.insertAdjacentHTML('beforeend',panels)
 const context={...w,forms:forms(w),title:e.title,lineNumber:e.i+1,sentence:e.line,zh:e.zh,grammar,parts,readingTip:tip||undefined}
 if(root.childElementCount)root.dispatchEvent(new CustomEvent('tutor-context',{detail:{context,find}}))
 else attachChat(modal,e,{find,context,esc,icon,backend})
}
