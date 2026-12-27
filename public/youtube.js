import {apiFetch} from './cloud.js'

// Only the video ID crosses the API boundary. Ignore playlist and tracking parameters.
export function youtubeId(value){
 if(typeof value!=='string'||value.length>4096)return null
 const text=value.trim()
 if(!text||/[\x00-\x20\\]/.test(text))return null
 let url
 try{url=new URL(text.includes('://')?text:'https://'+text)}catch{return null}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return null
 const path=url.pathname.replace(/\/$/,'')
 let id
 if(['youtu.be','www.youtu.be'].includes(url.hostname))id=path.slice(1)
 else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname)){
   id=path==='/watch'?url.searchParams.get('v'):path.match(/^\/(?:shorts|embed|live|v)\/([^/]+)$/)?.[1]
 }
 return id&&/^[a-zA-Z0-9_-]{11}$/.test(id)?id:null
}

export async function downloadAudio(id,signal,send=apiFetch){
 if(!/^[a-zA-Z0-9_-]{11}$/.test(id))throw Error('无效的视频链接。')
 const response=await send('/api/youtube',{method:'POST',signal,
   headers:{'Content-Type':'application/json','X-LyricFlow':'1'},
   body:JSON.stringify({url:'https://www.youtube.com/watch?v='+id})})
 if(!response.ok){
   const out=await response.json().catch(()=>({}))
   const reason={401:'请重新登录后再导入。',403:'当前账号没有导入权限。',404:'转换服务尚未部署。',413:'音频超过导入上限。',504:'转换超时，请重试。'}
   throw Error(out.error||reason[response.status]||'音频转换失败，请稍后重试。')
 }
 if(response.headers.get('Content-Type')?.split(';')[0]!=='audio/mpeg')throw Error('没有收到 MP3 音频。')
 const {title,artist,language}=JSON.parse(decodeURIComponent(response.headers.get('X-LyricFlow-Track')||'{}'))
 const name=(title||id).replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,100)
 const file=new File([await response.blob()],(name||id)+'.mp3',{type:'audio/mpeg'})
 const expected=Number(response.headers.get('X-LyricFlow-Bytes'))
 if(!file.size||expected&&expected!==file.size)throw Error('MP3 接收不完整，请重试。')
 return {title:title||id,artist:artist||'',language,file}
}

export function trackDetails({title,artist,language},fallback='ja'){
 // Prefer track metadata. When the uploader supplied a video title, extract
 // common Artist - Title and Artist「Title」 forms without dropping version names.
 artist=artist.replace(/\s*(?:-\s*Topic|Official(?: YouTube)? Channel)$/i,'').trim()
 title=title.replace(/\s*[(（【\[]\s*(?:official\s+)?(?:music video|audio|video|mv|lyric[s]? video|公式MV|公式音源)\s*[)）】\]]\s*$/i,'').trim()
 title=title.replace(/^\s*[\[【(（]\s*(?:full|フル|fullフル|フルバージョン|公式|mv|official)[^\]】)）]*[\]】)）]\s*/i,'')
 const quoted=title.match(/^(.+?)\s*[「『](.+?)[」』]\s*(?:(?:Official\s+)?(?:MV|Music Video|Audio|Video)(?:\s*[／/|｜(（].*)?)?$/i)
 const pair=quoted||title.match(/^(.+?)(?:\s+[-–—]\s*|\s*[-–—]\s+)(.+)$/)
 if(pair){
   const a=pair[1].trim(),b=pair[2].replace(/\s*(?:[\[【(（]?\s*(?:cover(?:ed)?(?:\s+by\b.*)?|カバー)(?:[\]】)）]|\s*[(（【\[].*)?)\s*$/i,'').trim()||pair[2].trim()
   if(artist&&b.toLowerCase()===artist.toLowerCase())title=a
   else if(!artist||a.toLowerCase()===artist.toLowerCase()||!/^(.+?)(?:\s+version|\s+mix)$|^(?:live|remix|instrumental)$/i.test(b)){
     artist=a;title=b
   }
 }
 const code=language?.toLowerCase().split(/[-_]/)[0]
 const lang=code==='ja'||code==='en'?code:
   /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(title+artist)?'ja':
   /[a-z]/i.test(title)?'en':fallback
 return {title:title.slice(0,250),artist:artist.slice(0,120),lang}
}

export function audioPicker(icon,youtube,required=false){
 const file='<input type="file" name="file" aria-label="本地音频" accept="audio/*,.mp3,.m4a,.wav,.ogg"'+(required?' required':'')+'>'
 if(!youtube)return '<label>本地音频'+(required?'':'（可选）')+file+'</label>'
 return '<fieldset class="audio-source" aria-label="音频来源">'+
   '<div class="audio-heading"><span>音频'+(required?'':' <small>选填</small>')+'</span>'+
   '<div class="segments"><button type="button" class="on" aria-pressed="true">'+icon('file-audio-2',16)+'本地音频</button>'+
   '<button type="button" aria-pressed="false">'+icon('circle-play',16)+'YouTube 链接</button></div></div>'+file+
   '<div class="youtube-source" hidden>'+
   '<input name="video" type="text" inputmode="url" aria-label="YouTube 视频链接" placeholder="粘贴 YouTube 视频链接，自动导入 MP3" maxlength="4096" autocomplete="off" spellcheck="false" required disabled>'+
   '<div class="youtube-actions"><span role="status" aria-live="polite"></span><button type="button" class="link" hidden></button>'+
   '<a download hidden>'+icon('download',15)+'另存 MP3</a></div></div></fieldset>'
}

export function bindAudioPicker(form,audioLength){
 const {file,video,artist}=form.elements,title=form.elements.namedItem('title')
 let filled={}
 function fill(fields){
   for(const [key,input] of Object.entries({title,artist})){
     if(!input)continue
     if(!input.value.trim()||input.value===filled[key]){
       input.value=(fields[key]||'').slice(0,input.maxLength)
       filled[key]=input.value
     }
   }
 }
 const local=()=>file.files[0]
 file.onchange=()=>{if(local())fill({title:local().name.replace(/\.\w+$/,'')})}
 if(!video)return local
 const root=form.querySelector('.audio-source'),panel=form.querySelector('.youtube-source')
 const [upload,link]=root.querySelectorAll('.segments button')
 const status=panel.querySelector('[role=status]'),action=panel.querySelector('button'),save=panel.querySelector('a')
 const submit=form.querySelector('[type=submit]'),finder=form.querySelector('.find-lyrics')
 const dialog=form.closest('dialog')
 let job=null,ready=null,timer
 function stop(){
   clearTimeout(timer)
   timer=null
   job?.abort()
   job=null
 }
 function clear(){
   stop()
   ready=null
   if(save.hasAttribute('href'))URL.revokeObjectURL(save.href)
   save.removeAttribute('href')
   save.hidden=true
 }
 function show(text,button='',state=''){
   status.textContent=text
   status.className=state
   action.textContent=button
   action.hidden=!button
   submit.disabled=!video.disabled&&!ready
   if(finder)finder.disabled=submit.disabled
 }
 function changed(){
   form.dispatchEvent(new Event('audiochange'))
   const error=form.querySelector('p.bad')
   if(error)error.textContent=''
 }
 async function start(){
   timer=null
   const id=youtubeId(video.value)
   if(!id||video.disabled||!form.isConnected||!dialog.open)return
   const request=new AbortController()
   job=request
   show('正在下载并转换 MP3…','取消','busy')
   try{
     const data=await downloadAudio(id,request.signal)
     const seconds=Math.round(await audioLength(data.file))
     if(job!==request||!form.isConnected||!dialog.open)return
     ready={...data,time:Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
     save.href=URL.createObjectURL(data.file)
     save.download=data.file.name
     save.hidden=false
     fill(ready)
     show('MP3 已就绪 · '+ready.time,'','ready')
   }catch(err){
     if(job===request)show(err instanceof TypeError?'连接失败，请重试或上传本地音频。':err.message,'重试','bad')
   }finally{
     if(job===request)job=null
   }
 }
 function schedule(){
   clear()
   changed()
   fill({})
   if(!video.value.trim())return show('仅限本人创作或已获下载授权的音频。')
   if(!youtubeId(video.value))return show('请粘贴单个 YouTube 视频的完整链接。','','bad')
   show('准备导入 MP3…','取消','busy')
   timer=setTimeout(start,450)
 }
 function select(online){
   if(online===file.disabled)return
   stop()
   changed()
   upload.classList.toggle('on',!online)
   link.classList.toggle('on',online)
   upload.setAttribute('aria-pressed',String(!online))
   link.setAttribute('aria-pressed',String(online))
   panel.hidden=video.disabled=!online
   file.hidden=file.disabled=online
   if(!online){
     fill({title:local()?.name.replace(/\.\w+$/,'')})
     show('')
   }else{
     if(ready){fill(ready);show('MP3 已就绪 · '+ready.time,'','ready')}
     else schedule()
     video.focus()
   }
 }
 upload.onclick=()=>select(false)
 link.onclick=()=>select(true)
 video.oninput=schedule
 video.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 action.onclick=()=>{
   if(job||timer){
     stop()
     show('已取消导入。','重试')
   }else start()
 }
 dialog.addEventListener('close',clear,{once:true})
 return ()=>{
   if(!file.disabled)return local()
   if(!ready)throw Error('请先完成音频导入。')
   return ready.file
 }
}
