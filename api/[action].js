import {createLanguageApi} from '../api-handler.js'
import {releaseInfo} from '../version.js'

// The dedicated Python function handles /api/youtube on Vercel.
const language=createLanguageApi({hostedAudio:!!cloudConfig(process.env)})
const routes=new Set(['features','readings','translate','tutor','lesson','lyrics','quiz','grammar','video'])

// Only a publishable key may be returned to browsers. Never fall back to an admin key.
export function cloudConfig(env){
  const url=env.SUPABASE_URL?.trim().replace(/\/$/,'')
  const key=env.SUPABASE_PUBLISHABLE_KEY?.trim()
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!/^sb_publishable_[\w-]+$/.test(key))return null
  return {url,key}
}

export async function accessStatus(config,authorization,send=fetch){
  if(!config)return 503
  if(typeof authorization!=='string'||!/^Bearer [\w.-]+$/.test(authorization))return 401
  try{
    const response=await send(config.url+'/rest/v1/rpc/lyricflow_allowed',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{apikey:config.key,Authorization:authorization,'Content-Type':'application/json'},body:'{}'
    })
    if(!response.ok)return [401,403].includes(response.status)?response.status:503
    return await response.json()===true?200:403
  }catch{return 503}
}

export default async function handler(request,response){
  try{
    const path=new URL(request.url,'http://localhost').pathname
    const action=path.split('/').at(-1)
    const config=cloudConfig(process.env)
    const reply=(status,data)=>{
      response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
      response.end(JSON.stringify(data))
    }
    if(action==='version')return reply(200,releaseInfo(process.env.VERCEL_ENV==='preview'?'preview':'production',process.env.VERCEL_GIT_COMMIT_SHA))
    if(action==='cloud')return reply(200,config||{})
    if(!routes.has(action)){
      response.writeHead(404,{'Content-Type':'application/json'})
      return response.end('{}')
    }
    if(action!=='features'&&action!=='readings'){
      const status=await accessStatus(config,request.headers.authorization)
      if(status!==200)return reply(status,{error:status===503?'暂时无法验证云端账号。':status===401?'请重新登录。':'此账号未开通学习权限。'})
    }
    await language(request,response,'/api/'+action)
  }catch{
    if(!response.headersSent)response.writeHead(500,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
    if(!response.writableEnded)response.end(JSON.stringify({error:'请求处理失败，请稍后重试。'}))
  }
}
