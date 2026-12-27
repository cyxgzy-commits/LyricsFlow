import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {join} from 'node:path'
import {writeFile,access} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {createImporter} from '../youtube-import.js'
import {audioPicker,youtubeId,downloadAudio,trackDetails} from '../public/youtube.js'
import {generateLyrics,timedLyrics} from '../public/song-import.js'

const id='Ab1-Xy_2345',url='https://youtu.be/'+id

test('guided import extracts editable song information and prefers declared language',()=>{
 assert.deepEqual(trackDetails({title:'[Fullフル] Back Number -オールドファッションcover (TBS系 金曜ドラマ「大恋愛」主題歌)',artist:'SIN_music'}),
   {title:'オールドファッション',artist:'Back Number',lang:'ja'})
 assert.deepEqual(trackDetails({title:'春子「旅」 (Official Music Video)',artist:'配信チャンネル'}),
   {title:'旅',artist:'春子',lang:'ja'})
 assert.deepEqual(trackDetails({title:'Singer - Song',artist:'Singer - Topic',language:'ja-JP'}),
   {title:'Song',artist:'Singer',lang:'ja'})
 assert.deepEqual(trackDetails({title:'Song',artist:'Singer - Topic'}),
   {title:'Song',artist:'Singer',lang:'en'})
})
test('guided import rejects truncated streams, invalid IDs and account failures',async()=>{
 const request=async()=>new Response('abc',{headers:{'Content-Type':'audio/mpeg','X-LyricFlow-Bytes':'800'}})
 await assert.rejects(downloadAudio(id,undefined,request),/不完整/)
 await assert.rejects(downloadAudio('invalid',undefined,request),/无效/)
 await assert.rejects(downloadAudio(id,undefined,async()=>new Response('',{status:401})),/登录/)
})
test('guided import needs a complete LRC within the audio and flags mismatched versions',()=>{
 for(const lyrics of ['','文本','[00:00]海\n空','[00:00]海\n[00:10]空']){
   assert.throws(()=>timedLyrics({lyrics},10,'ja'))
 }
 const info=timedLyrics({lyrics:'[length:00:20]\n[00:00]海\n[00:05]空'},10,'ja')
 assert.equal(info.mismatch,true)
 assert.equal(info.timed,true)
 assert.equal(info.rows.length,2)
})

const track={title:'旅',artist:'春子',description:'现场版',duration:10,lang:'ja'}
test('lyric generation retries only the lyric request and stops as soon as the LRC is usable',async t=>{
 const requests=[],progress=[],delays=[]
 t.mock.method(globalThis,'setTimeout',(fn,ms)=>{delays.push(ms);queueMicrotask(fn)})
 t.mock.method(globalThis,'fetch',async(path,options)=>{
   assert.equal(path,'/api/lyrics')
   requests.push(options.body)
   if(requests.length===1)throw TypeError('offline')
   if(requests.length===2)return Response.json({lyrics:'没有时间轴'})
   return Response.json({lyrics:'[00:00]海\n[00:05]空'})
 })
 const info=await generateLyrics(track,new AbortController().signal,(n,max)=>progress.push([n,max]))
 assert.equal(info.rows.length,2)
 assert.deepEqual(progress,[[1,3],[2,3]])
 assert.deepEqual(delays,[1000,2000])
 assert.equal(requests.length,3)
 assert.equal(new Set(requests).size,1)
 assert.match(requests[0],/现场版/)
})
test('lyric generation gives up after three retries and reports the final reason',async t=>{
 const progress=[]
 t.mock.method(globalThis,'setTimeout',fn=>queueMicrotask(fn))
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({error:'搜词超时'}, {status:502}))
 await assert.rejects(generateLyrics(track,new AbortController().signal,n=>progress.push(n)),/已自动重试 3 次.*搜词超时/)
 assert.equal(fetch.mock.callCount(),4)
 assert.deepEqual(progress,[1,2,3])
})
test('cancelling during the retry delay stops the pending lyric request immediately',async t=>{
 const controller=new AbortController()
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({lyrics:''}))
 const progress=[]
 const job=generateLyrics(track,controller.signal,n=>progress.push(n))
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(progress,[1])
 controller.abort()
 await assert.rejects(job,{name:'AbortError'})
 assert.equal(fetch.mock.callCount(),1)
})

test('recognize a single video, discarding playlist, timestamps and share data',()=>{
 for(const link of [url+'/',url+'?si=secret','music.youtube.com/watch?list=test&v='+id,'www.youtube.com/shorts/'+id,
   'https://www.youtube-nocookie.com/embed/'+id,'m.youtube.com/watch?v='+id+'#t=3']){
   assert.equal(youtubeId(link),id)
 }
 for(const link of [undefined,123,'',url+'2','ftp://youtu.be/'+id,'https://youtube.com.evil.org/watch?v='+id,
   'https://user@youtu.be/'+id,'https://youtu.be:8080/'+id,'https://youtube.com/playlist?list='+id,
   'https://localhost/watch?v='+id,'https://youtu.be/a\\'+id,'file:///etc/hosts',url+'/extra','a'.repeat(4097)]){
   assert.equal(youtubeId(link),null)
 }
})

test('upload-only mode requires no converter and supports optional or required audio',()=>{
 const local=audioPicker(()=>'',false)
 assert.match(local,/type="file"/)
 assert.doesNotMatch(local,/required|youtube/i)
 assert.match(audioPicker(()=>'',false,true),/required/)
 assert.match(audioPicker(()=>'',true),/name="video".*disabled/)
})

async function setup(t,convert){
 const handler=createImporter(convert)
 const server=http.createServer(async(req,res)=>{
   let data=''
   for await(const chunk of req)data+=chunk
   await handler(JSON.parse(data),res,(out,status)=>res.writeHead(status).end(JSON.stringify(out)))
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const endpoint='http://127.0.0.1:'+server.address().port
 t.after(()=>{server.close();server.closeAllConnections()})
 const request=globalThis.fetch
 t.mock.method(globalThis,'fetch',(path,options)=>{
   assert.equal(path,'/api/youtube')
   assert.equal(options.headers['X-LyricFlow'],'1')
   assert.deepEqual(JSON.parse(options.body),{url:'https://www.youtube.com/watch?v='+id})
   return request(endpoint,options)
 })
 return (link,signal)=>request(endpoint,{method:'POST',body:JSON.stringify({url:link}),signal})
}

test('MP3 response becomes a File with editable Japanese metadata and temporary files are removed',async t=>{
 let output
 const post=await setup(t,async(key,dir)=>{
   assert.equal(key,id)
   output=join(dir,'result.mp3')
   await writeFile(output,Buffer.alloc(1234))
   return {title:'声 / 练习',artist:'アーティスト',language:'ja'}
 })
 assert.equal((await post('http://127.0.0.1')).status,400)
 assert.equal(output,undefined)
 const data=await downloadAudio(id)
 assert.equal(data.title,'声 / 练习')
 assert.equal(data.language,'ja')
 assert.equal(data.artist,'アーティスト')
 assert.equal(data.file.type,'audio/mpeg')
 assert.equal(data.file.size,1234)
 assert.doesNotMatch(data.file.name,/\//)
 for(let i=0;i<50&&await access(output).then(()=>true,()=>false);i++)await delay(10)
 await assert.rejects(access(output),{code:'ENOENT'})
})

test('reports converter errors and does not return an audio placeholder',async t=>{
 await setup(t,async()=>({error:'视频不可用'}))
 await assert.rejects(downloadAudio(id),/视频不可用/)
})

test('cancel propagates to the running job, concurrent imports are refused',async t=>{
 let begin,finish
 const started=new Promise(resolve=>{begin=resolve})
 const aborted=new Promise(resolve=>{finish=resolve})
 const post=await setup(t,async(_key,_dir,signal)=>{
   begin()
   await once(signal,'abort')
   finish()
   signal.throwIfAborted()
 })
 const controller=new AbortController()
 const task=post(url,controller.signal)
 await started
 assert.equal((await post(url)).status,409)
 controller.abort()
 await assert.rejects(task,{name:'AbortError'})
 await aborted
})
