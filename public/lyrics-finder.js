import {apiFetch} from './cloud.js'
import {parseLyrics,lyricRows,lyricOffset,lyricLimit,asLrc} from './learning.js'
import {isRomanized} from './translation.js'
import {waitingCard} from './waiting.js'

const clock=t=>[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':')
export function searchInput(title,artist,hint,duration){
 const seconds=Math.floor(duration||0)
 const parts=[artist.trim(),hint.trim(),seconds?'时长 '+clock(seconds)+'（'+seconds+' 秒）':''].filter(Boolean)
 return {song_title:title.trim(),description:parts.join('，')}
}

export async function requestLyrics(title,artist,hint,duration,signal){
 const body=searchInput(title,artist,hint,duration)
 if(body.description.length>3000)throw Error('歌手、描述和时长合计最多 3000 字，请缩短歌曲描述。')
 const response=await apiFetch('/api/lyrics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
 const out=await response.json()
 if(!response.ok||out.error)throw Error(out.error||'未能获取歌词，请稍后重试。')
 return out
}

const stamp=/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/
const ms=t=>Math.round(t*1000)
const hasChinese=s=>/\p{Script=Han}/u.test(s)

// 31857 returns a second LRC. Keep only unambiguous translations and never use
// a later cue to fill a missing one. Bare text is positional only at equal length.
function alignTranslations(lyrics,rows,timed,translation){
 const text=translation.replace(/^\s*\x60{3}(?:lrc|txt|text)?\s*$/gim,'')
 const {rows:translated}=lyricRows(text,lyricOffset(lyrics))
 const chinese=r=>[r.zh,r.text].find(hasChinese)||''
 if(!stamp.test(text))return translated.length===rows.length?translated.map(chinese):[]
 if(!timed)return []
 const cues=new Map()
 for(const item of translated){
   const zh=chinese(item)
   if(item.time==null||!zh)continue
   const key=ms(item.time)
   if(!cues.has(key))cues.set(key,new Set())
   cues.get(key).add(zh)
 }
 const original=rows.map(r=>ms(r.time))
 return original.map((key,i)=>{
   let matches=cues.get(key)
   // A hundredth-second translation may have rounded the original milliseconds.
   if(!matches){
     const close=[...cues.keys()].filter(t=>Math.abs(t-key)<=5)
     if(close.length!==1||original.some((t,j)=>i!==j&&Math.abs(t-close[0])<=5))return ''
     matches=cues.get(close[0])
   }
   if(matches.size!==1)return ''
   const [zh]=matches
   return zh===rows[i].text?'':zh
 })
}

function writeRows(lyrics,lines,timed){
 // parseLyrics already applies the source offset. Do not apply it again on import.
 const metadata=lyrics.split(/\r?\n/).filter(s=>/^\s*\[(?!offset:)[a-z]+:/i.test(s))
 const body=timed?asLrc({lines:lines.map(r=>({...r,words:[{text:r.text}]}))}):
   lines.map(r=>r.text+(r.zh?' | '+r.zh:'')).join('\n')
 return [...metadata,body].join('\n')
}

function combine(lyrics,rows,timed,translations){
 let added=0
 const lines=rows.map((row,i)=>{
   const zh=translations[i]
   if(!zh||zh===row.text||(hasChinese(row.zh)&&row.zh!==row.text))return row
   added++
   return {...row,zh}
 })
 if(!added)return {lyrics,rows,added}
 const merged=writeRows(lyrics,lines,timed)
 if(merged.length>lyricLimit)return {lyrics,rows,added:0}
 return {lyrics:merged,rows:lines,added}
}

// A previously aligned draft can use a different recording. Require the same
// source sentences in the same order, and retain the draft's own timings.
export function translateDraft(draft,source){
 let parsed
 try{parsed=parseLyrics(draft)}catch{return null}
 const {rows,estimated}=parsed
 const normalize=s=>s.normalize('NFKC').replace(/\s/g,'')
 if(estimated&&stamp.test(draft)||rows.length!==source.length||
   rows.some((r,i)=>normalize(r.text)!==normalize(source[i].text)))return null
 return combine(draft,rows,!estimated,source.map(r=>hasChinese(r.zh)?r.zh:''))
}

export function inspectLyrics({lyrics,format,message='',translation=''},duration=0,lang='ja'){
 const {rows,estimated}=parseLyrics(lyrics)
 const hasStamp=stamp.test(lyrics)
 if(estimated&&(hasStamp||format==='lrc'))throw Error('返回的时间轴不完整。请补充版本后再搜，或手动导入完整 LRC。')
 const match=message.match(/时长\s*[：:]\s*(\d{1,3}):(\d{2})/)||lyrics.match(/\[length:\s*(\d{1,3}):(\d{2})/i)
 const seconds=match?Number(match[1])*60+Number(match[2]):0
 const overrun=Boolean(duration&&!estimated&&rows.at(-1).time>=duration)
 const mismatch=Boolean(duration&&seconds&&Math.abs(seconds-duration)>3)
 const artist=lyrics.match(/^\s*\[ar:([^\]\n]+)\]/im)?.[1].trim()||''
 const translations=translation?alignTranslations(lyrics,rows,!estimated,translation):[]
 // Keep genuine English source lines, including those embedded in Japanese songs.
 if(lang==='ja')for(const r of rows)if(isRomanized(r.text,r.zh))r.zh=''
 // Rebuild Japanese drafts from the selected tracks so a third (romanized)
 // track cannot leak into the text area or a download when Chinese is absent.
 const original=lang==='ja'&&(/[|｜\t]/.test(lyrics)||lyricRows(lyrics).rows.length>rows.length)
   ?writeRows(lyrics,rows,!estimated):lyrics
 const result=combine(original,rows,!estimated,translations)
 const translated=result.rows.filter(r=>hasChinese(r.zh)&&r.zh!==r.text).length
 return {artist,...result,original,timed:!estimated,seconds,mismatch,overrun,translated}
}

export function finderMarkup(icon){
 return '<section class="finder" aria-label="自动获取歌词">'+
   '<div class="finder-query"><label>歌曲描述 <small>选填</small><input maxlength="3000" name="description" placeholder="专辑、现场版或其他提示"></label>'+
   '<button type="button" class="soft find-lyrics">'+icon('search',17)+'自动获取歌词</button></div>'+
   '<div class="find-result" role="status" aria-live="polite" hidden></div></section>'
}

export function attachFinder(form,{icon,esc,getDuration}){
 const dialog=form.closest('dialog')
 const title=form.elements.namedItem('title'),artist=form.elements.artist,hint=form.elements.description
 const area=form.elements.lyrics,submit=form.querySelector('[type=submit]')
 const search=form.querySelector('.find-lyrics'),result=form.querySelector('.find-result')
 const original=search.innerHTML
 let job=null,autoFilled=''
 function show(markup){
   result.innerHTML=markup
   result.hidden=!markup
 }
 function loading(value){
   submit.disabled=value
   search.innerHTML=value?icon('x',16)+'取消搜索':original
   result.setAttribute('aria-busy',String(value))
 }
 function invalidate(){
   if(job){
     job.abort()
     job=null
     loading(false)
   }
   show('')
 }
 function checkArtist(){
   if(artist.value==='未知歌手')return ''
   return artist.value
 }
 const reveal=()=>result.scrollIntoView({block:'nearest',inline:'nearest'})
 const error=message=>show('<div class="bad">'+esc(message)+'</div>')
 function render(out,duration){
   const note=out.message?'<div class="find-message">'+esc(out.message)+'</div>':''
   if(!out.lyrics){
     show(note||'未找到歌词。请补充歌手或版本后再试。')
     return
   }
   const info=inspectLyrics(out,duration,form.elements.namedItem('lang').value)
   const canFill=!area.value.trim()||autoFilled===area.value
   const warnings=[]
   if(info.overrun)warnings.push('末句时间超出音频长度，请换一个版本。')
   else if(info.mismatch)warnings.push('与本地音频时长相差约 '+Math.round(Math.abs(info.seconds-duration))+' 秒，请核对版本。')
   if(!info.timed)warnings.push('此版本只有纯文本，导入后需校准时间。')
   if(!canFill)warnings.push('已保留原歌词。采用新版本会替换下方草稿。')
   let source=''
   try{
     const url=new URL(out.source)
     if(url.protocol==='https:'&&!url.username&&!url.password)source='<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">来源 · '+esc(url.hostname)+icon('external-link',13)+'</a>'
   }catch{}
   const type=info.timed?'LRC':'TXT'
   const durationLabel=duration?'本地音频 '+clock(Math.floor(duration)):''
   const count=out.translation||info.translated?' · 中文 '+info.translated+'/'+info.rows.length+' 句':''
   const heading='<div class="find-heading"><strong>'+icon('circle-check',16)+type+' · '+info.rows.length+' 句'+count+'</strong><small>'+durationLabel+'</small></div>'
   const missing=out.translation&&info.translated<info.rows.length?'<div class="find-message">部分译文未能对应，已保留原句，可在导入后补译。</div>':''
   const originalLink=info.added?'<button type="button" class="link save-original">下载原文</button>':''
   const links='<div class="find-links">'+source+originalLink+'<button type="button" class="link save-result">'+icon('download',15)+'下载'+(info.translated?'双语':'')+' '+type+'</button></div>'
   const actions='<div class="find-choice"></div>'
   show(heading+note+missing+actions+links)
   function download(text,suffix=''){
     const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
     const a=document.createElement('a')
     a.href=url
     a.download=title.value.trim().replace(/[\\/:*?"<>|]/g,'_')+suffix+'.'+type.toLowerCase()
     a.click()
     setTimeout(()=>URL.revokeObjectURL(url),2000)
   }
   result.querySelector('.save-result').onclick=()=>download(info.lyrics,info.added?' - 双语':'')
   if(info.added)result.querySelector('.save-original').onclick=()=>download(info.original)
   const choice=result.querySelector('.find-choice')
   const before=area.value,priorArtist=artist.value,priorAuto=autoFilled
   function fill(draft){
     area.value=draft?.lyrics||info.lyrics
     area.scrollTop=0
     autoFilled=canFill?area.value:''
     if(!checkArtist().trim()&&info.artist)artist.value=info.artist.slice(0,120)
     const appliedArtist=artist.value
     const action=draft?'已补入 '+draft.added+' 句中文，保留原时间轴':info.translated?'已填入双语歌词':info.timed?'已填入带时间轴的歌词':'已填入纯文本'
     choice.innerHTML='<span>'+action+'</span><button type="button" class="link">撤销</button>'
     choice.querySelector('button').onclick=()=>{
       area.value=before
       autoFilled=priorAuto
       if(artist.value===appliedArtist)artist.value=priorArtist
       show('')
     }
     form.querySelector('#error').textContent=''
     reveal()
   }
   if(!warnings.length){fill();return}
   const draft=!canFill&&info.translated?translateDraft(before,info.rows):null
   choice.innerHTML='<p>'+esc(warnings.join(' '))+'</p><div class="find-preview">'+esc(info.rows.slice(0,2).map(row=>(info.timed?clock(Math.floor(row.time))+'  ':'')+row.text+(row.zh?'\n'+row.zh:'')).join('\n'))+'</div>'+
     (draft?.added?'<button type="button" class="soft fill-zh">仅补中文译文</button>':'')+
     (info.overrun?'':'<button type="button" class="soft use-version">'+(canFill?'使用此版本':'替换草稿')+'</button>')
   if(draft?.added)choice.querySelector('.fill-zh').onclick=()=>fill(draft)
   if(!info.overrun)choice.querySelector('.use-version').onclick=()=>fill()
 }
 async function find(){
   if(job){invalidate();return}
   if(submit.disabled)return
   if(!title.value.trim()){error('请先填写歌名。');title.focus();return}
   const request=new AbortController()
   job=request
   loading(true)
   show(waitingCard('lyrics'))
   try{
     const duration=await getDuration()
     if(job!==request)return
     const out=await requestLyrics(title.value,checkArtist(),hint.value,duration,request.signal)
     if(job!==request||!dialog.open||!form.isConnected)return
     render(out,duration)
     reveal()
   }catch(err){
     if(job===request){error(err instanceof TypeError?'搜词服务连接失败，请稍后再试。':err.message);reveal()}
   }finally{
     if(job===request){job=null;loading(false)}
   }
 }
 search.onclick=find
 for(const input of [title,artist,hint]){
   input.addEventListener('input',invalidate)
   input.addEventListener('keydown',e=>{
     if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!job)find()}
   })
 }
 area.addEventListener('input',()=>{autoFilled='';invalidate()})
 form.addEventListener('audiochange',invalidate)
 for(const input of [form.elements.file,form.elements.lyricsFile,form.elements.namedItem('lang')]){
   input?.addEventListener('change',invalidate)
 }
 dialog.addEventListener('close',invalidate,{once:true})
}
