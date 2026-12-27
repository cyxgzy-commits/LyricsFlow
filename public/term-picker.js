// Count lyric characters only. The displayed ruby annotations are not part of a lookup.
export function termRange(words,a,b=a){
 const chars=words.flatMap(w=>Array.from(w.text))
 const offset=n=>words.slice(0,n).reduce((total,w)=>total+Array.from(w.text).length,0)
 return {chars,start:offset(Math.min(a,b)),end:offset(Math.max(a,b)+1)-1}
}
export function selectedTerm(words,start,end,input){
 const text=input.trim()
 let index=0,first=-1,last=-1
 for(const [i,w] of words.entries()){
   if(index===start)first=i
   index+=Array.from(w.text).length
   if(index===end+1)last=i
 }
 let tokens=first>=0&&last>=first?words.slice(first,last+1):[]
 // Extending the initial word in the editor can still match complete adjacent tokens.
 if(text&&tokens.map(w=>w.text).join('')!==text&&first>=0){
   const match=words.slice(first)
   let joined=''
   for(const [j,w] of match.entries()){
     joined+=w.text
     if(joined===text){tokens=match.slice(0,j+1);break}
     if(!text.startsWith(joined))break
   }
 }
 if(tokens.map(w=>w.text).join('')!==text)return {word:{text,base:text},index:-1}
 if(tokens.length===1)return {word:tokens[0],index:first}
 const reading=tokens.map(w=>w.reading||w.text).join('')
 return {word:{text,base:text,reading:/^[ぁ-ゖァ-ヶー]+$/.test(reading)?reading:''},index:first}
}

// One editor and one live result for both a drag selection and an edited lookup.
export function pickTerm(words,a,b,{openDialog,modal,icon,translate,view,waitingInline}){
 const {chars,start,end}=termRange(words,a,b)
 openDialog('pick','选词翻译','<form class="term-picker">'+
   '<label class="term-search"><input aria-label="查询内容" lang="ja" autocomplete="off" maxlength="500" placeholder="输入日语单词或短语">'+icon('pencil',16)+'</label>'+
   '<div class="term-meaning" role="status" aria-live="polite"></div>'+
   '<button type="button" class="link" hidden>查看词卡'+icon('chevron-right',15)+'</button></form>')
 const form=modal.querySelector('.term-picker'),input=form.querySelector('input')
 const result=form.querySelector('[role=status]'),more=form.querySelector('button')
 input.value=chars.slice(start,end+1).join('').trim()
 let version=0,timer,composing=false
 function update(delay=0){
   clearTimeout(timer)
   const request=++version
   const active=()=>modal.open&&form.isConnected&&version===request
   more.hidden=true
   result.textContent=''
   if(composing||!input.value.trim())return
   if(!/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(input.value)){
     result.textContent='请输入日语单词或短语'
     return
   }
   const term=selectedTerm(words,start,end,input.value)
   waitingInline(result,'正在翻译')
   async function run(){
     if(!active())return
     try{
       const item=await translate(term)
       if(!active())return
       result.textContent=item.zh
       more.hidden=false
       more.onclick=()=>view(item)
     }catch(error){
       if(!active())return
       result.textContent=error.message||'翻译暂时不可用'
       const retry=document.createElement('button')
       retry.type='button';retry.className='link';retry.textContent='重试'
       retry.onclick=()=>update()
       result.append(retry)
     }
   }
   if(delay)timer=setTimeout(run,delay)
   else run()
 }
 input.oncompositionstart=()=>{composing=true;update()}
 input.oncompositionend=()=>{composing=false;update(400)}
 input.oninput=()=>update(400)
 form.onsubmit=e=>{e.preventDefault();if(!composing)update()}
 update()
}
