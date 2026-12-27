import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createReadStream,existsSync} from 'node:fs'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {fileURLToPath} from 'node:url'
import {youtubeId} from './public/youtube.js'

const archive=fileURLToPath(new URL('./YouTube-MP3-Portable.zip',import.meta.url))
const bridge=fileURLToPath(new URL('./youtube-import.py',import.meta.url))
const system=join(process.env.SystemRoot||'C:\\Windows','System32')
// Only accept the inspected portable bundle. It contains executable code.
const bundleHash='e6e03cf53fcaff01d9c3c82dda55d4178eb628143f774cc064c9ad2c0e2c02c0'
const app='YouTube-MP3-Portable/app'
export const hasPortable=()=>process.platform==='win32'&&process.arch==='x64'&&
  existsSync(archive)&&existsSync(bridge)&&existsSync(join(system,'tar.exe'))

function run(exe,args,cwd,signal){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    // Never pass app credentials, user options or shell commands to the tools.
    const env={SystemRoot:process.env.SystemRoot,Path:system,TEMP:cwd,TMP:cwd,USERPROFILE:cwd}
    const proc=spawn(exe,args,{cwd,env,windowsHide:true,stdio:['ignore','pipe','ignore']})
    const cancel=()=>{
      if(!proc.pid||proc.exitCode!==null)return
      const killer=spawn(join(system,'taskkill.exe'),['/PID',String(proc.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})
      killer.on('error',()=>proc.kill())
    }
    signal.addEventListener('abort',cancel,{once:true})
    let result=''
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data',chunk=>{if(result.length<8192)result+=chunk})
    proc.once('error',reject)
    proc.once('close',code=>{
      signal.removeEventListener('abort',cancel)
      if(signal.aborted)reject(signal.reason)
      else if(code!==0)reject(Error('Conversion failed'))
      else resolve(result)
    })
  })
}

export async function portableAudio(id,dir,signal){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(archive,{signal}))hash.update(chunk)
  if(hash.digest('hex')!==bundleHash)return {error:'转换包版本不匹配，请使用原版便携包或上传本地音频。'}
  await run(join(system,'tar.exe'),['-xf',archive,app+'/convert.py',app+'/runtime/python',app+'/lib'],dir,signal)
  const python=join(dir,app,'runtime','python','python.exe')
  return JSON.parse(await run(python,['-I','-B','-X','utf8',bridge,process.execPath,id],dir,signal))
}

// A converter writes result.mp3 to its private job folder and returns track metadata.
export function createImporter(convert=portableAudio){
  let busy=false
  return async function importAudio(body,response,json){
    const id=youtubeId(body.url)
    if(!id)return json({error:'请粘贴单个 YouTube 视频链接。'},400)
    if(busy)return json({error:'正在处理另一段音频，请稍后重试。'},409)
    if(response.destroyed)return
    busy=true
    const controller=new AbortController()
    const cancel=()=>controller.abort()
    response.once('close',cancel)
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(240000)])
    let dir
    try{
      dir=await mkdtemp(join(tmpdir(),'lyricflow-'))
      const result=await convert(id,dir,signal)
      signal.throwIfAborted()
      if(result.error)return json({error:result.error},422)
      const file=join(dir,'result.mp3')
      const {size}=await stat(file)
      if(size<500||size>100*1024*1024)throw Error('Invalid output')
      const meta={title:result.title?.slice(0,250),artist:result.artist?.slice(0,120)}
      if(typeof result.language==='string')meta.language=result.language.slice(0,20)
      response.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':size,
        'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
        'X-LyricFlow-Track':encodeURIComponent(JSON.stringify(meta))})
      await pipeline(createReadStream(file),response,{signal})
    }catch{
      if(response.destroyed)return
      if(response.headersSent)return response.destroy()
      if(signal.aborted)return json({error:'音频导入超时，请重试或上传本地文件。'},504)
      json({error:'无法转换音频，请检查便携包或改用本地文件。'},502)
    }finally{
      response.off('close',cancel)
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>console.warn('Temporary audio cleanup failed'))
      busy=false
    }
  }
}
