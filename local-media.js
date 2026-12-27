import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {existsSync} from 'node:fs'
import {readFile,readdir,stat} from 'node:fs/promises'
import {basename,extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'

const base=fileURLToPath(new URL('.',import.meta.url))
const audioDir=join(base,'音频'),lrcDir=join(base,'LRC')
const formats=new Map([['.mp3','audio/mpeg'],['.m4a','audio/mp4'],['.aac','audio/aac'],['.flac','audio/flac'],['.wav','audio/wav'],['.ogg','audio/ogg']])
const files=dir=>readdir(dir,{withFileTypes:true}).then(items=>items.filter(i=>i.isFile()).map(i=>i.name)).catch(()=>[])
export async function library(){
  const [tracks,lyrics]=await Promise.all([files(audioDir),files(lrcDir)])
  return Promise.all(tracks.filter(name=>formats.has(extname(name).toLowerCase())).map(async name=>{
    const title=basename(name,extname(name))
    const entry=await stat(join(audioDir,name))
    const lrcName=lyrics.find(n=>n.toLowerCase()===title.toLowerCase()+'.lrc')
    let lrc=''
    if(lrcName&&(await stat(join(lrcDir,lrcName))).size<160000)lrc=await readFile(join(lrcDir,lrcName),'utf8')
    return {name,title,lrc,version:entry.size+'-'+entry.mtimeMs}
  }))
}
export async function media(name){
  if(!name||basename(name)!==name||!(await files(audioDir)).includes(name))throw Error()
  const type=formats.get(extname(name).toLowerCase())
  if(!type)throw Error()
  return {path:join(audioDir,name),type}
}

const runtime=join(homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','python','python.exe')
const python=process.env.LYRIC_PYTHON||(existsSync(runtime)?runtime:process.platform==='win32'?'python':'python3')
const waiting=new Map(),cache=new Map()
let worker,serial=0
export function startVoice(){
  if(worker||!existsSync(join(base,'.voice','pyopenjtalk')))return
  const child=spawn(python,['-I','-B','-u',join(base,'voice.py')],{cwd:base,stdio:['pipe','pipe','inherit'],windowsHide:true})
  worker=child
  const failed=()=>{
    if(child!==worker)return
    worker=null
    for(const item of waiting.values())item.fail(Error('Japanese voice stopped'))
    waiting.clear()
  }
  child.once('error',failed)
  child.once('exit',failed)
  child.stdin.on('error',failed)
  createInterface({input:child.stdout}).on('line',line=>{
    let data
    try{data=JSON.parse(line)}catch{return}
    if(data.ready){console.log('Local Japanese voice ready');return}
    const item=waiting.get(data.id)
    if(!item)return
    waiting.delete(data.id)
    if(data.error||!data.audio)item.fail(Error('No voice data'))
    else item.ok(Buffer.from(data.audio,'base64'))
  })
}
export async function speak(text){
  if(typeof text!=='string'||!text.trim()||text.length>220||waiting.size>=10)throw Error()
  if(cache.has(text))return cache.get(text)
  startVoice()
  if(!worker)throw Error()
  const id=++serial
  const data=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{waiting.delete(id);reject(Error('Voice timeout'))},15000)
    waiting.set(id,{ok:value=>{clearTimeout(timer);resolve(value)},fail:error=>{clearTimeout(timer);reject(error)}})
    worker.stdin.write(JSON.stringify({id,text})+'\n')
  })
  if(text.length<24){
    if(cache.size>=60)cache.delete(cache.keys().next().value)
    cache.set(text,data)
  }
  return data
}
