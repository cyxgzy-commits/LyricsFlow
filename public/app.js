import {scoped,cloud} from './cloud.js'
import {paths} from './icons.js'
import {waitingCard,waitingInline} from './waiting.js'
import {readingTip, pronunciation, contextualWord, mountTutor} from './tutor.js'
import {rememberView,viewedCards} from './card-history.js'
import {separateReadings,needsChinese,requestJapanese,fillChinese} from './translation.js'
import {cardFor,cardTerm,fetchCard,fetchWordCard,enrichWord,readingParts,focusParts,studyNotes} from './study-card.js'
import {addMeaning,languageOf,isEnglishText} from './meanings.js'
import {mobileLyrics} from './lyric-pages.js'
import {finderMarkup,attachFinder} from './lyrics-finder.js'
import {audioPicker,bindAudioPicker} from './youtube.js'
import {audioLength} from './audio-length.js'
import {showSongImport} from './song-import.js'
import {gradeChoices} from './quiz.js'
import {createQuizRounds,availableItems,lyricsChanged} from './quiz-rounds.js'
import {createGrammar} from './grammar.js'
import {showGrammar} from './grammar-view.js'
import {objectCache} from './cache.js'
import {openAlignment} from './alignment.js'
import {ms,resolveTiming,initialTiming,characterCounts,retainAlignment} from './timing.js'
import {glyphMarkup,paintCharacters} from './lyric-highlight.js'
import {showLibrary,removeFromLibrary} from './library.js'
import {showMistakes,updateMistakes} from './mistakes.js'
import {showRecall} from './recall-view.js'
import {showBookList,removeSavedWords} from './word-book.js'
import {pickTerm} from './term-picker.js'
import {connectLibrary} from './sync.js'
import {nightCover,showGloss,closeGloss,moveGloss,sweep} from './night.js'
import {demo, demoId, rawLine, languages, wordsFor, vocabularyGroups, verbClass, wordTag, useful, forms} from './course.js'
import {lookup, makeLines, parseLyrics, lyricLimit, attachTimeline, asLrc, questions, correct, phraseMeaning, recordGrammar, grammarPoint, masteryTarget} from './learning.js'

const $=(s,base=document)=>base.querySelector(s)
const $$=(s,base=document)=>[...base.querySelectorAll(s)]
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(k,size=20,fill=false)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths[k]+'</svg>'
const btn=(act,label,ic,size=20,attrs='',fill=false)=>'<button class="round" data-act="'+act+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" '+attrs+'>'+icon(ic,size,fill)+'</button>'
const fmt=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':')
const dbName=scoped('lyricflow.1')
const prefs={active:demoId,lang:'ja',kana:true,zh:true,follow:true,voice:true,autoCard:true,font:1,volume:.65,words:[],missed:[],likes:[],marked:[],positions:{},...JSON.parse(localStorage.getItem(dbName)||'{}')}
prefs.grammar??=[]
prefs.mastery??=masteryTarget
for(const e of prefs.words)if(!e.edited)e.word=addMeaning(e.word,e.lang,e.line)
let mirror,sharing=false,syncState='starting'
const saveCache=()=>{try{localStorage.setItem(dbName,JSON.stringify(prefs))}catch{toast('浏览器存储空间不足，进度未保存')}}
function save(){saveCache();mirror?.preferences()}
const track=$('#track'),modal=$('#modal'),study=$('#study'),player=$('#player'),collection=$('#collection')
let translateJa=false,youtubeEnabled=!!cloud,quizEnabled=false,grammarEnabled=false
let song=demo,songs=[demo],tab='lyrics',page='study',idx=-1,rate=1,repeat=0,session,selected,practice='blank',timer,source,
 textPlaying=false,textPos=0,epoch=0,advanced=false,lyricsEnabled=false,tutorBackend=null,dialogKind='',lastSave=0,holdScroll=0
const cacheDatabase=objectCache('lyricflow-songs','songs')
const quizzes=createQuizRounds({
 changed(round){if(session===round&&page==='study'&&tab==='quiz')renderQuestion()},
 storageError(){toast('随堂练习暂时只能保留在当前页面')}
})
const analyses=createGrammar({
 changed(state){
   if(page==='study'&&tab==='grammar'&&song.id===state.id)renderGrammar($('.body.grammar',study),state)
 },
 storageError(){toast('语法解析暂时只能保留在当前页面')}
})
function forgetLesson(id,remove=true){
 quizzes.forget(id,remove)
 analyses.forget(id,remove)
}
async function database(op,...args){
 const result=await cacheDatabase(op,...args)
 if(op==='put'||op==='delete')mirror?.song(op==='put'?args[0].id:args[0])
 return result
}
function toast(message,undo){
 const dst=modal.open?modal:document.body;dst.append($('#snack'))
 const el=$('#snack');el.textContent=message;el.hidden=false;clearTimeout(timer)
 if(undo){
   const button=document.createElement('button')
   button.textContent='撤销'
   button.onclick=()=>{el.hidden=true;undo()}
   el.append(button)
 }
 timer=setTimeout(()=>{el.hidden=true;el.replaceChildren()},undo?8000:2900)
}
function openDialog(kind,title,html,wide=false){
 closeGloss()
 document.body.append($('#snack'));dialogKind=kind;modal.className=wide?'wide':''
 modal.innerHTML='<div class="dialog-top"><h2 id="dialog-title">'+esc(title)+'</h2>'+btn('close','关闭','x')+'</div><div class="dialog-body">'+html+'</div>'
 if(!modal.open)modal.showModal()
 $('.dialog-body',modal).scrollTop=0
}
function close(){document.body.append($('#snack'));modal.close();dialogKind=''}
// Keep the import draft and any pending download until explicit close or successful import.
modal.addEventListener('cancel',e=>{
 if(e.target===modal&&dialogKind==='import')e.preventDefault()
})
modal.addEventListener('click',e=>{
 if(dialogKind==='import'||e.target!==modal||e.clientX<0)return
 const b=modal.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
})
const navbar=[['study','headphones','歌曲学习'],['library','list-music','歌曲列表'],['words','book-open','生词本'],['recall','graduation-cap','背单词'],['missed','notebook-pen','错题本']]
const tabs=[['lyrics','captions','双语歌词'],['grammar','book-open','语法解析'],['vocab','book-a','单词表'],['write','pencil-line','填空默写'],['quiz','list-checks','随堂练习']]
function buttons(items,active,action){
 return items.map(([k,i,label])=>'<button data-act="'+(action||k)+'" data-id="'+k+'" class="'+(k===active?'current':'')+'" '+(k===active?'aria-current="page"':'')+'>'+icon(i,19)+label+'</button>').join('')
}
function header(){
 $('nav').innerHTML=buttons(navbar,page)
 $('.import').innerHTML=icon('plus',18)+'<span>导入歌曲</span>';$('.import').title='导入歌曲'
 $('.language').innerHTML='<i class="flag '+languages[prefs.lang].flag+'"></i>'+languages[prefs.lang].name+icon('chevron-down',15)
}
const isDemo=()=>song.id===demoId
const realAudio=()=>!!(isDemo()||song.file)
const scriptOnly=(s=song)=>s.id!==demoId&&!s.file
const untimed=(s=song)=>scriptOnly(s)&&s.estimated!==false
const stamp=(s,i)=>untimed(s)?String(+i+1).padStart(2,'0'):fmt(s.lines[i].time)
const plainText=s=>s.lines.map(l=>rawLine(l)+(l.zh?' | '+l.zh:'')).join('\n')
const isPlaying=()=>realAudio()?!track.paused:textPlaying
const position=()=>realAudio()?track.currentTime:textPos
const duration=()=>realAudio()&&Number.isFinite(track.duration)?track.duration:song.duration
let timings=[],tailRow
function updateTimings(){
 const draft=initialTiming(song)
 timings=resolveTiming(draft,song.duration,characterCounts(song,draft)).rows.map(row=>row.times)
 tailRow=null
}
const at=t=>Math.max(0,song.lines.findLastIndex(l=>l.time<=t))
const lineEnd=(s,i)=>s===song&&timings[i]?timings[i].at(-1)/1000:
 Math.min(s.lines[i].interlude??Infinity,s.lines[i].end??s.lines[i+1]?.time??s.duration)
const inLine=(i,t)=>!realAudio()||(t>=song.lines[i].time&&t<lineEnd(song,i))
const activeCue=(i,t)=>t>=(song.lines[i].interlude??Infinity)?'gap-'+i:inLine(i,t)?i:-1
let highlighted=-1,lyricView
function paintLine(index){
 const current=$('.lines .active')
 if(current)current.classList.remove('active')
 const next=$('.lines [data-i="'+index+'"]')
 if(next)next.classList.add('active')
 highlighted=index
 moveGloss()
}
const toggle=(list,key)=>list.includes(key)?list.splice(list.indexOf(key),1):list.push(key)
const switcher=(k,label)=>'<button data-act="toggle" data-id="'+k+'" class="toggle" role="switch" aria-checked="'+!!prefs[k]+'">'+label+'<i></i></button>'
const markKey=i=>song.id+'|'+i
function ruby(w,always=false){
 return renderRuby(w,always,esc)
}
function renderRuby(w,always,render){
 const {text:t,reading:r}=w
 if(!r||always!==true&&(!prefs.kana||song.lang!=='ja')||!/[一-龯々]/.test(t))return render(t)
 let start=0,end=0
 while(start<Math.min(t.length,r.length)-1&&t[start]===r[start])start++
 while(end<Math.min(t.length,r.length)-start-1&&t.at(-1-end)===r.at(-1-end))end++
 return render(t.slice(0,start))+'<ruby>'+render(t.slice(start,t.length-end))+'<rt>'+esc(r.slice(start,r.length-end))+'</rt></ruby>'+render(t.slice(t.length-end))
}
let voiceRequest,spokenURL
const localSpeaker=new Audio()
modal.addEventListener('close',()=>mirror?.refresh())
function stopVoice(){
 if('speechSynthesis'in window)speechSynthesis.cancel()
 voiceRequest?.abort()
 localSpeaker.pause()
 if(spokenURL){URL.revokeObjectURL(spokenURL);spokenURL=null}
}
async function localVoice(text,auto){
 stopVoice()
 const request=new AbortController()
 voiceRequest=request
 try{
   const res=await fetch('/api/speak',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phrase:text}),signal:request.signal})
   if(!res.ok)throw Error('voice unavailable')
   const blob=await res.blob()
   if(request.signal.aborted)return
   localSpeaker.src=spokenURL=URL.createObjectURL(blob)
   localSpeaker.volume=prefs.volume
   localSpeaker.playbackRate=auto?rate:1
   await localSpeaker.play()
 }catch(err){
   if(!request.signal.aborted)say(text,'ja',auto,true)
 }
}
function say(text,lang=song.lang,auto=false,systemOnly=false){
 if(!auto&&isPlaying())pause()
 const desktop=['localhost','127.0.0.1'].includes(location.hostname)
 if(lang==='ja'&&desktop&&!systemOnly)return localVoice(text,auto)
 if(!('speechSynthesis'in window)){if(!auto)toast('浏览器不支持朗读');return}
 const locale=languages[lang].locale, voices=speechSynthesis.getVoices()
 const voice=voices.find(v=>v.lang.replace('_','-')===locale)||voices.find(v=>v.lang.startsWith(lang))
 if(voices.length&&!voice){if(!auto||!player.dataset.noVoice){toast('设备缺少'+languages[lang].name+'语音，可安装系统语音包后朗读');player.dataset.noVoice='true'}return}
 stopVoice()
 const u=new SpeechSynthesisUtterance(text);u.lang=locale;if(voice)u.voice=voice
 u.rate=auto?rate:.88;u.volume=prefs.volume
 u.onerror=e=>{if(!['interrupted','canceled'].includes(e.error)&&!player.dataset.noVoice){player.dataset.noVoice='true';toast('朗读暂不可用，请检查设备语音包')}}
 speechSynthesis.speak(u)
}
function followLine(force=false){
 if(page!=='study'||tab!=='lyrics'||(!prefs.follow&&!force)||(!force&&Date.now()<holdScroll))return
 const list=$('.lines'),active=$('.lines .active')
 if(list&&active){
   if(lyricView?.follow(active,force))return
   const center=active.offsetTop+(active.offsetHeight-list.clientHeight)/2
   const nearStart=idx<3&&active.offsetTop+active.offsetHeight<=list.clientHeight+3
   list.scrollTo({top:nearStart?0:Math.max(0,center),behavior:force?'instant':'smooth'})
 }
}
function syncWords(t=position()){
 const visible=page==='study'&&tab==='lyrics'
 const row=visible?$('.line.active',study):null
 // The next line owns scrolling while the previous vocal finishes in place.
 const previous=timings[idx-1],time=ms(t)
 const tail=visible&&previous&&time>=previous[0]&&time<previous.at(-1)?
   $('.line[data-i="'+(idx-1)+'"]',study):null
 if(tail!==tailRow){
   tailRow?.classList.remove('trailing')
   tail?.classList.add('trailing')
   tailRow=tail
 }
 if(tail)paintCharacters(tail,previous,time)
 if(!row){sweep(null);return}
 const index=+row.dataset.i,l=song.lines[index]
 if(timings[index]){
   sweep(null)
   paintCharacters(row,timings[index],time)
   return
 }
 sweep(row,l.words,(t-l.time)/Math.max(.01,lineEnd(song,index)-l.time))
}
function sync(force=false){
 const t=position(),seek=$('#seek')
 const looping=!force&&repeat===1&&idx>=0&&inLine(idx,t)
 const now=looping?idx:at(t)
 if(!seek)return
 seek.max=duration();seek.value=t
 $('#elapsed').textContent=realAudio()?fmt(t):'第 '+(now+1)+' 句'
 $('#duration').textContent=realAudio()?fmt(duration()):'共 '+song.lines.length+' 句'
 $('.timeline').style.setProperty('--progress',Math.min(100,100*t/duration())+'%')
 const focus=activeCue(now,t)
 if(now!==idx||force||focus!==highlighted){
   idx=now
   paintLine(focus)
   if(isPlaying()&&prefs.voice&&(isDemo()||!realAudio())){
     if(focus===idx)say(rawLine(song.lines[idx]),song.lang,true)
     else stopVoice()
   }
   followLine(force)
 }
 syncWords(t)
 if(isPlaying()&&Date.now()-lastSave>2000){lastSave=Date.now();remember()}
}
function remember(){
 if(realAudio()&&(!track.readyState||track.seeking))return
 if(!songs.some(s=>s.id===song.id)||!Number.isFinite(position()))return
 prefs.positions[song.id]=position();save()
}
function pause(){
 const wasPlaying=isPlaying()
 if(textPlaying){textPos=Math.min(duration(),(performance.now()-epoch)*rate/1000);textPlaying=false}
 track.pause();stopVoice();playState();if(wasPlaying)remember()
}
function seek(t){
 t=Math.max(0,Math.min(duration(),t))
 if(realAudio())track.currentTime=t
 else{textPos=t;epoch=performance.now()-1000*t/rate}
 holdScroll=0;sync(true);remember()
}
async function play(){
 stopVoice()
 if(position()>=duration()-.05)seek(0)
 if(realAudio()){
   try{await track.play()}catch(e){if(e.name!=='AbortError')toast('无法播放，请导入浏览器支持的音频')}
 }else{textPlaying=true;epoch=performance.now()-1000*textPos/rate;playState();sync(true)}
}
function playState(){
 const el=$('.play')
 if(!el)return
 el.innerHTML=icon(isPlaying()?'pause':'play',27,true);el.title=isPlaying()?'暂停':realAudio()?'播放':prefs.voice?'逐句朗读':'自动翻页'
 el.setAttribute('aria-label',el.title)
 study.classList.toggle('playing',isPlaying())
}
function tick(){
 if(!isPlaying())return
 if(textPlaying)textPos=(performance.now()-epoch)*rate/1000
 const t=position()
 if(repeat===1&&t>=lineEnd(song,idx)){seek(song.lines[idx].time);return}
 if(textPlaying&&t>=duration()){end();return}
 sync()
}
function end(){
 const from=repeat===1?song.lines[idx].time:0
 pause();seek(from);if(repeat)play()
}
track.onplay=()=>{playState();sync(true)}
track.onpause=playState
track.onended=end
track.ontimeupdate=tick
setInterval(tick,32)
window.addEventListener('pagehide',()=>{stopVoice();if(isPlaying())remember()})
track.onseeked=()=>{sync(true);remember()}
function mount(s,destination='study'){
 if(idx>=0)pause()
 if(source)URL.revokeObjectURL(source)
 // Older imported lessons can contain only tokenizer metadata. Keep their timings and custom definitions.
 separateReadings(s.lines,s.lang)
 for(const line of s.lines){
   const text=rawLine(line)
   line.words=line.words.map(w=>addMeaning(w,s.lang,text))
 }
 song=s;idx=-1;rate=1;repeat=0;tab='lyrics';page=destination;session=null
 updateTimings()
 prefs.lang=song.lang;prefs.active=song.id
 track.onloadedmetadata=null;track.removeAttribute('src');track.load()
 const start=Math.min(prefs.positions[song.id]??(isDemo()?10:0),song.duration)
 textPos=start
 if(realAudio()){
   track.src=isDemo()?'assets/summer.mp3':(source=URL.createObjectURL(song.file))
   track.volume=prefs.volume
   track.onloadedmetadata=()=>{
     if(song.id!==s.id)return
     const resume=Math.min(prefs.positions[s.id]??start,duration())
     if(!track.currentTime&&resume>0)track.currentTime=resume
     sync(true)
   }
 }
 idx=at(start);highlighted=-1;save();render()
}
function art(s){
 if(s.nightArt||s.id!==demoId)return nightCover(s,esc)
 return '<img alt="夏の帰り道" src="assets/dusk.png">'
}
function renderPlayer(){
 const liked=prefs.likes.includes(song.id)
 const h=Array.from({length:56},(_,i)=>Math.round(8+26*Math.abs(Math.sin(.31*i+.58)*.51+Math.sin(i*2.04)*.28+Math.sin(i*.11)*.29)))
 const bars=h.map(v=>'<i style="height:'+v+'px"></i>').join('')
 player.innerHTML='<div class="album">'+art(song)+'</div>'+
 '<div class="meta"><div><h1 lang="'+song.lang+'">'+esc(song.title)+'</h1><p>'+esc(song.artist)+(isDemo()?'<span class="level">N4</span>':!realAudio()?'<span class="level">'+(prefs.voice?'逐句朗读':'自动翻页')+'</span>':song.audioOnly?'<span class="level">仅音频</span>':song.estimated?'<span class="level">时间待校准</span>':'')+'</p></div>'+
 (!song.audioOnly&&!isDemo()&&realAudio()?btn('sync','歌词对齐','timer',19,'data-mobile-align'):'')+
 btn('heart',liked?'取消喜欢':'喜欢歌曲','heart',22,'aria-pressed="'+liked+'"',liked)+btn('more','歌曲选项','ellipsis',22)+'</div>'+
 '<div class="progress"><div class="timeline"><div class="bars">'+bars+'</div><div class="bars color">'+bars+'</div><input type="range" aria-label="播放进度" id="seek" min="0" max="'+song.duration+'" value="0" step="0.01"></div><div class="times"><span id="elapsed"></span><span id="duration"></span></div></div>'+
 '<div class="controls"><button class="speed" title="播放速度" data-act="speed">'+rate.toFixed(rate%1?2:1).replace(/([.][0-9])0$/,"$1")+'×</button>'+
 btn('prev',song.audioOnly?'后退 10 秒':'上一句','skip-back',23,'',true)+'<button class="play" data-act="play"></button>'+btn('next',song.audioOnly?'前进 10 秒':'下一句','skip-forward',23,'',true)+
 btn('repeat',[song.audioOnly?'顺序播放，点击开启单曲循环':'顺序播放，点击开启单句循环','单句循环中，点击开启单曲循环','单曲循环中，点击关闭'][repeat],repeat===1?'repeat-1':'repeat',21,'aria-pressed="'+!!repeat+'"')+'</div>'+
 '<div class="player-foot"><button data-act="library">'+icon('list-music',19)+'切换歌曲</button>'+
 (!realAudio()?'<button data-act="attach" class="attach">'+icon('file-audio-2',17)+'添加音频</button>':isDemo()?'<button class="voice" aria-pressed="'+prefs.voice+'" data-act="voice">'+icon('speech',17)+'跟读</button>':song.audioOnly?'<button data-act="edit">'+icon('captions',17)+'补充歌词</button>':'<button data-act="sync" title="歌词对齐">'+icon('timer',17)+'歌词对齐</button>')+
 '<label class="volume">'+btn('mute','静音或恢复音量',prefs.volume?'volume-2':'volume-x',18)+'<input id="volume" type="range" min="0" max="1" step=".01" value="'+prefs.volume+'" aria-label="音量" style="--volume:'+prefs.volume*100+'%"></label></div>'
 playState();sync()
}
function render(){
 closeGloss()
 header()
 study.hidden=player.hidden=page!=='study';collection.hidden=page==='study'
 collection.classList.toggle('library-page',page==='library')
 if(page==='study'){renderStudy();renderPlayer()}
 else if(page==='library'){
   lyricView?.destroy();lyricView=null
   showLibrary(collection,{songs,song,demoId,confirmRemoval,prefs,art,esc,icon,fmt,languages,openDialog,modal,close,save,toast,syncLabel})
 }else renderCollection()
}
const skipEnglish=(text,lang=song.lang)=>lang==='ja'&&isEnglishText(text)
function renderGrammar(content,state=analyses.open(song,grammarEnabled)){
 showGrammar(content,song,state,{esc,icon,ruby,stamp,toggle:()=>analyses.toggle(state)})
}
function renderStudy(){
 closeGloss();sweep(null)
 lyricView?.destroy();lyricView=null
 const list=tab==='vocab'&&$('.vocab .scroll',study)
 const previous=list&&list.dataset.song===song.id?{
   scrollTop:list.scrollTop,opened:new Set($$('details[open]',list).map(d=>d.dataset.pos))
 }:null
 if(song.audioOnly){
   study.innerHTML='<div class="empty audio-empty">'+icon('file-audio-2',32)+'<p>这首歌只有音频。添加歌词后即可开始学习。</p><button class="soft" data-act="edit">添加歌词</button></div>'
   return
 }
 study.innerHTML='<div class="tabs">'+buttons(tabs,tab,'tab')+'</div><div class="body '+tab+'"></div>'
 const content=$('.body')
 if(tab==='lyrics'){
   const missing=translateJa&&song.lang==='ja'&&song.lines.some(needsChinese)
   if(missing&&prefs.zh)autoTranslate(song)
   const current=activeCue(idx,position())
   content.innerHTML='<div class="lines" style="--ratio:'+prefs.font+'">'+song.lines.map((l,i)=>
    '<div data-i="'+i+'" class="line '+(i===current?'active ':'')+(timings[i]?.at(-1)>ms(song.lines[i+1]?.time)?'has-tail':'')+'"><button class="stamp" data-act="line" title="定位到这一句"><i class="equal"><b></b><b></b><b></b><b></b></i>'+stamp(song,i)+'</button>'+
    '<div class="lyric"><div lang="'+song.lang+'" class="original">'+l.words.map((w,j)=>{
      const tip=song.lang==='ja'&&readingTip(w)&&w.pos!=='助词'
      const attr=/[\p{L}\p{N}]/u.test(w.text)&&!skipEnglish(w.text)?'tabindex="0" role="button" aria-haspopup="dialog"':''
      const mark=tip||useful(w,song.lang)&&w.meaning&&w.pos!=='代词'
      const text=timings[i]?renderRuby(w,false,part=>glyphMarkup(part,esc)):ruby(w)
      return '<span data-w="'+j+'" '+(mark?'class="vocable" ':'')+(tip?'title="读法与语气" ':'')+attr+'><i class="ink">'+text+'</i></span>'
    }).join('')+'</div>'+
    (prefs.zh&&l.zh&&!skipEnglish(rawLine(l))?'<div class="zh">'+esc(l.zh)+'</div>':'')+'</div>'+
    '<div class="line-tools">'+btn('mark','收藏这句歌词','bookmark',19,'aria-pressed="'+prefs.marked.includes(markKey(i))+'"',prefs.marked.includes(markKey(i)))+'</div></div>'+
    (l.interlude==null?'':'<div class="interlude'+(current==='gap-'+i?' active':'')+'" data-i="gap-'+i+'">（间奏）</div>')
    ).join('')+'</div>'
   if(autoJobs.has(song)){
     content.insertAdjacentHTML('beforeend','<span class="translation-progress" role="status" aria-label="正在翻译歌词"></span>')
     showTranslationProgress(song)
   }
   const list=$('.lines')
   const hold=()=>holdScroll=Date.now()+3800
   list.onwheel=hold;list.ontouchmove=hold
   lyricView=mobileLyrics(list,{icon,hold,follow:()=>followLine(true)})
   syncWords()
   requestAnimationFrame(()=>followLine(true))
 }else if(tab==='grammar'){
   renderGrammar(content)
 }else if(tab==='vocab'){
   renderVocabulary(content,previous)
 }else{
   if(!session||session.mode!==(tab==='quiz'?'quiz':practice))begin(tab==='quiz'?'quiz':practice)
   renderQuestion(content)
 }
}

const entry=(word,i,wordIndex=song.lines[i].words.findIndex(t=>t.text===word.text))=>({word,wordIndex,lang:song.lang,title:song.title,i,songId:song.id,line:rawLine(song.lines[i]),zh:song.lines[i].zh,grammar:song.lines[i].grammar,key:song.lang+'|'+(word.base||word.text)})
function recordView(e){
 try{rememberView(e)}
 catch{toast('浏览器存储空间不足，这次查词未保存')}
}
const saved=e=>prefs.words.some(a=>a.key===e.key)
let visibleWords=[],bookTab='words',clipTimer
function saveWord(e,onlyAdd=false){
 if(!saved(e)){prefs.words.unshift(e);toast('已加入生词本 · '+e.word.text)}
 else if(!onlyAdd){prefs.words=prefs.words.filter(a=>a.key!==e.key);toast('已从生词本移除')}
 save()
}
function deleteBookEntries(entries){
 const {count,undo}=removeSavedWords(prefs,new Set(entries.map(e=>e.key)))
 if(!count)return
 save();renderCollection()
 toast(count===1?'已从生词本删除「'+entries[0].word.text+'」':'已从生词本删除 '+count+' 个单词',()=>{
   undo();save()
   if(page==='words'||page==='recall'&&!session)renderCollection()
   if(page==='study'&&tab==='vocab')renderStudy()
   toast('已恢复到生词本')
 })
}
function confirmBookRemoval(entries){
 if(!entries.length)return
 openDialog('remove-words','从生词本删除',
   '<p>确定删除所选的 '+entries.length+' 个单词吗？</p>'+
   '<ul class="remove-titles">'+entries.map(e=>'<li><strong>'+esc(e.word.text)+'</strong><small>'+esc(e.word.reading)+'</small></li>').join('')+'</ul>'+
   '<p class="remove-note">看过的词卡和错题记录会保留。</p>'+
   '<div class="group-actions"><button class="soft" data-act="close">取消</button><button class="primary danger">确认删除</button></div>')
 $('.danger',modal).onclick=()=>{close();deleteBookEntries(entries)}
}
function wordList(entries,batch){
 visibleWords=entries
 return entries.map((e,i)=>wordRow(e,i,batch)).join('')
}
function wordRow(e,i,batch=false){
 const w=e.word
 const inBook=page==='words'&&bookTab==='words'
 const origin=page==='words'&&bookTab==='viewed'&&e.title?'<span class="view-origin">'+esc(e.title)+'</span>':''
 const type=page==='study'&&e.lang==='ja'&&verbClass(w)
 const label=type?'<span class="verb-class">'+type+'</span>':''
 const action=inBook?'<button class="book-delete" data-act="delete-word" data-i="'+i+'" aria-label="从生词本删除「'+esc(w.text)+'」">'+icon('trash-2',16)+'删除</button>':
   btn('save-word','收藏单词','bookmark',18,'data-i="'+i+'" aria-pressed="'+saved(e)+'"',saved(e))
 const row='<div class="word-row" data-word-index="'+i+'"><button data-act="word" data-i="'+i+'"><strong>'+esc(w.text)+label+origin+'</strong><small>'+esc(w.reading||w.base)+'</small><span>'+esc(w.meaning||'查看详情')+'</span></button>'+
   btn('speak-word','朗读单词','volume-2',18,'data-i="'+i+'"')+(batch?'':action)+'</div>'
 return batch?'<div class="book-choice"><label><input type="checkbox" aria-label="选择「'+esc(w.text)+'」"></label>'+row+'</div>':row
}
function renderVocabulary(content,previous){
 const words=wordsFor(song)
 if(!words.length){
   visibleWords=[]
   content.innerHTML=empty('book-a','暂无可学习的单词','这首歌里没有可列出的'+languages[song.lang].name+'单词。')
   return
 }
 const groups=vocabularyGroups(words)
 visibleWords=[]
 const sections=groups.map(([name,items])=>{
   const preview=items.slice(0,4).map(w=>esc(w.text)).join('、')+(items.length>4?'…':'')
   const rows=items.map(w=>{
     const e=entry(w,w.i)
     visibleWords.push(e)
     return wordRow(e,visibleWords.length-1)
   }).join('')
   if(groups.length===1&&name==='其他')return rows
   const open=previous?previous.opened.has(name):groups.length===1
   return '<details class="pos-group" data-pos="'+esc(name)+'"'+(open?' open':'')+'>'+
     '<summary><strong>'+esc(name)+'</strong><small>'+items.length+'</small>'+
     '<span aria-hidden="true">'+preview+'</span>'+icon('chevron-down',18)+'</summary>'+rows+'</details>'
 }).join('')
 content.innerHTML='<div class="scroll" data-song="'+esc(song.id)+'"><div class="vocab-head"><h3>本曲单词 <small>'+words.length+' 个</small></h3>'+
   (groups.length>1?'<button type="button" class="link"></button>':'')+'</div>'+sections+'</div>'
 const list=$('.scroll',content),toggleAll=$('.vocab-head button',list)
 if(toggleAll){
   const sections=$$('.pos-group',list)
   const allOpen=()=>sections.every(d=>d.open)
   const update=()=>toggleAll.textContent=allOpen()?'全部收起':'全部展开'
   toggleAll.onclick=()=>{
     const open=!allOpen()
     for(const section of sections)section.open=open
     update()
   }
   list.addEventListener('toggle',update,true)
   update()
 }
 if(previous)list.scrollTop=previous.scrollTop
}
function renderTutor(e){
 const original=songs.find(s=>s.id===e.songId)
 const grammar=original?.lines[e.i]?.grammar||e.grammar
 const words=original?.lines[e.i]?.words
 if(words&&words[e.wordIndex]?.text===e.word.text&&words.filter(t=>t.text===e.word.text).length>1){
   const occurrence=words.slice(0,e.wordIndex+1).filter(t=>t.text===e.word.text).length
   e={...e,word:{...e.word,meaning:(e.word.meaning||'')+'（本句第 '+occurrence+' 处）'}}
 }
 mountTutor(modal,e,grammar,{esc,icon,backend:tutorBackend})

}
function resolveWord(e){
 const stored=prefs.words.find(item=>item.key===e.key&&item.word.text===e.word.text)
 const word=stored?.edited?stored.word:contextualWord(e)
 if(!word.meaning&&stored?.word.meaning)word.meaning=stored.word.meaning
 const card=languageOf(word,e.lang)==='ja'&&cardFor(cardTerm(word))
 const edited=stored?.edited||e.edited
 return {...e,edited,word:enrichWord(word,card,edited)}
}
async function translateWord(entry,online){
 const w=entry.word,lang=languageOf(w,entry.lang)
 const {text,base}=w
 let result
 if(!online){
   // Only use an already installed translation model on a tap.
   if(!translators.has(lang)&&await window.Translator?.availability({sourceLanguage:lang,targetLanguage:'zh'})!=='available')return ''
   const translator=await deviceTranslator(lang,()=>{})
   result=await translator.translate(base||text)
 }else if(translateJa&&lang==='ja'){
   result=(await fetchWordCard(w)).zh
 }else if(advanced){
   result=(await lookup(text,lang,base||text)).zh
 }
 const meaning=result?.trim()
 if(!meaning||meaning.length>60||!/[\p{Script=Han}]/u.test(meaning)||meaning===text||meaning===base)return ''
 w.meaning=meaning
 recordView(entry)
 const stored=prefs.words.find(e=>e.key===entry.key&&e.word.text===text&&!e.edited)
 if(stored){stored.word.meaning=meaning;save()}
 return meaning
}
function quickWord(anchor,e){
 const entry=resolveWord(e)
 recordView(entry)
 const short=entry.edited?entry.word.meaning:contextualWord(e).meaning||cardFor(cardTerm(e.word))?.zh||entry.word.meaning
 showGloss(anchor,entry,{esc,icon,btn,saved,onSave:saveWord,onMore:detail,short,
   translateWord,autoLookup:prefs.autoCard&&translateJa&&languageOf(e.word,e.lang)==='ja',
   canLookup:advanced||(translateJa&&languageOf(e.word,e.lang)==='ja'),
   onSpeak:item=>say(item.lang==='ja'?pronunciation(item.word):item.word.text,item.lang)})
}
async function completeCard(button){
 const entry=selected
 if(!entry||button.disabled)return
 button.disabled=true
 button.hidden=true
 const status=button.parentElement.querySelector('[role=status]')
 status.hidden=false
 try{
   const card=await fetchWordCard(entry.word)
   if(!card.studyCard)throw Error('只收到短译文，可稍后重试补全。')
   const stored=prefs.words.find(item=>item.key===entry.key&&item.word.text===entry.word.text)
   if(stored&&!stored.edited){stored.word=enrichWord(stored.word,card);save()}
   if(!button.isConnected||!modal.open||selected!==entry||dialogKind!=='word')return
   detail(entry,true)
   $('.dialog-body',modal).classList.add('card-ready')
   if(card.temporary)toast('存储空间不足，本次词卡仅在当前页面保留')
 }catch(error){
   if(!button.isConnected||!modal.open)return
   status.hidden=true;button.hidden=false;button.disabled=false;button.textContent='重试补全词卡'
   toast(error.message||'暂时无法补全词卡')
 }
}
function cardText(parts,word){
 return (word?focusParts(parts,word):parts).map(p=>{
   const text=ruby(p,true)
   return p.focus?'<mark class="focus-term">'+text+'</mark>':text
 }).join('')
}
function detail(e,refresh=false){
 e=resolveWord(e)
 recordView(e)
 selected=e
 const w=e.word, f=forms(w)
 const tip=e.lang==='ja'&&readingTip(w)
 const ja=e.lang==='ja'
 const japanese=languageOf(w,e.lang)==='ja'
 const card=japanese?cardFor(cardTerm(w)):null
 const canFill=japanese&&translateJa&&(!card?.studyCard||card.schema<2)
 const kana=(s,reading='',sound=false,focus=false)=>{
   if(!ja||!s)return esc(s)
   const attrs='lang="ja" data-kana="'+esc(s)+'" data-read="'+esc(reading)+'"'+(focus?' data-focus':'')
   const parts=reading&&readingParts(s,reading)||[{text:s,reading}]
   const content=cardText(parts,focus?w:null)
   return sound?'<button class="say-term" title="朗读" data-act="say-term" '+attrs+'>'+content+'</button>':'<span '+attrs+'>'+content+'</span>'
 }
 function section(cls,title,symbol,body){
   return '<details class="word-section '+cls+'"><summary>'+icon(symbol,18)+title+icon('chevron-right',17)+'</summary>'+body+'</details>'
 }
 function collocationBlock(title,symbol,items){
   if(!items?.length)return ''
   function phrase(item,example=false){
     // A pattern can contain Chinese slots (e.g. 场所). Only read actual Japanese.
     const pattern=/[＋+]/.test(item.term)
     const label=pattern?'<strong>'+cardText([{text:item.term}],w)+'</strong>':kana(item.term,item.reading,!example,true)
     return '<div class="pairing">'+label+(item.meaning?'<p class="usage-meaning">'+esc(item.meaning)+'</p>':'')+
       (item.note?'<p>'+esc(item.note)+'</p>':'')+'</div>'
   }
   return section('collocations',title,symbol,items.map(item=>
     '<div class="usage">'+phrase(item)+(item.examples.length?'<div class="usage-example">'+item.examples.map(ex=>phrase(ex,true)).join('')+'</div>':'')+'</div>').join(''))
 }
 function relative(label,value){
   if(!value)return ''
   const parts=value.match(/^([^（(]+)(.*)$/)
   const term=parts?parts[1].trim():value
   const meaning=(parts?.[2]||'').replace(/^[（(](.*)[）)]$/,'$1').replace(/。$/,'')
   const reading=card?.readings.get(term)||({'沈下する':'ちんかする','浮かぶ':'うかぶ'})[term]||''
   return '<div class="relation"><b'+(label==='反义词'?' class="opposite"':'')+'>'+label+'</b><span class="related-word">'+kana(term,reading)+'</span><span>'+esc(meaning)+'</span>'+
     btn('say-term','朗读'+label+' '+term,'volume-2',17,'data-sound="'+esc(reading||term)+'"')+'</div>'
 }
 function formTile(v){
   const cut=v.lastIndexOf(' ')
   if(cut<0||!ja)return '<span>'+esc(v)+'</span>'
   return '<div class="inflection"><small>'+esc(v.slice(0,cut))+'</small>'+kana(v.slice(cut+1),card?.readings.get(v.slice(cut+1))||'',true)+'</div>'
 }
 const example=w.example,exampleReading=card?.readings.get(example)
 const showExample=example&&example.replace(/[\p{P}\s]/gu,'')!==(e.line||'').replace(/[\p{P}\s]/gu,'')
 const relations=relative('近义词',w.syn)+(card?.relatedTerms||[]).map(({kind,value})=>relative(kind==='syn'?'近义词':kind==='ant'?'反义词':'相关词',value)).join('')+relative('反义词',w.ant)
 const base=w.base&&w.base!==w.text?'<span class="base-word">原形 '+kana(w.base,tip&&w.base==='行く'?'いく':'')+'</span>':''
 const content=
 '<div class="word-head"><div class="word-title">'+(w.reading&&w.reading!==w.text?'<small>'+esc(w.reading)+'</small>':'')+'<h2 lang="'+esc(e.lang)+'">'+esc(w.text)+'</h2>'+btn('say','朗读','volume-2',21)+'</div>'+
 '<button data-act="save-detail" class="'+(saved(e)?'soft':'primary')+'">'+icon(saved(e)?'bookmark-check':'plus',17)+(saved(e)?'已收藏':'加入生词本')+'</button></div>'+
 '<div class="word-def">'+(w.pos?'<span class="tag">'+esc(wordTag(w,e.lang))+'</span>':'')+base+(w.meaning?'<p>'+esc(w.meaning)+'</p>':'')+'</div>'+
 (canFill?'<div class="enrich"><div role="status" hidden>'+waitingCard('word')+'</div><button class="soft" data-act="complete-card" title="仅发送当前词" '+(prefs.autoCard?'hidden':'')+'>'+icon('sparkles',15)+'补全词卡</button></div>':!w.meaning?translateBox(w.text,e.lang,e.line):'')+
 (showExample?'<div class="explain card-example"><div class="example-label">例句</div><h4>'+kana(example,exampleReading,false,true)+'</h4><p>'+esc(w.translation)+'</p></div>':'')+
 (relations?'<div class="relations">'+relations+'</div>':'')+
 (f?section('all-forms','常用变形','layers','<div class="forms">'+f.split('　').map(formTile).join('')+'</div>'):'')+
 collocationBlock('常用短语搭配','book-open-text',card?.phrases)+collocationBlock('常用助词搭配','blend',card?.particles)
 // Refresh only the study side so the active reply, draft and reading position survive.
 const body=$('.dialog-body',modal),tutor=$('#tutor',modal)
 const anchor=refresh&&body.scrollTop>0?tutor.getBoundingClientRect().top:null
 if(refresh)$('.word-content',modal).innerHTML=content
 else{
   openDialog('word','单词卡','<div class="word-content">'+content+'</div><aside id="tutor" aria-label="词卡问答"></aside>')
   modal.classList.add('word-card')
 }
 renderTutor(e)
 if(anchor!==null&&anchor<innerHeight/2)body.scrollTop+=tutor.getBoundingClientRect().top-anchor
 if(ja)annotateCard(w)
 if(canFill&&prefs.autoCard)completeCard($('[data-act="complete-card"]',modal))
}
async function annotateCard(word){
 const nodes=$$('[data-kana]',modal).filter(n=>!n.dataset.read&&/[一-龯々]/.test(n.dataset.kana))
 if(!nodes.length)return
 const values=nodes.map(n=>n.dataset.kana)
 try{
   const response=await fetch('/api/readings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lines:values})})
   if(!response.ok)return
   const all=await response.json()
   nodes.forEach((n,i)=>{
     if(!n.isConnected||!all[i]||all[i].map(w=>w.text).join('')!==values[i])return
     const pieces=all[i].map(t=>t.text===word.text&&word.reading?word:t)
     n.innerHTML=cardText(pieces,n.hasAttribute('data-focus')?word:null)
     n.dataset.read=pieces.map(t=>t.reading||t.text).join('')
   })
 }catch{ /* Keep the original Japanese if the dictionary is unavailable. */ }
}
const translators=new Map()
async function deviceTranslator(lang,progress){
 if(translators.has(lang))return translators.get(lang)
 const opts={sourceLanguage:lang,targetLanguage:'zh'}
 if(!window.Translator||await window.Translator.availability(opts)==='unavailable')throw Error()
 const t=await window.Translator.create({...opts,monitor:m=>m.addEventListener('downloadprogress',e=>progress('准备翻译包 '+Math.round(e.loaded*100)+'%'))})
 translators.set(lang,t)
 return t
}
function translateBox(phrase,lang,context){
 const insea=translateJa&&lang==='ja'
 const href='https://translate.google.com/?sl='+lang+'&tl=zh-CN&text='+encodeURIComponent(phrase)+'&op=translate'
 return '<div class="lookup">'+(window.Translator?'<button data-act="device" class="soft" data-lang="'+lang+'" data-text="'+esc(phrase)+'">本地翻译</button>':'')+(insea||advanced?'<button data-act="lookup" class="soft" data-lang="'+lang+'" data-text="'+esc(phrase)+'" data-context="'+esc(context)+'">'+(insea?'InSea 翻译':'在线翻译')+'</button>':'')+'<a target="_blank" rel="noreferrer" href="'+esc(href)+'">用 Google 翻译打开 '+icon('external-link',14)+'</a></div>'
}
const autoAttempted=new WeakSet(),autoJobs=new WeakMap()
function showTranslationProgress(owner){
 const target=$('.translation-progress')
 if(owner===song&&target&&autoJobs.has(owner))waitingInline(target,autoJobs.get(owner))
}
async function autoTranslate(owner){
 if(!translateJa||owner.lang!=='ja'||isDemo()||!prefs.zh||autoAttempted.has(owner)||
    (sharing&&syncState!=='ready')||!owner.lines.some(needsChinese))return
 autoAttempted.add(owner)
 autoJobs.set(owner,'翻译中')
 try{
   const copy=owner.lines.map(line=>({...line}))
   await fillChinese(copy,{allowPartial:true,progress:(i,n)=>{
     autoJobs.set(owner,i+' / '+n)
     showTranslationProgress(owner)
   }})
   if(!songs.includes(owner))return
   let added=0
   const lines=owner.lines.map((l,i)=>{
     if(!needsChinese(l)||!copy[i]?.zh||rawLine(l)!==rawLine(copy[i]))return l
     added++
     return {...l,zh:copy[i].zh,studyCard:l.studyCard||copy[i].studyCard}
   })
   if(added){await database('put',{...owner,lines});owner.lines=lines}
   if(owner===song&&lines.some(needsChinese))toast('部分句子尚无译文，可在歌曲选项中补全中文翻译')
 }catch{
   if(owner===song)toast('翻译暂时不可用，已保留歌词，可在歌曲选项中补全中文翻译')
 }finally{
   autoJobs.delete(owner)
   if(owner===song&&tab==='lyrics'&&page==='study')renderStudy()
 }
}
function offerTranslation(){
 const original=song,n=original.lines.filter(needsChinese).length
 if(autoJobs.has(original)){toast('正在自动补充中文翻译');return}
 if(!n){toast('中文翻译已齐全');return}
 openDialog('fill-ja','补全中文翻译','<div class="translate-song"><h3>《'+esc(original.title)+'》</h3>'+
   '<p>将缺少中文翻译的 '+n+' 句歌词发给 InSea。已有中文译文、读音和时间轴会保留，不上传音频。</p>'+
   '<p class="bad" role="status"></p><button class="primary">'+icon('languages',18)+'开始翻译</button></div>')
 const button=$('.translate-song button',modal),status=$('.bad',modal)
 button.onclick=async()=>{
   const ctrl=new AbortController()
   const cancel=()=>ctrl.abort()
   modal.addEventListener('close',cancel,{once:true})
   button.disabled=true;status.textContent=''
   try{
     const lines=original.lines.map(l=>({...l}))
     await fillChinese(lines,{signal:ctrl.signal,progress:(i,total)=>waitingInline(button,'翻译中 '+i+' / '+total)})
     if(!modal.open||!button.isConnected||song!==original)return
     await database('put',{...original,lines})
     original.lines=lines
     if(song!==original||!button.isConnected)return
     prefs.zh=true;save();close();tab='lyrics';renderStudy();toast('已补全 '+n+' 句中文翻译')
   }catch(err){
     if(ctrl.signal.aborted)return
     status.textContent=err.message||'翻译失败，请重试。'
     button.textContent='重新翻译';button.disabled=false
   }finally{modal.removeEventListener('close',cancel)}
 }
}
async function lookupSelection(el){
 const {text,lang,context}=el.dataset
 el.disabled=true;waitingInline(el,'正在翻译')
 try{
   const {zh,studyCard}=translateJa&&lang==='ja'?await requestJapanese(text):await lookup(text,lang,context)
   if(!el.isConnected||!modal.open)return
   if(!zh)throw Error('未收到译文。')
   if(studyCard)el.closest('.lookup').insertAdjacentHTML('afterend',studyNotes(studyCard,esc))
   el.replaceWith(document.createTextNode(zh))
 }catch(err){el.disabled=false;el.textContent='重新翻译';if(el.isConnected)toast(err.message||'翻译失败，请重试')}
}
function chooseTerm(i,a,b){
 const line=song.lines[i]
 if(skipEnglish(rawLine(line)))return
 pickTerm(line.words,a,b,{openDialog,modal,icon,waitingInline,
   async translate({word,index}){
     const text=word.text
     // Use only a translation for the exact selection. Never substitute the surrounding lyric.
     const cached=cardFor(text)?.zh||line.phrases?.[text]||(text===rawLine(line).trim()&&line.zh)
     const zh=cached||(translateJa?(await fetchCard(text)).zh:word.meaning)
     if(!zh)throw Error('InSea 翻译暂不可用')
     return {word:{...word,meaning:zh},index,zh}
   },
   view:({word,index})=>detail(entry(word,i,index))})
}
function phrase(i,a=0,b=song.lines[i].words.length-1){
 const l=song.lines[i]
 const fragment=l.words.slice(a,b+1).map(w=>w.text).join('').trim()
 if(skipEnglish(fragment)||skipEnglish(rawLine(l)))return
 if(song.lang==='ja')return chooseTerm(i,a,b)
 const zh=phraseMeaning(l,fragment)
 openDialog('phrase','选词翻译','<div class="explain"><h4>'+esc(fragment)+'</h4>'+
   (zh?'<p>'+esc(zh)+'</p>':translateBox(fragment,song.lang,rawLine(l)))+'</div>')
}
function empty(ic,title,copy){
 return '<div class="empty">'+icon(ic,44)+'<h2>'+title+'</h2><p>'+copy+'</p><button class="primary" data-act="study">回到歌曲学习</button></div>'
}
const matchesLearningLanguage=e=>e.lang===prefs.lang||!songs.some(s=>s.lang===e.lang)
const mistakeFilters={song:'',kind:''}
function renderCollection(){
 const matches=matchesLearningLanguage
 if(page==='recall'){
   if(session?.mode==='recall'){
     collection.innerHTML='<div class="collection-top"><h2>背单词</h2><button class="link" data-act="configure">'+icon('arrow-left',16)+'重新设置</button></div><div class="scroll"></div>'
     renderQuestion()
   }else showRecall(collection,{song,songs,prefs,resolveWord,esc,icon,start:startRecall})
   return
 }
 if(page==='missed'){
   if(session?.mode==='review'){
     collection.innerHTML='<div class="collection-top"><h2>错题重练</h2><button class="link" data-act="restart">'+icon('arrow-left',16)+'返回错题本</button></div><div class="scroll"></div>'
     renderQuestion()
   }else showMistakes(collection,prefs.missed.filter(matches),mistakeFilters,{
     icon,esc,empty,
     review(items){begin('review',items);renderCollection()},
     master(item){
       prefs.missed=prefs.missed.filter(m=>m.key!==item.key)
       save();renderCollection();toast('已标为掌握')
     }
   })
   return
 }
 const savedWords=prefs.words.filter(matches)
 const prior=$('.scroll[data-book="'+bookTab+'"]',collection)
 const query=prior?.querySelector('.search input')?.value||''
 const scrollTop=prior?.scrollTop||0
 const history=bookTab==='viewed'
 const words=history?Object.keys(languages).filter(lang=>matches({lang})).flatMap(lang=>viewedCards(lang,songs,prefs.words)):savedWords
 const marks=prefs.marked.map(key=>{const [id,n]=key.split('|');const s=songs.find(s=>s.id===id);return s&&s.lines[n]?{line:s.lines[n],s,n}:null}).filter(o=>o&&matches(o.s))
 collection.innerHTML='<div class="collection-top"><h2>生词本</h2>'+
 '<div class="segments book-tabs">'+[['words','单词 '+savedWords.length],['viewed','看过的词卡'],['marks','收藏句子 '+marks.length]].map(([key,label])=>'<button data-act="book-tab" data-id="'+key+'" class="'+(bookTab===key?'on':'')+'" aria-pressed="'+(bookTab===key)+'">'+label+'</button>').join('')+'</div></div><div class="scroll"></div>'
 const area=$('.scroll',collection)
 if(bookTab==='words'||history){
   area.dataset.book=bookTab
   if(words.length)showBookList(area,words,{history,query,icon,esc,renderRows:wordList,confirm:confirmBookRemoval})
   else area.innerHTML=history?empty('book-open','还没有看过的词卡','在歌词中点击单词，就能在这里再次查阅。'):empty('book-marked','还没有收藏的单词','在歌词中长按单词，就能把它加入生词本。')
   area.scrollTop=scrollTop
 }else{
   area.innerHTML=marks.map(({line:l,s,n})=>'<article><button data-act="locate" data-id="'+s.id+'" data-i="'+n+'" class="at">'+icon('circle-play',16)+esc(s.title)+' · '+(untimed(s)?'第 '+(+n+1)+' 句':fmt(l.time))+'</button><h4>'+l.words.map(ruby).join('')+'</h4><p>'+esc(l.zh)+'</p>'+btn('unmark','移除收藏','bookmark',19,'data-id="'+s.id+'" data-i="'+n+'" aria-pressed="true"',true)+'</article>').join('')||empty('bookmark','还没有收藏的句子','点击歌词右侧的书签，就可以收藏整句。')
 }
}
function startRecall(draw,items=draw()){
 begin('recall',items)
 session.draw=draw
 renderCollection()
}
function begin(mode,items){
 if(isPlaying())pause()
 session=mode==='quiz'?quizzes.open(song,prefs,quizEnabled):
   {items:items??questions(song,mode,prefs.grammar,prefs.mastery),mode,target:prefs.mastery,index:0,score:0,feedback:null,failed:[]}
}
function quizResultView(el){
 const {items,score,notice}=session
 const remaining=availableItems({items,index:0,target:prefs.mastery},prefs.grammar).length
 el.innerHTML='<div class="drill"><div class="empty">'+icon('circle-check',42)+
   '<h2>'+(items.length?'本轮答对 '+score+' / '+items.length+' 题':'本轮考点都已掌握')+'</h2>'+
   (notice?'<p role="alert" class="bad">已保留本轮成绩。'+esc(notice)+'</p>':
     '<p>'+(remaining?'答对的题目已从错题本移除。':'挑战新题目，继续练习其他考点。')+'</p>')+
   '<div class="quiz-actions">'+
   (remaining?'<button class="soft" data-act="quiz-replay">'+icon('rotate-ccw',17)+'重练本轮</button>':'')+
   '<button class="primary" data-act="quiz-challenge">'+icon('sparkles',17)+'挑战新题目</button></div>'+
   (notice?'<button class="link" data-act="quiz-local">使用本地练习</button>':'')+'</div></div>'
}
function questionArea(){return page==='study'?$('.body',study):$('.scroll',collection)}
function renderQuestion(el=questionArea()){
 const {mode,items,index,score,feedback}=session,q=items[index]
 el.scrollTop=0
 if(session.reading){
   el.innerHTML='<div class="drill quiz-loading"><div role="status">正在读取本轮练习…</div></div>'
   return
 }
 if(session.request||session.message){
   el.innerHTML='<div class="drill quiz-loading"><div role="status">'+
     (session.request?waitingCard('quiz'):'<p>'+esc(session.message)+'</p><button class="primary" data-act="quiz-retry">重新出题</button>')+
     '<button class="link" data-act="quiz-local">'+(session.request?'取消并使用本地练习':'使用本地练习')+'</button></div></div>'
   return
 }
 const choose=['blank','dictation'].includes(mode)?'<div class="segments"><button class="'+(mode==='blank'?'on':'')+'" data-act="mode" data-id="blank">完形填空</button><button class="'+(mode==='dictation'?'on':'')+'" data-act="mode" data-id="dictation">整句默写</button></div>':''
 if(!q){
   if(mode==='quiz')return quizResultView(el)
   if(!items.length){el.innerHTML=empty('notebook-pen','暂无练习题','这首歌暂时没有适合练习的内容。');return}
   el.innerHTML='<div class="drill">'+choose+'<div class="empty">'+icon('circle-check',42)+'<h2>本轮答对 '+score+' / '+items.length+' 题</h2><p>答对的题目已从错题本移除。</p>'+
     (mode==='recall'&&session.failed.length?'<button class="soft" data-act="retry-round">重练本轮错题 · '+session.failed.length+'</button>':'')+
     '<button class="primary" data-act="restart">'+(mode==='review'?'完成复习':'再练一轮')+'</button></div></div>'
   return
 }
 const replay=q.kind==='整句默写'||q.kind==='歌词填空'
 el.innerHTML='<div class="drill'+(q.recall?' recall-quiz':'')+'">'+choose+'<div class="status"><span>'+esc(q.kind)+'</span><small>'+(index+1)+' / '+items.length+'</small><div><i style="width:'+100*(index+1)/items.length+'%"></i></div></div>'+
 '<h2'+(q.recall&&q.recall!=='ja'?' lang="ja"':'')+'>'+esc(q.face||q.prompt)+'</h2><p>'+esc(q.hint)+'</p>'+
 (replay?'<button class="link" data-act="listen">'+icon('volume-2',17)+'听这一句</button>':'')+
 '<form id="question">'+(q.options?q.options.map((s,i)=>'<label class="option"><input name="answer" type="'+(q.multiple?'checkbox':'radio')+'" value="'+(q.knowledgeId?i:esc(s))+'"'+(q.multiple?'':' required')+'><b>'+String.fromCharCode(65+i)+'</b><span>'+esc(s)+'</span></label>').join(''):'<input name="answer" aria-label="输入答案" placeholder="输入答案" autocomplete="off" maxlength="1200" required>')+
 '<button class="primary" type="submit">提交答案</button>'+(q.recall?'<button class="link" type="button">想不起来</button>':'')+'</form><div id="feedback" aria-live="polite"></div></div>'
 const f=$('#question',el)
 f.onsubmit=e=>{
   e.preventDefault()
   const values=new FormData(f).getAll('answer')
   if(q.knowledgeId){
     if(!values.length){toast('请先选择答案');return}
     const {given,right,selected}=gradeChoices(q,values)
     grade(given,right,selected)
     return
   }
   const given=values[0]?.trim()
   if(!given){toast('请输入答案');return}
   grade(given,correct(q,given))
 }
 if(q.recall)$('[type=button]',f).onclick=()=>grade('想不起来',false)
 function grade(given,right,selected){
   if(session.feedback||session.items[session.index]!==q)return
   const count=recordGrammar(prefs.grammar,q,right,session.target)
   session.feedback={given,right,count,selected}
   prefs.missed=updateMistakes(prefs.missed,q,given,right)
   if(right)session.score++
   else session.failed.push(q)
   if(right&&count===session.target){
     const point=grammarPoint(q)
     session.items=items.filter((t,i)=>i<=index||grammarPoint(t)!==point)
     prefs.missed=prefs.missed.filter(t=>grammarPoint(t)!==point)
   }
   if(mode==='quiz')quizzes.save(session)
   save();showFeedback(q,el)
 }
 if(feedback)showFeedback(q,el)
}
function showFeedback(q,el){
 const {right,given,count,selected}=session.feedback
 const f=$('#question',el)
 for(const input of $$('input',f)){
   if(q.options){
     input.checked=q.knowledgeId?selected.includes(Number(input.value)):input.value===given
     if(q.knowledgeId?q.correct.includes(Number(input.value)):input.value===q.answer)input.parentElement.classList.add('correct')
     else if(input.checked)input.parentElement.classList.add('wrong')
   }else input.value=given
   input.disabled=true
 }
 for(const button of $$('button',f))button.hidden=true
 const mastery=count==null?'':'<p class="grammar-progress">'+esc(q.knowledgeName||'此考点')+' · 已答对 '+count+' / '+session.target+' 次'+(count===session.target?' · 已掌握，随堂练习不再出题':'')+'</p>'
 const allow=!right&&!q.options&&given!=='想不起来'&&['ja','zh'].includes(q.recall)
 const feedback=$('#feedback',el)
 feedback.innerHTML='<div class="explain"><b class="'+(right?'good':'bad')+'">'+(right?'回答正确':'已记入错题本')+'</b><p>答案　'+esc(q.answer)+'</p><p>'+esc(q.explain)+'</p>'+(q.evidence?'<p class="small">依据　'+esc(q.evidence)+'</p>':'')+mastery+
   (allow?'<button class="link" data-accept>我的答案也对</button>':'')+'</div><button data-act="advance" class="primary">'+(session.index+1===session.items.length?'查看结果':'下一题')+icon('arrow-right',17)+'</button>'
 if(allow)$('[data-accept]',feedback).onclick=()=>{
   session.score++;session.failed.pop();session.feedback.right=true
   prefs.missed=updateMistakes(prefs.missed,q,given,true)
   save();showFeedback(q,el)
 }
 const next=$('[data-act="advance"]',feedback)
 next.focus({preventScroll:true})
 next.scrollIntoView({block:'nearest'})
}
function listen(){
 const q=session.items[session.index],s=songs.find(s=>s.id===q.songId),l=s?.lines[q.i]
 if(!l){say(q.kind==='歌词填空'?q.prompt.replace('＿＿＿',()=>q.answer):q.answer,q.lang);return}
 pause()
 if(!s.file){say(rawLine(l),s.lang);return}
 if(song.id!==s.id){say(rawLine(l),s.lang);return}
 clearInterval(clipTimer);repeat=0
 seek(l.time);play()
 clipTimer=setInterval(()=>{if(track.paused||position()>=lineEnd(s,q.i)-.03){clearInterval(clipTimer);pause()}},35)
}

function menu(title,items){
 openDialog('menu',title,items.map(([a,ic,t,id='',selected=false])=>'<button data-act="'+a+'" data-id="'+id+'" class="menu-item">'+icon(ic,19)+esc(t)+(selected?icon('check',18):'')+'</button>').join(''))
}
function attachAudio(){
 pause()
 openDialog('attach','为《'+song.title+'》添加音频',
   '<form id="audio-form">'+audioPicker(icon,youtubeEnabled,true)+
   '<label>配套 LRC（可选）<input name="lrc" type="file" accept=".lrc,.txt"></label>'+
   '<p class="small">保留这 '+song.lines.length+' 句的翻译、词卡和讲解。'+(song.estimated===false?'已有时间轴，留空即可沿用。':'未选择 LRC 时先按时长估算，之后可补充时间轴。')+'</p><p class="bad"></p><button type="submit" class="primary">保存音频</button></form>')
 const f=$('#audio-form'),original=song,getFile=bindAudioPicker(f,audioLength)
 const picker=$('.audio-source',f)
 f.onsubmit=async e=>{
   e.preventDefault()
   const submit=$('button[type=submit]',f);submit.disabled=true
   if(picker)picker.disabled=true
   try{
     const file=getFile(),duration=await audioLength(file)
     const lrc=f.elements.lrc.files[0]
     const parsed=lrc?parseLyrics(await lrc.text(),duration):null
     if(!f.isConnected||!modal.open)return
     const updated={...original,file,alignmentBase:undefined,alignmentDraft:undefined,...attachTimeline(original,duration,parsed)}
     await database('put',updated)
     songs=songs.map(s=>s.id===updated.id?updated:s)
     close();mount(updated);seek(0)
     toast(!updated.estimated?'已载入音频和时间轴':'已添加音频，歌词时间为估算值')
   }catch(err){$('.bad',f).textContent=err.message;submit.disabled=false;if(picker)picker.disabled=false}
 }
}
function importSong(preset){
 if(preset==='import'){
   showSongImport({modal,openDialog,icon,esc,fmt,language:prefs.lang,lyricsEnabled,youtubeEnabled,audioLength,
     importLocal:()=>importSong('local'),saveLesson})
   return
 }
 const old=preset==='edit'?song:null
 const y=preset==='yoasobi'
 const which=old?.lang||(preset==='en'?'en':prefs.lang)
 openDialog(old?'edit':'import',old?'编辑歌曲':'导入歌曲',
 '<form id="upload-form"><div class="pair"><label>歌名<input name="title" required maxlength="250" placeholder="歌曲名称" value="'+esc(old?.title||(y?'夜に駆ける':''))+'"></label><label>歌手<input name="artist" maxlength="120" placeholder="歌手名称" value="'+esc(old?.artist||(y?'YOASOBI':''))+'"></label></div>'+
 '<label>学习语言<select name="lang" '+(old?'disabled':'')+'>'+Object.entries(languages).map(([id,l])=>'<option value="'+id+'" '+(id===which?'selected':'')+'>'+l.name+'</option>').join('')+'</select></label>'+
 audioPicker(icon,youtubeEnabled&&preset!=='local')+
 (old?.file?'<small>未选择新音频时保留原音频</small>':'')+
 (lyricsEnabled?finderMarkup(icon):'')+
 '<div class="input-caption">歌词 <label class="link">'+icon('upload',15)+'读取 LRC / TXT<input type="file" name="lyricsFile" hidden accept=".lrc,.txt"></label></div>'+
 '<textarea name="lyrics" rows="5" aria-label="歌词正文" required maxlength="'+lyricLimit+'" placeholder="'+esc(languages[which].placeholder)+'">'+esc(old&&!old.audioOnly?(untimed(old)?plainText(old):asLrc(old)):'')+'</textarea>'+
 (advanced?'<label class="consent"><input name="ai" type="checkbox"> 将歌词发给已配置的语言服务，生成中文翻译、讲解和词卡</label>':'')+
 '<p class="bad" id="error"></p><button class="primary" type="submit">'+(old?'保存修改':'开始学习')+'</button></form>',true)
 const f=$('#upload-form'),getFile=bindAudioPicker(f,audioLength),picker=$('.audio-source',f)
 if(lyricsEnabled)attachFinder(f,{icon,esc,getDuration:async()=>{
   const file=getFile()
   return file?audioLength(file):old?.file?old.duration:0
 }})
 const langField=f.elements.namedItem('lang')
 langField.onchange=()=>{f.lyrics.placeholder=languages[langField.value].placeholder}
 const abort=new AbortController()
 modal.addEventListener('close',()=>abort.abort(),{once:true})
 f.lyricsFile.onchange=async()=>{const file=f.lyricsFile.files[0];if(file){f.lyrics.value=await file.text();if(!f.elements.namedItem('title').value)f.elements.namedItem('title').value=file.name.replace(/\.\w+$/,'')}}
 f.onsubmit=async e=>{
   e.preventDefault()
   const action=$('button[type=submit]',f);action.disabled=true;action.textContent='正在分析歌词…'
   if(picker)picker.disabled=true
   try{
     const title=f.elements.namedItem('title').value.trim()
     if(!title)throw Error('请填写歌名')
     const lang=f.elements.namedItem('lang').value
     const file=getFile()||old?.file
     const duration=file?await audioLength(file):0
     await saveLesson({old,file,duration,title,lang,artist:f.artist.value.trim()||'未知歌手',
       lyrics:f.lyrics.value,ai:f.ai?.checked,signal:abort.signal,action})
   }catch(err){$('#error',f).textContent=err.message||'导入失败，请检查浏览器存储空间';action.disabled=false;action.textContent='重新导入';if(picker)picker.disabled=false}
 }
}
async function saveLesson({old,file,duration,title,lang,artist,lyrics,ai,signal,action}){
 const {rows,duration:span,estimated}=parseLyrics(lyrics,duration)
 const lines=await makeLines(rows,lang,ai,(i,n)=>action.textContent='正在生成讲解 '+i+' / '+n)
 const existing=old||songs.find(s=>s.lang===lang&&s.title===title&&s.artist.toLowerCase()===artist.toLowerCase())
 if(existing&&existing.lang===lang&&!ai)lines.forEach((l,i)=>{
   const previous=existing.lines[i]&&rawLine(existing.lines[i])===rawLine(l)?existing.lines[i]:existing.lines.find(item=>rawLine(item)===rawLine(l))
   if(previous){
     lines[i]={...previous,time:l.time,end:l.end,interlude:l.interlude,zh:l.zh||previous.zh}
     delete lines[i].charMs
   }
 })
 separateReadings(lines,lang)
 if(lang==='ja'&&translateJa&&lines.some(needsChinese)){
   try{
     await fillChinese(lines,{allowPartial:true,signal,progress:(i,total)=>waitingInline(action,'翻译中 '+i+' / '+total)})
   }catch{if(signal.aborted)return}
 }
 if(signal.aborted||!action.isConnected||!modal.open)return
 const s=retainAlignment(old,{nightArt:old?.nightArt,id:old?.id||crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),lang,file,title,artist,lines,duration:span,estimated})
 await database('put',s)
 if(old&&lyricsChanged(old,s))forgetLesson(s.id)
 autoAttempted.add(s)
 songs=[...songs.filter(t=>t.id!==s.id),s]
 close();mount(s)
 if(translateJa&&lang==='ja'&&lines.some(needsChinese))toast('已导入歌词，部分句子尚无译文，可在歌曲选项中补全中文翻译')
 else if(estimated&&file)toast('已按时长分配歌词，可在播放器中校准')
}
function calibrate(){
 if(!realAudio()||isDemo())return
 const resume=isPlaying(),original=song
 clearInterval(clipTimer)
 pause()
 openAlignment({song:original,url:source,position:position(),rate,volume:track.volume,
   dialog:modal,openDialog,close,icon,esc,rawLine,
   async persist(updated){
     await database('put',updated)
     songs=songs.map(item=>item.id===original.id?updated:item)
     song=updated
     updateTimings()
   },
   onExit(saved,at){
     if(song.id!==original.id)return
     if(saved){
       seek(at)
       render()
       toast(timings.some(Boolean)?'逐字对齐已保存':'对齐已保存，可在歌曲选项中导出 LRC')
     }
     if(resume)play()
   }
 })
}
function downloadLyrics(){
 const a=document.createElement('a');a.download=song.title+(untimed()?'.txt':'.lrc');a.href=URL.createObjectURL(new Blob([untimed()?plainText(song):asLrc(song)],{type:'text/plain;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function nav(k){
 clearInterval(clipTimer)
 if(page!==k)session=null
 if(k!=='study')pause()
 page=k;render()
}
function confirmRemoval(chosen){
 const targets=chosen.filter(s=>s&&s.id!==demoId)
 if(!targets.length)return
 const ids=targets.map(s=>s.id)
 const titles=targets.map(s=>'<li><strong lang="'+esc(s.lang)+'">'+esc(s.title)+'</strong><small>'+esc(s.artist)+'</small></li>').join('')
 openDialog('remove','删除歌曲',
   '<p>确定从'+(cloud?'云端曲库和已同步的设备':sharing?'本机曲库和已同步的浏览器':'此浏览器')+'中删除以下 '+ids.length+' 首歌曲？</p>'+
   '<ul class="remove-titles">'+titles+'</ul>'+
   '<p class="remove-note">已查看的词卡和追问记录保留在<b>「生词本 → 看过的词卡」</b>。原始音频文件、收藏的单词和错题也会保留。</p>'+
   (chosen.length>targets.length?'<p class="small">已跳过内置示例。</p>':'')+
   '<div role="alert" class="bad"></div><div class="group-actions"><button class="soft" data-act="close">取消</button><button class="primary danger">确认删除</button></div>')
 const button=$('.danger',modal)
 button.onclick=async()=>{
   if(button.disabled)return
   button.disabled=true
   try{
     // Pin legacy cache entries to their context while the source is still available.
     for(const e of viewedCards('ja',songs,prefs.words)){
       if(!e.viewedAt&&ids.includes(e.songId))rememberView(e)
     }
     await cacheDatabase('deleteMany',ids)
   }catch{
     button.disabled=false
     if(button.isConnected)$('[role=alert]',modal).textContent='无法保存词卡或更新曲库，歌曲未删除。'
     return
   }
   for(const id of ids){forgetLesson(id);mirror?.song(id)}
   removeFromLibrary(prefs,ids)
   songs=songs.filter(s=>!ids.includes(s.id))
   if(button.isConnected)close()
   if(ids.includes(song.id))mount(songs.find(s=>s.lang===song.lang&&s.id!==demoId)||demo,page)
   else{save();render()}
   toast('已删除 '+ids.length+' 首歌曲，词卡已保留')
 }
}
async function action(el){
 const {act,id}=el.dataset,i=Number(el.closest('[data-i]')?.dataset.i)
 switch(act){
 case 'close':close();break
 case 'study':case 'words':case 'recall':case 'missed':nav(act);break
 case 'tab':
   if(tab===id&&(id==='quiz'||id==='grammar'))break
   if(tab!==id)session=null
   tab=id;clearInterval(clipTimer);renderStudy();break
 case 'toggle':
   prefs[id]=!prefs[id];save();if(modal.open)close()
   if(page==='study')renderStudy();break
 case 'jump':tab='lyrics';renderStudy();seek(song.lines[i].time);play();break
 case 'line':highlightWord(null);seek(song.lines[i].time);break
 case 'play':isPlaying()?pause():play();break
 case 'prev':case 'next':seek(song.audioOnly?position()+(act==='next'?10:-10):song.lines[Math.max(0,Math.min(song.lines.length-1,idx+(act==='next'?1:-1)))].time);break
 case 'heart':toggle(prefs.likes,song.id);save();renderPlayer();toast(prefs.likes.includes(song.id)?'已加入喜欢的歌曲':'已取消喜欢');break
 case 'repeat':repeat=song.audioOnly?(repeat?0:2):(repeat+1)%3;renderPlayer();toast(['顺序播放','单句循环','单曲循环'][repeat]);break
 case 'speed':menu('播放速度',[.5,.75,1,1.25,1.5,2].map(n=>['set-speed','timer',n+'×',n,n===rate]));break
 case 'set-speed':{
   const t=position();rate=+id;track.playbackRate=rate;seek(t);renderPlayer();close();break
 }
 case 'volume':case 'mute':setVolume(prefs.volume?0:.65);renderPlayer();break
 case 'voice':if(modal.open)close();prefs.voice=!prefs.voice;save();if(!prefs.voice)stopVoice();else if(isPlaying())say(rawLine(song.lines[idx]));renderPlayer();toast(prefs.voice?'已开启逐句朗读':'已关闭逐句朗读');break
 case 'font':menu('歌词字号',[['小',.87],['标准',1],['大',1.2],['特大',1.4]].map(([t,n])=>['set-font','type',t,n,n===prefs.font]));break
 case 'set-font':prefs.font=Number(id);save();close();renderStudy();break
 case 'signout':cloud?.logout().finally(()=>location.reload());break
 case 'prefs':{
   const limits=Array.from({length:10},(_,i)=>'<option value="'+(i+1)+'"'+(prefs.mastery===i+1?' selected':'')+'>答对 '+(i+1)+' 次</option>').join('')
   openDialog('prefs','学习偏好','<div class="settings">'+switcher('kana','汉字标注假名')+switcher('zh','显示中文翻译')+switcher('follow','播放时自动跟随')+
     '<button class="toggle" data-act="font">歌词字号<span>'+({.87:'小',1:'标准',1.2:'大',1.4:'特大'})[prefs.font]+icon('chevron-right',16)+'</span></button>'+
     '<div class="mastery-setting"><span>随堂练习掌握条件<small>跨歌曲累计，下轮生效</small></span><select aria-label="随堂练习掌握条件">'+limits+'</select></div>'+
     (translateJa?switcher('autoCard','打开详解时自动发送当前日语词给 InSea 补全词卡'):'')+'</div><p class="small">'+(cloud?'云端自动同步歌曲、词卡和学习记录。此设备会保留账号专属缓存。':sharing?'本机曲库会自动同步不同浏览器中的歌曲、分组、学习进度、生词、错题和追问记录。':'当前仅保存在此浏览器中。')+'</p>'+(cloud||sharing?'<a class="link" href="transfer.html">曲库迁移</a>':'')+(cloud?'<button class="soft" data-act="signout">退出登录</button>':''))
   $('.mastery-setting select',modal).onchange=e=>{prefs.mastery=Number(e.target.value);save()}
   break
 }
 case 'attach':attachAudio();break
 case 'fill-ja':offerTranslation();break
 case 'more':{
   const items=[]
   if(isDemo()||scriptOnly())items.push(['voice','speech',prefs.voice?'关闭跟读':'开启跟读'])
   if(scriptOnly())items.push(['attach','file-audio-2','添加音频'])
   if(!isDemo())items.push(['edit','pencil','编辑歌曲与歌词'])
   if(translateJa&&song.lang==='ja'&&song.lines.some(needsChinese))items.push(['fill-ja','languages','补全中文翻译'])
   if(!song.audioOnly&&!isDemo()&&realAudio())items.push(['sync','timer','歌词对齐'])
   if(isDemo()&&!songs.some(s=>s.nightArt))items.push(['yoasobi','plus','导入《夜に駆ける》'])
   items.push(['download','download',untimed()?'导出双语歌词 TXT':'导出双语 LRC'])
   if(!isDemo())items.push(['remove','trash-2','删除歌曲'])
   menu('歌曲选项',items);break
 }
 case 'remove':confirmRemoval([song]);break
 case 'sync':calibrate();break
 case 'download':downloadLyrics();close();break
 case 'library':if(modal.open)close();nav('library');mirror?.refresh();break
 case 'song':case 'locate':close();mount(songs.find(s=>s.id===id));if(act==='locate')seek(song.lines[i].time);break
 case 'import':case 'yoasobi':case 'edit':importSong(act);break
 case 'language':menu('学习语言',Object.entries(languages).map(([k,l])=>['switch','globe',l.name,k,k===prefs.lang]));break
 case 'switch':{
   const found=songs.find(s=>s.lang===id)
   if(!found){importSong(id);break}
   close();if(id!==prefs.lang)mount(found);break
 }
 case 'mark':{
   toggle(prefs.marked,markKey(i));save()
   const on=prefs.marked.includes(markKey(i))
   el.setAttribute('aria-pressed',on);el.innerHTML=icon('bookmark',19,on);toast(on?'句子已收藏到生词本':'已取消收藏');break
 }
 case 'unmark':toggle(prefs.marked,id+'|'+i);save();renderCollection();break
 case 'translate':phrase(i);break
 case 'device':
   el.disabled=true
   try{
     const t=await deviceTranslator(el.dataset.lang,message=>el.textContent=message)
     el.replaceWith(document.createTextNode(await t.translate(el.dataset.text)))
   }catch{el.textContent='本地翻译不可用'}
   break
 case 'lookup':await lookupSelection(el);break
 case 'complete-card':await completeCard(el);break
 case 'book-tab':bookTab=id;renderCollection();break
 case 'delete-word':deleteBookEntries([visibleWords[i]]);break
 case 'word':detail(visibleWords[i]);break
 case 'explain-word':detail(entry(song.lines[i].words[Number(el.dataset.token)],i,Number(el.dataset.token)));break
 case 'save-word':{
   const e=visibleWords[i];saveWord(e)
   if(page==='words')renderCollection()
   else{el.setAttribute('aria-pressed',saved(e));el.innerHTML=icon('bookmark',18,saved(e))}
   break
 }
 case 'save-detail':saveWord(selected);detail(selected,true);if(page==='words'||tab==='vocab')render();break
 case 'say':say(selected.lang==='ja'?pronunciation(selected.word):selected.word.text,selected.lang);break
 case 'say-term':say(el.dataset.sound||el.dataset.read||el.dataset.kana,selected.lang);break
 case 'speak-word':say(pronunciation(visibleWords[i].word),visibleWords[i].lang);break
 case 'mode':practice=id;begin(id);renderQuestion();break
 case 'quiz-local':case 'quiz-retry':case 'quiz-replay':case 'quiz-challenge':
   if(isPlaying())pause()
   session=quizzes.open(song,prefs,quizEnabled,act.slice(5))
   renderQuestion();break
 case 'listen':listen();break
 case 'configure':session=null;renderCollection();break
 case 'retry-round':startRecall(session.draw,session.failed);break
 case 'restart':
   if(session.mode==='review'){clearInterval(clipTimer);pause();session=null;renderCollection()}
   else if(session.mode==='recall')startRecall(session.draw)
   else {begin(session.mode);renderQuestion()}break
 case 'advance':
   session.index++;session.feedback=null
   if(session.mode==='quiz')quizzes.save(session)
   renderQuestion();break
 }
}
function setVolume(n){
 prefs.volume=n;track.volume=n;save()
 $('#volume').style.setProperty('--volume',n*100+'%')
 $('[data-act="mute"]').innerHTML=icon(n?'volume-2':'volume-x',18)
}
document.oninput=e=>{
 if(e.target.id==='seek')seek(+e.target.value)
 if(e.target.id==='volume')setVolume(+e.target.value)
}

let press=null,suppress=0
function highlightWord(line,a,b=a){
 $$('.word-picked',study).forEach(el=>el.classList.remove('word-picked'))
 if(!line)return
 $$('[data-w]',line).forEach((el,j)=>{
   if(j>=Math.min(a,b)&&j<=Math.max(a,b))el.classList.add('word-picked')
 })
}
function endPress(cancel=false){
 if(!press)return
 const {line,i,a,b,held,timer,target}=press
 target.classList.remove('word-press')
 clearTimeout(timer);press=null
 $$('.selecting').forEach(w=>w.classList.remove('selecting'))
 if(cancel||!held&&a===b)return
 suppress=Date.now()+450
 highlightWord(line,a,b)
 if(a===b){
   const w=song.lines[i].words[a]
   if(!/[\p{L}\p{N}]/u.test(w.text))return
   const item=entry(w,i,a)
   saveWord(item,true);quickWord(line.querySelector('[data-w="'+a+'"]'),item)
 }else phrase(i,Math.min(a,b),Math.max(a,b))
}
document.addEventListener('pointerdown',ev=>{
 const target=ev.target.closest('[data-w][role=button]')
 if(!target||ev.button!==0)return
 const line=target.closest('.line'),a=+target.dataset.w
 target.classList.add('word-press')
 press={target,line,i:+line.dataset.i,a,b:a,x:ev.clientX,y:ev.clientY,held:false}
 press.timer=setTimeout(()=>{if(press){press.held=true;target.classList.add('selecting')}},450)
})
document.addEventListener('pointermove',ev=>{
 if(!press)return
 const {line,a,x,y,held}=press
 if(!held&&Math.abs(y-ev.clientY)>10&&Math.abs(x-ev.clientX)<10){endPress(true);return}
 const w=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-w]')
 if(!w||w.closest('.line')!==line)return
 const b=+w.dataset.w
 if(a!==b){press.held=true;clearTimeout(press.timer)}
 if(press.held){
   press.target.classList.remove('word-press')
   press.b=b
   $$('[data-w]',line).forEach((el,j)=>el.classList.toggle('selecting',j>=Math.min(a,b)&&j<=Math.max(a,b)))
 }
})
document.addEventListener('pointerup',()=>endPress())
document.addEventListener('pointercancel',()=>endPress(true))
document.addEventListener('contextmenu',e=>{if(e.target.closest('.original'))e.preventDefault()})
document.addEventListener('click',ev=>{
 if(Date.now()<suppress&&!ev.target.closest('dialog,.gloss')){ev.preventDefault();return}
 const w=ev.target.closest('[data-w]'),line=ev.target.closest('.line')
 if(w){
   const i=+line.dataset.i,j=+w.dataset.w,word=song.lines[i].words[j]
   if(skipEnglish(word.text)||skipEnglish(rawLine(song.lines[i])))return
   highlightWord(line,j)
   if(/[\p{L}\p{N}]/u.test(word.text))quickWord(w,entry(word,i,j))
   return
 }
 const el=ev.target.closest('[data-act]')
 if(el)action(el).catch(e=>{console.error(e);toast('操作失败，请重试')})
 else if(line){highlightWord(null);seek(song.lines[Number(line.dataset.i)].time)}
})
document.addEventListener('keydown',e=>{
 if(e.target.matches('input,textarea,select,button')||modal.open)return
 if(e.target.matches('[data-w]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();return}
 if(e.code==='Space'&&page==='study'){e.preventDefault();isPlaying()?pause():play()}
})
sharing=!!cloud
const featuresReady=fetch('/api/features').then(r=>r.json()).then(features=>{
 sharing=features.sync===true||sharing
 advanced=features.enabled
 lyricsEnabled=features.lyrics===true
 youtubeEnabled=!!cloud||features.youtube===true
 quizEnabled=features.quiz===true
  grammarEnabled=features.grammar===true
 translateJa=features.translateJa===true
 tutorBackend=features.tutor||null
}).catch(()=>{})
if('speechSynthesis'in window)speechSynthesis.getVoices()
// Private lessons are loaded once per browser and are excluded from deployment.
async function localLesson(){
 if(!['localhost','127.0.0.1'].includes(location.hostname))return null
 try{
   const res=await fetch('local/lesson.txt',{cache:'no-store'})
   if(!res.ok)return null
   const {id,title,artist,lang,dict,texts}=await res.json()
   if(prefs.loadedLesson===id)return null
   let duration=0
   const lines=texts.map(({tokens,...l})=>{
     const words=tokens.map(t=>dict[t])
     const time=duration
     const size=words.reduce((n,w)=>n+(w.reading||w.text).length,0)
     duration+=Math.max(3,1.4+size*.21)
     return {...l,words,time}
   })
   return {id,title,artist,lang,lines,duration,estimated:true,nightArt:true}
 }catch{return null}
}
// Keep a user's word cards and existing lesson intact when matching media is added.
async function diskLibrary(){
 if(!['localhost','127.0.0.1'].includes(location.hostname))return []
 try{
   const r=await fetch('/api/library',{cache:'no-store'})
   return r.ok?await r.json():[]
 }catch{return []}
}
async function readTrack(entry){
 const r=await fetch('/api/media?file='+encodeURIComponent(entry.name),{cache:'no-store'})
 if(!r.ok)throw Error('找不到音频，请确认文件仍在音频文件夹')
 const blob=await r.blob()
 return new File([blob],entry.name,{type:blob.type})
}
async function bindLocal(existing,media){
 if(!media||!media.lrc)return existing
 const rev=media.version+'-'+media.lrc
 if(existing.alignmentBase||existing.diskRevision===rev||!existing.diskRevision&&existing.estimated===false)return existing
 const file=await readTrack(media)
 const duration=await audioLength(file)
 const {rows,estimated}=parseLyrics(media.lrc,duration)
 const clean=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'')
 if(estimated||rows.length!==existing.lines.length||rows.some((r,i)=>clean(r.text)!==clean(rawLine(existing.lines[i])))){
   toast('同名 LRC 与歌词不一致，保留已有课程');return existing
 }
 const lines=existing.lines.map((l,i)=>{
   const words=l.words.map(w=>existing.nightArt&&w.text==='明日'?{...w,reading:'あす',syn:'あした（明天，另一读法）'}:w)
   return {...l,words,time:rows[i].time,end:rows[i].end,interlude:rows[i].interlude}
 })
 const updated={...existing,lines,file,duration,estimated:false,diskRevision:rev}
 await database('put',updated)
 if(!existing.file)prefs.positions[existing.id]=0
 return updated
}
const syncLabel=()=>!sharing?'仅此浏览器':syncState==='offline'?'等待重新连接':syncState==='ready'?(cloud?'云端自动同步':'本机自动同步'):'正在同步…'
function updateSyncState(state){
 if(state==='conflict'){toast('两端同时编辑，已保留本地编辑副本');return}
 syncState=state
 if(state==='ready'&&page==='study'&&tab==='lyrics'&&translateJa&&song.lang==='ja'&&prefs.zh&&song.lines.some(needsChinese)&&!autoAttempted.has(song))renderStudy()
 const label=$('.lib-sync',collection)
 if(label)label.textContent=syncLabel()
 if(state==='offline')toast(cloud?'云端同步暂时中断，已保存在此设备，将自动重试':'暂未连接到本机曲库，将自动重试')
}
function applyLibraryChanges(incoming,updates){
 if(updates.has('grammar')&&session?.mode==='quiz'){
   const {index}=session
   const current=session.items[index]
   session.items=availableItems(session,prefs.grammar)
   if(page==='study'&&current!==session.items[index])renderQuestion()
 }
 let currentChanged=false
 for(const {key,song:updated} of incoming){
   if(updated){
     const index=songs.findIndex(s=>s.id===key)
     if(index<0)songs.push(updated)
     else{
       if(lyricsChanged(songs[index],updated))forgetLesson(key,!cloud)
       songs[index]=updated
     }
   }else{
     forgetLesson(key,!cloud)
     songs=songs.filter(s=>s.id!==key)
   }
   if(key===song.id)currentChanged=true
 }
 saveCache()
 if(currentChanged){
   const previous=page,oldTab=tab,playing=isPlaying()
   const target=songs.find(s=>s.id===song.id)||demo
   idx=-1;track.pause();textPlaying=false
   mount(target)
   if(previous!=='study'){page=previous;render()}
   else if(oldTab!=='lyrics'&&!session){tab=oldTab;renderStudy()}
   if(playing&&target!==demo)play()
   return
 }
 if(updates.has('positions')&&!isPlaying()&&Number.isFinite(prefs.positions[song.id])){
   const time=Math.min(duration(),prefs.positions[song.id])
   if(Math.abs(position()-time)>.1){
     if(realAudio())track.currentTime=time
     else textPos=time
     sync(true)
   }
 }
 if(page==='library'&&(incoming.length||updates.has('groups')||updates.has('likes')))render()
 if(page==='recall'&&!session&&['words','viewed','card','song'].some(k=>updates.has(k)))renderCollection()
 if((page==='words'||page==='missed')&&!session&&(['words','missed','marked','song'].some(k=>updates.has(k))||page==='words'&&bookTab==='viewed'&&(updates.has('viewed')||updates.has('card'))))renderCollection()
 if(page==='study'){
   if(updates.has('likes'))renderPlayer()
   if(!session&&(updates.has('setting')||updates.has('marked')||tab==='vocab'&&updates.has('words')))renderStudy()
 }
}
Promise.all([database('getAll'),localLesson(),diskLibrary(),featuresReady]).then(async ([all,lesson,media])=>{
 songs.push(...all)
 if(lesson&&songs.some(s=>s.id===lesson.id))prefs.loadedLesson=lesson.id
 let active=prefs.active
 if(lesson&&!songs.some(s=>s.id===lesson.id)){
   songs.unshift(lesson)
   try{await database('put',lesson);prefs.loadedLesson=lesson.id}catch{toast('本次课程只在当前页面可用')}
   active=lesson.id
 }
 for(let i=0;i<songs.length;i++){
   const existing=songs[i]
   if(existing.id===demoId)continue
   const match=media.find(m=>m.title===existing.title&&m.lrc)
   try{
     songs[i]=await bindLocal(existing,match)
     if(songs[i]!==existing&&existing.nightArt)active=existing.id
   }catch(err){console.warn(err);toast('未能载入本地音频或 LRC，已保留原课程')}
 }
 mount(songs.find(s=>s.id===active)||demo)
 if(sharing){
   mirror=connectLibrary({prefs,songs:()=>songs.filter(s=>s.id!==demoId),db:cacheDatabase,
     invalidate:(type,key)=>(type==='quiz'?quizzes:analyses).forget(key,false),
     busy:()=>modal.open||!!session||!!document.activeElement?.matches('input[type=search],textarea'),
     changed:applyLibraryChanges,status:updateSyncState})
 }
}).catch(error=>{console.error(error);mount(demo);toast('本地曲库暂不可用')})
