import {createLanguageApi} from '../api-handler.js'

const language=createLanguageApi()
const routes=new Set(['features','readings','translate','tutor','lesson','lyrics','quiz','grammar'])

export default async function handler(request,response){
  try{
    const path=new URL(request.url,'http://localhost').pathname
    const action=path.split('/').at(-1)
    if(!routes.has(action)){
      response.writeHead(404,{'Content-Type':'application/json'})
      return response.end('{}')
    }
    await language(request,response,'/api/'+action)
  }catch{
    if(!response.headersSent)response.writeHead(500,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
    if(!response.writableEnded)response.end(JSON.stringify({error:'请求处理失败，请稍后重试。'}))
  }
}
