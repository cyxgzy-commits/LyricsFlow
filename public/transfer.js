import {cloud,startCloud} from './cloud.js'
import {digest,pack,unpack,restore,snapshot,additions} from './backup.js'
import {lessonCaches,objectCache} from './cache.js'
import {demoId,rawLine} from './course.js'
import {parseLyrics,makeLines} from './learning.js'
import {trackDetails} from './youtube.js'
import {showRelease} from './release.js'
import {audioLength} from './audio-length.js'

const $=selector=>document.querySelector(selector)
const go=$('#go'),picker=$('#file')
function status(text,error=false){
 $('#status').textContent=text
 $('#status').classList.toggle('error',error)
}
function describe(rows){
 const records=type=>rows.filter(r=>r.type===type)
 const songs=records('song'),analyses=new Map(records('analysis').map(r=>[r.key,r.value.results]))
 const quizzes=new Map(records('quiz').map(r=>[r.key,r.value.items]))
 const count=fn=>rows.reduce((sum,row)=>sum+fn(row),0)
 const points=results=>results?.reduce((n,item)=>n+(item?.points?.length||0),0)||0
 $('ul').replaceChildren(...songs.map(({key,value})=>{
   const item=document.createElement('li'),detail=document.createElement('span')
   item.textContent=value.title
   detail.textContent=value.audioOnly?'仅音频':value.lines.length+' 句 · '+value.lines.filter(l=>l.grammar).length+' 句有语法 · '+(quizzes.get(key)?.length||0)+' 题'
   item.append(detail)
   return item
 }))
 $('#summary').textContent=[songs.length+' 首歌',count(r=>r.type==='song'&&!r.value.audioOnly?r.value.lines.length:0)+' 句歌词',
   records('card').length+' 张词卡',records('words').length+' 个生词',records('viewed').length+' 条浏览记录',
   records('grammar').length+' 条语法进度',records('chat').length+' 组追问',records('missed').length+' 道错题',
   count(r=>r.type==='song'?r.value.lines.filter(l=>l.grammar).length:0)+' 句含语法讲解',
   [...analyses.values()].reduce((n,rs)=>n+points(rs),0)+' 个进阶解析点',
   [...quizzes.values()].reduce((n,qs)=>n+qs.length,0)+' 道练习'].join(' · ')
}
const localRequest=async (path,options={})=>{
 const response=await fetch(path,{...options,cache:'no-store',headers:{'X-LyricFlow':'1','Content-Type':'application/json'}})
 if(!response.ok)throw Error('请从正在运行的桌面版打开曲库迁移。')
 return response
}
async function desktopBackup(){
 const response=await localRequest('/api/sync',{method:'POST',body:JSON.stringify({cursor:0,changes:[]})})
 const all=(await response.json()).rows
 const rows=all.filter(r=>r.value!=null).map(({type,key,value})=>({type,key,value}))
 const songs=new Map(rows.filter(r=>r.type==='song').map(r=>[r.key,r.value]))
 const audio=new Map()
 const browserSongs=await objectCache('lyricflow-songs','songs')('getAll')
 for(const {file,...item} of browserSongs){
   if(item.id===demoId||all.some(r=>r.type==='song'&&r.key===item.id))continue
   if(file){
     const hash=await digest(file)
     item.audio={hash,name:file.name,type:file.type,lastModified:file.lastModified}
     audio.set(hash,file)
   }
   songs.set(item.id,item)
   rows.push({type:'song',key:item.id,value:item})
 }
 for(const [type,store] of Object.entries(lessonCaches)){
   for(const value of await store('getAll')){
     const key=value.id,song=songs.get(key)
     if(!song&&key!==demoId)continue
     if(type==='analysis'&&song&&value.source?.some((text,i)=>!song.lines[i]||rawLine(song.lines[i])!==text))throw Error('有解析和歌词版本不一致，请先检查《'+song.title+'》。')
     rows.push({type,key,value})
   }
 }
 for(const song of songs.values()){
   const ref=song.audio
   if(!ref||audio.has(ref.hash))continue
   status('校验音频 · '+song.title)
   const blob=await (await localRequest('/api/sync/audio/'+ref.hash)).blob()
   if(await digest(blob)!==ref.hash)throw Error('本机音频校验失败 · '+song.title)
   audio.set(ref.hash,blob.slice(0,blob.size,ref.type))
 }
 for(const track of await (await localRequest('/api/library')).json()){
   if(!/\.mp3$/i.test(track.name))continue
   const blob=await (await localRequest('/api/media?file='+encodeURIComponent(track.name))).blob()
   const hash=await digest(blob)
   if(audio.has(hash))continue
   const duration=await audioLength(blob)
   const name=track.title.replace(/(「[^」]+」)\s*(?:Official|Music Video).*$/i,'$1')
   const {title,artist,lang}=trackDetails({title:name,artist:''})
   const key='audio-'+hash,lyrics=track.lrc.trim()?parseLyrics(track.lrc,duration):null
   const lines=lyrics?await makeLines(lyrics.rows,lang,false):[{time:0,words:[],zh:''}]
   rows.push({type:'song',key,value:{id:key,title,artist:artist||'未知歌手',lang,duration,lines,
     estimated:lyrics?.estimated??true,audioOnly:!lyrics,audio:{name:track.name,type:blob.type,hash,lastModified:Math.trunc(Number(track.version.split('-')[1]))}}})
   audio.set(hash,blob)
 }
 return {rows,audio}
}
function failed(error){
 status(error instanceof TypeError?'读取失败，请检查网络或备份文件。':error.message,true)
 go.disabled=false
 picker.disabled=false
}
async function init(){
 showRelease()
 await startCloud()
 if(!cloud){
   $('#instructions').textContent='导出本机曲库、音频文件夹中的 MP3 和当前浏览器的学习记录。备份包含私人内容，请妥善保管。'
   const {rows,audio}=await desktopBackup()
   describe(rows)
   const archive=pack(rows,audio)
   status('已核对 '+audio.size+' 个音频文件，备份大小 '+(archive.size/1024/1024).toFixed(1)+' MB。')
   go.hidden=false
   go.textContent='导出曲库'
   go.onclick=()=>{
     const a=document.createElement('a')
     a.href=URL.createObjectURL(archive)
     a.download='LyricFlow-'+Date.now()+'.lfbackup'
     a.click()
     setTimeout(()=>URL.revokeObjectURL(a.href),90000)
     $('#result').textContent='请在网页版的「学习偏好 → 曲库迁移」中选择这个备份。'
   }
   return
 }
 $('#instructions').textContent='请只选择自己导出的备份。导入会补充缺少的歌曲和学习记录，保留云端已有数据和删除记录。'
 const current=await snapshot(cloud)
 status('当前账号 '+cloud.uid.slice(0,8)+' · 云端已有 '+[...current].filter(([k,v])=>k.startsWith('song:')&&v).length+' 首导入歌曲')
 picker.hidden=false
 picker.onchange=async()=>{
   go.hidden=true
   $('ul').replaceChildren()
   $('#summary').textContent=$('#result').textContent=''
   const file=picker.files[0]
   if(!file)return
   picker.disabled=true
   status('正在校验备份…')
   try{
     const archive=await unpack(file)
     describe(archive.rows)
     status('账号 '+cloud.uid.slice(0,8)+' · 将补充 '+additions(archive.rows,current).length+' 条记录 · '+archive.audio.size+' 个音频')
     go.textContent='导入当前账号'
     go.hidden=go.disabled=picker.disabled=false
     go.onclick=async()=>{
       go.disabled=picker.disabled=true
       try{
         const {verified,kept,uploaded,added}=await restore(cloud,archive,status)
         describe(verified)
         status('迁移完成 · 已回读核对 '+verified.length+' 条记录和 '+uploaded+' 个音频')
         $('#result').textContent='新增 '+added+' 条记录，保留 '+kept+' 条内容不同的云端记录。返回歌曲列表即可使用。'
         go.hidden=true
       }catch(err){failed(err)}
     }
   }catch(err){failed(err)}
 }
}
init().catch(failed)
