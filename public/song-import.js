import {downloadAudio,trackDetails,youtubeId} from './youtube.js'
import {inspectLyrics,requestLyrics} from './lyrics-finder.js'
import {languages} from './course.js'
import {waitingCard} from './waiting.js'
import {apiFetch} from './cloud.js'

export function timedLyrics(result,duration,lang){
 if(!result.lyrics?.trim())throw Error(result.message||'没找到歌词，请补充专辑或版本信息再试。')
 const info=inspectLyrics(result,duration,lang)
 if(!info.timed)throw Error('只找到了纯文本歌词，请补充版本信息，或选择带时间轴的 LRC 文件。')
 if(info.overrun)throw Error('歌词时间超出了音频长度，请换一个版本。')
 return info
}

const retryDelays=[1000,2000,4000]
function waitForRetry(ms,signal){
 return new Promise((resolve,reject)=>{
   signal.throwIfAborted()
   const timer=setTimeout(()=>{
     signal.removeEventListener('abort',abort)
     resolve()
   },ms)
   function abort(){
     clearTimeout(timer)
     reject(signal.reason)
   }
   signal.addEventListener('abort',abort,{once:true})
 })
}

export async function generateLyrics({title,artist,description,duration,lang},signal,onRetry){
 for(let attempt=0;;attempt++){
   signal.throwIfAborted()
   try{
     const result=await requestLyrics(title,artist,description,duration,signal)
     signal.throwIfAborted()
     return timedLyrics(result,duration,lang)
   }catch(err){
     if(signal.aborted||err.name==='AbortError')throw err
     if(attempt===retryDelays.length){
       const reason=err instanceof TypeError?'连接失败，请稍后再试。':err.message
       throw Error('已自动重试 '+attempt+' 次，仍未生成歌词。'+reason,{cause:err})
     }
     onRetry(attempt+1,retryDelays.length)
     await waitForRetry(retryDelays[attempt],signal)
   }
 }
}

function recordPlayer(){
 const bars=Array.from({length:14},(_,i)=>'<i style="--beat:'+(-i*.137)+'s;--peak:'+
   Math.round(12+Math.sin(i*.71)**2*(15+i*2.3))+'px"></i>').join('')
 return '<div class="vinyl-player" aria-hidden="true"><div>'+bars+'</div><span></span><div>'+bars+'</div></div>'
}

export function showSongImport({modal,openDialog,icon,esc,fmt,language,lyricsEnabled,youtubeEnabled,audioLength,importLocal,saveLesson}){
 openDialog('import','导入歌曲','<div class="song-import"></div>',true)
 const root=modal.querySelector('.song-import')
 const $=selector=>root.querySelector(selector)
 let job,link=''
 function cancel(){
   job?.abort()
   job=null
 }
 function start(){
   cancel()
   job=new AbortController()
   return job.signal
 }
 const active=signal=>!signal.aborted&&root.isConnected&&modal.open
 modal.addEventListener('close',cancel,{once:true})
 function enterLink(error=''){
   cancel()
   root.innerHTML='<form class="import-url">'+
     '<label for="song-url"><span class="video-logo" aria-hidden="true"></span>YouTube 链接</label>'+
     '<input id="song-url" name="video" inputmode="url" maxlength="4096" autocomplete="off" spellcheck="false" required placeholder="粘贴 YouTube 视频链接" aria-describedby="url-hint">'+
     '<small id="url-hint">'+(youtubeEnabled?'仅限本人创作或已获下载授权的音频。':'从链接识别歌名和歌手，下一步选择你有权使用的音频文件。')+'</small>'+
     '<p class="bad" role="alert"></p><div class="import-actions">'+
     '<button type="button" class="link">'+icon('upload',16)+'从本地文件导入</button>'+
     '<button type="submit" class="primary" disabled>'+(error?'重试转换':'下一步')+icon('arrow-right',17)+'</button></div></form>'
   const input=$('input'),next=$('.primary'),warning=$('.bad')
   input.value=link
   function validate(){
     next.disabled=!youtubeId(input.value)
     warning.textContent=next.disabled&&input.value.trim()?'请填写单个 YouTube 视频的完整链接。':''
   }
   input.oninput=()=>{
     if(error){next.innerHTML='下一步'+icon('arrow-right',17);error=''}
     validate()
   }
   validate()
   if(error)warning.textContent=error
   $('.link').onclick=importLocal
   $('form').onsubmit=e=>{
     e.preventDefault()
     const id=youtubeId(input.value)
     if(!id)return
     link=input.value.trim()
     prepare(id)
   }
   input.focus()
 }
 async function prepare(id){
   const signal=start()
   root.innerHTML='<div class="preparing"><div role="status">'+recordPlayer()+
     '<h3>'+(youtubeEnabled?'正在解析链接并下载 MP3':'正在识别歌曲信息')+'</h3><p>将自动填写歌名、歌手和学习语言。</p></div>'+
     '<button type="button" class="cancel-download">'+icon('circle-x',18)+(youtubeEnabled?'取消下载':'取消识别')+'</button></div>'
   $('button').onclick=()=>enterLink()
   try{
     if(!youtubeEnabled){
       const response=await apiFetch('/api/video',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id})})
       const meta=response.ok?await response.json():null
       if(active(signal))chooseAudio(meta)
       return
     }
     const track=await downloadAudio(id,AbortSignal.any([signal,AbortSignal.timeout(260000)]))
     if(!active(signal))return
     $('h3').textContent='正在检查音频'
     const duration=await audioLength(track.file)
     if(!active(signal))return
     if(!Number.isFinite(duration)||duration<=0)throw Error('音频时长无效，请重新下载。')
     details(track,duration)
   }catch(err){
     if(!active(signal))return
     if(!youtubeEnabled)chooseAudio(null)
     else enterLink(err.name==='TimeoutError'?'转换超时，请重试。':err instanceof TypeError?'未能连接转换服务，请重试。':err.message)
   }
 }
 function chooseAudio(meta){
   const fields=meta&&trackDetails(meta,language)
   root.innerHTML='<div class="import-file"><div class="track-ready"><span>'+icon('file-audio-2',18)+'选择音频</span>'+
     '<button class="link change-url" type="button">更换链接</button></div>'+
     '<p></p><label>本地音频<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg"></label>'+
     '<small>选择这首歌的音频后，即可核对信息并生成同步歌词。</small><p class="bad" role="alert"></p></div>'
   $('p').textContent=fields?[fields.title,fields.artist].filter(Boolean).join(' · '):'链接信息暂时无法读取，将使用文件名，你可以手动修改。'
   $('.change-url').onclick=()=>enterLink()
   const input=$('input')
   input.onchange=async()=>{
     const file=input.files[0]
     if(!file)return
     const signal=start()
     input.disabled=true
     try{
       const duration=await audioLength(file)
       const data=meta||{title:file.name.replace(/\.\w+$/,''),artist:''}
       if(active(signal))details({...data,file},duration)
     }catch(err){
       if(active(signal)){input.disabled=false;input.value='';$('.bad').textContent=err.message}
     }
   }
 }
 function details(track,duration){
   const meta=trackDetails(track,language)
   const options=Object.entries(languages).map(([code,l])=>'<option value="'+code+'">'+esc(l.name)+'</option>').join('')
   root.innerHTML='<form class="import-details">'+
     '<div class="track-ready"><span>'+icon('circle-check',18)+(youtubeEnabled?'MP3':'音频')+' 已就绪 <small>'+fmt(duration)+'</small></span>'+
     '<button class="link change-url" type="button">更换链接</button></div>'+
     '<label>歌名<input name="title" required maxlength="250" placeholder="歌曲名称"></label>'+
     '<div class="track-fields"><label>歌手<input name="artist" maxlength="120" placeholder="歌手名称"></label>'+
     '<label>学习语言<select name="lang">'+options+'</select></label></div>'+
     '<section class="import-lrc" aria-live="polite"></section><p class="bad" role="alert"></p>'+
     '<button type="submit" class="primary" disabled>导入歌曲</button></form>'+
     '<dialog class="lyric-prompt" aria-labelledby="hint-title"><form class="dialog-body">'+
     '<h2 id="hint-title">补充歌曲信息</h2><p>专辑名、发行年份或现场版本能帮你区分同名歌曲。也可以留空，直接生成。</p>'+
     '<label>歌曲描述 <small>选填</small><textarea name="description" rows="3" maxlength="2800" placeholder="例如，2024 年巡演东京站现场版"></textarea></label>'+
     '<div class="import-actions"><button type="button" class="soft">取消</button>'+
     '<button type="submit" class="primary">'+icon('sparkles',16)+'开始生成</button></div></form></dialog>'
   const form=$('.import-details'),prompt=$('.lyric-prompt'),panel=$('.import-lrc'),submit=$('.import-details .primary')
   const title=form.elements.namedItem('title'),artist=form.elements.artist,lang=form.elements.namedItem('lang')
   const warning=$('.bad'),hint=$('textarea')
   title.value=meta.title;artist.value=meta.artist;lang.value=meta.lang
   let ready=null,saving=false
   const valid=()=>!!title.value.trim()
   const showError=err=>{warning.textContent=err instanceof TypeError?'连接失败，请稍后重试。':err.message}
   function renderLyrics(){
     submit.disabled=saving||!ready||!valid()
     const caption=ready?'LRC 歌词已就绪':'歌词尚未生成'
     panel.innerHTML='<div class="lrc-row"><span class="'+(ready?'good':'')+'">'+icon(ready?'circle-check':'captions',18)+caption+'</span>'+
       (lyricsEnabled?'<button type="button" class="soft generate">'+icon(ready?'refresh-cw':'sparkles',16)+(ready?'重新生成':'生成歌词')+'</button>':'')+'</div>'+
       (ready?'<details><summary>预览歌词 · '+ready.rows.length+' 句</summary>'+
         ready.rows.slice(0,3).map(row=>'<p><small>'+fmt(row.time)+'</small>'+esc(row.text)+'</p>').join('')+'</details>':'')+
       '<label class="link">'+icon('upload',15)+'选择 LRC 文件<input type="file" accept=".lrc" hidden></label>'
     const generate=$('.generate')
     if(generate){
       generate.disabled=!valid()
       generate.onclick=()=>{prompt.showModal();hint.focus()}
     }
     const local=$('.import-lrc input')
     if(local)local.onchange=()=>{
       const file=local.files[0]
       if(file)find(file)
     }
   }
   function invalidate(){
     cancel()
     ready=null;warning.textContent=''
     renderLyrics()
   }
   title.oninput=artist.oninput=lang.onchange=invalidate
   $('.change-url').onclick=()=>enterLink()
   $('.lyric-prompt .soft').onclick=()=>prompt.close()
   $('.lyric-prompt form').onsubmit=e=>{
     e.preventDefault()
     prompt.close()
     find()
   }
   async function find(file){
     const signal=start()
     submit.disabled=true
     warning.textContent=''
     panel.innerHTML=waitingCard('lyrics')+'<div class="generation-actions"><span></span><button type="button" class="link">取消生成</button></div>'
     panel.querySelector('button').onclick=()=>{cancel();renderLyrics()}
     const progress=panel.querySelector('.generation-actions span')
     try{
       const info=file
         ?timedLyrics({lyrics:await file.text(),format:'lrc'},duration,lang.value)
         :await generateLyrics({title:title.value,artist:artist.value,description:hint.value,duration,lang:lang.value},
           signal,(retry,limit)=>{progress.textContent='自动重试中 · '+retry+' / '+limit})
       if(!active(signal))return
       function accept(){
         ready=info
         if(!artist.value.trim()&&info.artist)artist.value=info.artist.slice(0,120)
         renderLyrics()
       }
       if(!info.mismatch)return accept()
       panel.innerHTML='<p>歌词标注时长为 '+fmt(info.seconds)+'，音频为 '+fmt(duration)+'。请确认是否为同一版本。</p>'+
         '<div class="import-actions"><button type="button" class="link">返回</button><button type="button" class="soft">使用此版本</button></div>'
       panel.querySelector('.link').onclick=renderLyrics
       panel.querySelector('.soft').onclick=accept
     }catch(err){
       if(active(signal)){showError(err);renderLyrics()}
     }
   }
   form.onsubmit=async e=>{
     e.preventDefault()
     if(!ready||submit.disabled||saving||!valid())return
     const signal=start()
     saving=true
     warning.textContent=''
     for(const control of form.elements)control.disabled=true
     submit.textContent='正在分析歌词…'
     try{
       await saveLesson({title:title.value.trim(),artist:artist.value.trim()||'未知歌手',lang:lang.value,
         file:track.file,duration,lyrics:ready.lyrics,signal,action:submit})
     }catch(err){
       if(!active(signal))return
       saving=false
       for(const control of form.elements)control.disabled=false
       submit.textContent='导入歌曲'
       showError(err)
       renderLyrics()
     }
   }
   renderLyrics()
 }
 enterLink()
}
