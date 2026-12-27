import http from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {releaseInfo} from './version.js'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {extname,resolve,sep} from 'node:path'
import {createLanguageApi} from './api-handler.js'
import {library,media,speak,startVoice} from './local-media.js'
import {createImporter,hasPortable} from './youtube-import.js'

const root = fileURLToPath(new URL('./public/',import.meta.url))
const types = {'.ttf':'font/ttf','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav','.txt':'text/plain; charset=utf-8'}
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
const desktop=['127.0.0.1','localhost','::1'].includes(host)
const isDesktop=req=>desktop&&['127.0.0.1','localhost'].includes((req.headers.host||'').split(':')[0])&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
const importAudio=createImporter()
const run=promisify(execFile)
async function localVersion(){
  const git=async args=>(await run('git',args,{cwd:root,windowsHide:true,timeout:3500})).stdout.trim()
  try{
    const [sha,changes]=await Promise.all([git(['rev-parse','HEAD']),git(['--no-optional-locks','status','--porcelain'])])
    return releaseInfo('local',sha,!!changes)
  }catch{return releaseInfo('local','')}
}
let localStore,serveSync
if(desktop){
  try{
    const sync=await import('./sync-store.js')
    localStore=sync.openStore()
    serveSync=sync.serveSync
  }catch(err){console.warn('Local library unavailable. Use Node 22.13+ and check folder permissions.',err.code||err.name)}
}

const language=createLanguageApi({desktop,isDesktop,localStore,serveSync,library,speak,hasPortable,importAudio})

const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost')
    if(url.pathname==='/api/version'&&isDesktop(req)&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      return res.end(JSON.stringify(await localVersion()))
    }
    const audioRequest=url.pathname==='/api/media'
    if(url.pathname.startsWith('/api/')&&!audioRequest)return await language(req,res,url.pathname)
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
    if(audioRequest&&!isDesktop(req))throw Error()
    const local=audioRequest?await media(url.searchParams.get('file')):null
    const path=local?.path||resolve(root,decodeURIComponent(url.pathname.slice(1))||'index.html')
    if(path.toLowerCase().startsWith(resolve(root,'local').toLowerCase()+sep)){
      if(!['127.0.0.1','localhost','::1'].includes(host)||!['localhost','127.0.0.1'].includes((req.headers.host||'').split(':')[0]))throw Error()
    }
    const type=local?.type||types[extname(path)]
    if((!local&&!path.startsWith(resolve(root)+sep))||!type)throw Error()
    const {size}=await stat(path)
    const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Cache-Control':path.includes(sep+'assets'+sep)?'public, max-age=86400':'no-cache'}
    if(local||path.startsWith(resolve(root,'local')+sep)){
      headers['Cache-Control']='private, no-store'
      headers['Cross-Origin-Resource-Policy']='same-origin'
    }
    let start=0,end=size-1,code=200
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if(range){
      start=Number(range[1]);end=range[2]?Math.min(end,Number(range[2])):end
      if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return}
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size
      code=206
    }
    res.writeHead(code,{...headers,'Content-Length':end-start+1})
    if(req.method==='HEAD')res.end()
    else createReadStream(path,{start,end}).on('error',()=>res.destroy()).pipe(res)
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(port,host,()=>{
  console.log('LyricFlow is ready at http://'+host+':'+port)
  if(desktop)startVoice()
})
