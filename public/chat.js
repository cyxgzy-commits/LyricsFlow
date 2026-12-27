import {apiFetch,scoped} from './cloud.js'
const sessions=new Map()
export const chatPrefix=scoped('lyricflow.tutor.v1.')
// Use the displayed word, not its lemma. Different inflections can prompt different questions.
export const threadId=entry=>'card:'+JSON.stringify([entry.lang,entry.word.text])
const validTurn=h=>typeof h?.question==='string'&&typeof h.answer==='string'
export function cardHistory(entry,history,legacy){
 const text=entry.word.text
 const matching=h=>validTurn(h)&&h.word===text
 // Concurrent sync may deliver the failed and retried versions of the same turn.
 const unique=new Map()
 if(Array.isArray(history))for(const h of history){
   if(matching(h)&&(!unique.has(h.id)||!h.error))unique.set(h.id,h)
 }
 const current=[...unique.values()]
 const seen=new Set(current.map(h=>h.id))
 const older=[]
 if(Array.isArray(legacy))legacy.forEach((h,index)=>{
   if(!matching(h))return
   const id='legacy:'+JSON.stringify([entry.songId,index])
   if(!seen.has(id))older.push({...h,id})
 })
 return older.concat(current)
}
function threadFor(entry){
 const id=threadId(entry)
 let thread=sessions.get(id)
 if(!thread){
   thread={id,entry,history:[],pending:null,warning:''}
   sessions.set(id,thread)
   try{
     const saved=JSON.parse(localStorage.getItem(chatPrefix+id)||'[]')
     thread.history=cardHistory(entry,saved)
   }catch{thread.warning='无法读取之前的问答。'}
 }
 // Older versions stored mixed conversations by song. Copy matching turns only, once.
 try{
   const legacy=JSON.parse(localStorage.getItem(chatPrefix+entry.songId)||'[]')
   const merged=cardHistory(entry,thread.history,legacy)
   if(merged.length>thread.history.length){
     thread.history=merged
     persist(thread)
   }
 }catch{thread.warning='无法读取旧版问答。'}
 return thread
}
function persist(thread){
 const {id,history}=thread
 try{
   localStorage.setItem(chatPrefix+id,JSON.stringify(history))
   window.dispatchEvent(new CustomEvent('library-change',{detail:{type:'chat',key:id}}))
   thread.warning=''
 }catch{thread.warning='浏览器存储不可用，本次改动仅保留到刷新前。'}
}
function refresh(thread){
 document.querySelector('#tutor')?.dispatchEvent(new CustomEvent('tutor-change',{detail:thread}))
}
export function receiveThread(id,history){
 const thread=sessions.get(id)
 if(!thread)return
 thread.history=cardHistory(thread.entry,history)
 refresh(thread)
}
export function priorTurns(history,parentId){
 // An explicit follow-up only needs the chain ending at the selected answer.
 let turns=history
 if(parentId){
   turns=[]
   for(let i=history.length-1;i>=0&&parentId;i--){
     if(history[i].id!==parentId)continue
     turns.push(history[i])
     parentId=history[i].parentId
   }
   turns.reverse()
 }
 return turns.filter(h=>h.answer).map(({lineNumber,word,sentence,question,answer})=>({lineNumber,word,sentence,question,answer}))
}

async function askOnline(lang,context,question,history){
 const response=await apiFetch('/api/tutor',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({lang,context,question,history}),
   signal:AbortSignal.timeout(95000)
 })
 const data=await response.json()
 if(!response.ok||typeof data.answer!=='string'||!data.answer.trim())return {error:data.error||'暂时没有收到回复。'}
 return {answer:data.answer.trim(),source:data.source||'language'}
}

// AI output is plain text. Support basic emphasis without inserting model-supplied HTML.
function richText(answer,esc){
 return esc(answer).replace(/^#{1,5} +(.+)$/gm,'<strong>$1</strong>')
   .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
   .replace(/`([^`\n]+)`/g,'<code>$1</code>')
   .replace(/^[-*] /gm,'• ')
}

export function attachChat(modal,e,{find,context,esc,icon,backend}){
 const root=modal.querySelector('#tutor'),thread=threadFor(e)
 root.innerHTML='<h3>'+icon('message-circle',20)+'继续追问</h3>'+
   '<div class="answers" aria-label="这张词卡的问答"></div>'+
   '<div class="composer">'+
   (backend==='language'?'<label class="chat-note"><input type="checkbox"> 在线追问，会发送当前词卡、所在句和相关问答</label>':'')+
   '<div class="reply-preview" hidden>'+icon('corner-down-left',16)+'<span></span><button type="button" aria-label="取消追问">'+icon('x',16)+'</button></div>'+
   '<form class="ask-form"><input aria-label="关于这个词的问题" required maxlength="600" autocomplete="off" placeholder="问问「'+esc(e.word.text)+'」的用法…"><button class="primary" type="submit">提问</button></form>'+
   '<small class="chat-warning" role="status"></small><span class="answer-status" role="status"></span></div>'
 const input=root.querySelector('.ask-form input'),log=root.querySelector('.answers')
 const preview=root.querySelector('.reply-preview'),submit=root.querySelector('.ask-form button')
 const optIn=root.querySelector('.chat-note input')
 const online=()=>!!backend&&(!optIn||optIn.checked)
 let replyTo=null
 function reply(turn){
   replyTo=turn
   preview.hidden=!turn
   preview.querySelector('span').textContent=turn?.question||''
   submit.textContent=turn?'追问':'提问'
   input.placeholder=turn?'继续问这个问题…':'问问「'+e.word.text+'」的用法…'
   input.focus({preventScroll:true})
   if(turn)root.querySelector('.composer').scrollIntoView({block:'nearest'})
 }
 preview.querySelector('button').onclick=()=>reply(null)
 function exchange(h,parent){
   const quote=parent?'<div class="reply-origin">'+icon('corner-down-left',15)+'<span>'+esc(parent.question)+'</span></div>':''
   return '<details class="exchange" data-turn="'+esc(h.id)+'"><summary><span>'+esc(h.question)+'</span>'+icon('chevron-right',17)+'</summary>'+
     '<div class="answer-detail">'+quote+
     (h.error?'<div class="chat-error">'+esc(h.error)+'</div>':'')+
     (h.answer?'<p>'+richText(h.answer,esc)+'</p>':'')+
     '<div class="answer-actions">'+
     (h.answer?'<button type="button" class="link" data-reply>'+icon('corner-down-left',16)+'继续追问</button>':'')+
     (h.error?'<button type="button" class="link" data-retry>'+(online()?'重新提问':'复制问题和原句')+'</button>':'')+
     '<button type="button" data-collapse>收起</button></div></div></details>'
 }
 function draw(){
   const busy=!!thread.pending,offset=log.scrollTop
   const expanded=new Set([...log.querySelectorAll('details[open]')].map(d=>d.dataset.turn))
   const byId=new Map(thread.history.map(h=>[h.id,h]))
   log.innerHTML=thread.history.map(h=>exchange(h,byId.get(h.parentId))).join('')+
     (busy?'<div class="pending-turn">'+esc(thread.pending.question)+'<div class="chat-pending" role="status">正在整理回答…</div></div>':'')
   if(!log.childElementCount)log.innerHTML='<div class="chat-empty">'+icon('message-circle',30)+'<span>关于「'+esc(e.word.text)+'」，你想问什么？</span></div>'
   for(const item of log.querySelectorAll('details')){
     if(expanded.has(item.dataset.turn))item.open=true
     const h=byId.get(item.dataset.turn)
     const follow=item.querySelector('[data-reply]'),retry=item.querySelector('[data-retry]')
     if(follow)follow.onclick=()=>reply(h)
     if(retry)retry.onclick=async()=>{
       if(online()){ask(h.question,h.parentId,h.id);return}
       const text='请结合「'+(h.sentence||e.line)+'」解释「'+e.word.text+'」。'+h.question
       try{await navigator.clipboard.writeText(text);retry.textContent='已复制'}catch{input.value=text;input.select()}
     }
     item.querySelector('[data-collapse]').onclick=()=>{
       item.open=false
       item.querySelector('summary').focus({preventScroll:true})
       item.scrollIntoView({block:'nearest'})
     }
   }
   root.querySelectorAll('[data-reply],[data-retry],.ask-form button').forEach(el=>el.disabled=busy)
   input.disabled=busy
   root.querySelector('.chat-warning').textContent=thread.warning
   root.querySelector('.answer-status').textContent=''
   log.scrollTop=offset
 }
 root.addEventListener('tutor-context',event=>{({find,context}=event.detail)})
 root.addEventListener('tutor-change',event=>{if(event.detail===thread)draw()})
 if(optIn)optIn.onchange=draw
 async function ask(value,parentId=replyTo?.id,retryId){
   const question=value.trim()
   if(thread.pending||!question)return
   const id=retryId||crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
   const turn={id,parentId,question,answer:'',lineNumber:context.lineNumber,word:e.word.text,sentence:e.line}
   const history=priorTurns(thread.history.filter(h=>h.id!==retryId),parentId)
   thread.pending=turn
   if(!retryId){
     input.value=''
     reply(null)
   }
   draw()
   log.lastElementChild.scrollIntoView({block:'nearest'})
   try{
     if(online())Object.assign(turn,await askOnline(e.lang,context,question,history))
   }catch(err){
     turn.error=err.name==='TimeoutError'?'等待回复超时。':'连接失败，请检查网络后重试。'
   }finally{
     if(!turn.answer){
       turn.answer=find(question)||''
       if(!turn.answer&&!turn.error)turn.error='本地讲解暂时没有收录这个问题。可以复制问题和原句到对话里继续问。'
     }
     const previous=thread.history.findIndex(h=>h.id===id)
     if(previous>=0)thread.history[previous]=turn
     else thread.history.push(turn)
     thread.pending=null
     persist(thread)
     refresh(thread)
     if(root.isConnected&&modal.open){
       const result=[...log.querySelectorAll('details')].find(d=>d.dataset.turn===id)
       if(result){
         if(turn.error)result.open=true
         else if(!result.open){
           result.classList.add('answered')
           result.addEventListener('toggle',()=>result.classList.remove('answered'),{once:true})
           root.querySelector('.answer-status').textContent='回答已就绪，点击问题查看。'
         }
         result.scrollIntoView({block:'nearest'})
       }
     }
   }
 }
 root.querySelector('.ask-form').onsubmit=ev=>{ev.preventDefault();ask(input.value)}
 draw()
}
