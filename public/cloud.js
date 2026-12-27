// Authentication completes before any account-specific cache is opened.
export let cloud=null
export const scoped=name=>cloud?cloud.uid+'.'+name:name
export async function apiFetch(path,options={}){
 if(!cloud)return fetch(path,options)
 if(!/^\/api\/[a-z]+$/.test(path))throw Error('无效的接口路径')
 return fetch(path,{...options,redirect:'error',headers:{...options.headers,Authorization:await cloud.authorization()}})
}

export function cloudClient({url,key},storage,send=fetch){
 const sessionKey='lyricflow.session.'+url
 let uid,refreshing
 const uploaded=new Set()
 const saved=()=>JSON.parse(storage.getItem(sessionKey)||'null')
 const json={'Content-Type':'application/json'}
 const call=(path,options={})=>send(url+path,{...options,redirect:'error',cache:'no-store',
   headers:{...options.headers,apikey:key}})
 const sessionToken=(grant,input)=>call('/auth/v1/token?grant_type='+grant,{
   method:'POST',headers:json,body:JSON.stringify(input),signal:AbortSignal.timeout(18000)
 })
 function save(data){
   if(!data.user?.id||!data.access_token||!data.refresh_token||uid&&data.user.id!==uid)throw Error('请重新登录')
   uid=data.user.id
   storage.setItem(sessionKey,JSON.stringify({uid,access:data.access_token,refresh:data.refresh_token,
     expires:Date.now()+data.expires_in*1000}))
 }
 async function refresh(){
   const current=saved()
   if(!current||current.uid!==uid)throw Error('请重新登录')
   if(current.expires>Date.now()+60000)return current.access
   const response=await sessionToken('refresh_token',{refresh_token:current.refresh})
   if(!response.ok){
     if([400,401].includes(response.status)&&saved()?.refresh===current.refresh)storage.removeItem(sessionKey)
     throw Error('请重新登录')
   }
   if(saved()?.refresh!==current.refresh)throw Error('登录状态已变化')
   save(await response.json())
   return saved().access
 }
 async function authorization(){
   const current=saved()
   if(!current||current.uid!==uid)throw Error('请重新登录')
   if(current.expires>Date.now()+60000)return 'Bearer '+current.access
   refreshing??=(globalThis.navigator?.locks?.request(sessionKey,refresh)??refresh()).finally(()=>{refreshing=null})
   return 'Bearer '+await refreshing
 }
 async function allowed(access){
   const response=await call('/rest/v1/rpc/lyricflow_allowed',{method:'POST',
     headers:{...json,Authorization:'Bearer '+access},body:'{}',signal:AbortSignal.timeout(12000)})
   return response.ok&&await response.json()===true
 }
 async function login(email,password){
   const response=await sessionToken('password',{email:email.trim(),password})
   if(!response.ok)throw Error(response.status===429?'登录次数过多，请稍后再试。':'请检查邮箱和密码，或确认账号已创建。')
   const data=await response.json()
   if(!await allowed(data.access_token))throw Error('此邮箱尚未开通学习权限。')
   save(data)
 }
 async function resume(){
   uid=saved()?.uid
   if(!uid)return false
   try{
     if(await allowed((await authorization()).slice(7)))return true
   }catch{}
   uid=undefined
   return false
 }
 async function logout(){
   const session=saved()
   storage.removeItem(sessionKey)
   if(session)await call('/auth/v1/logout?scope=local',{method:'POST',headers:{Authorization:'Bearer '+session.access},
     signal:AbortSignal.timeout(5000)}).catch(()=>{})
 }
 async function exchange(since,changes){
   return call('/rest/v1/rpc/lyricflow_exchange',{method:'POST',headers:{...json,Authorization:await authorization()},
     body:JSON.stringify({since,changes}),signal:AbortSignal.timeout(30000)})
 }
 function audioPath(hash){
   if(!/^[a-f0-9]{64}$/.test(hash)||!uid)throw Error('音频标识无效')
   return 'lyricflow-audio/'+uid+'/'+hash
 }
 async function read(hash,method='GET'){
   return call('/storage/v1/object/authenticated/'+audioPath(hash),{method,headers:{Authorization:await authorization()},
     signal:AbortSignal.timeout(120000)})
 }
 async function upload(hash,file){
   if(uploaded.has(hash))return
   if(file.size>50*1024*1024)throw Error('音频超过云端 50 MB 上限')
   const path=audioPath(hash)
   if(!(await read(hash,'HEAD')).ok){
     const response=await call('/storage/v1/object/'+path,{method:'POST',body:file,signal:AbortSignal.timeout(120000),
       headers:{'Content-Type':file.type||'application/octet-stream',Authorization:await authorization()}})
     if(!response.ok&&!(await read(hash,'HEAD')).ok)throw Error('音频上传失败')
   }
   uploaded.add(hash)
 }
 return {get uid(){return uid},sessionKey,login,resume,logout,authorization,exchange,upload,read}
}

function requestLogin(client){
 const dialog=document.querySelector('#modal')
 dialog.innerHTML='<div class="dialog-top"><h2 id="dialog-title">登录 LyricFlow</h2></div>'+
   '<form class="dialog-body"><p class="small">在手机和电脑上同步歌曲、词卡与学习进度。</p>'+
   '<label>邮箱<input type="email" name="email" autocomplete="username" required></label><br>'+
   '<label>密码<input type="password" name="password" autocomplete="current-password" required></label>'+
   '<p role="alert" class="small"></p><button class="primary">登录</button></form>'
 dialog.oncancel=e=>e.preventDefault()
 dialog.showModal()
 return new Promise(done=>{
   const form=dialog.querySelector('form'),button=form.querySelector('button'),notice=form.querySelector('[role=alert]')
   form.onsubmit=async e=>{
     e.preventDefault()
     if(button.disabled)return
     button.disabled=true
     button.textContent='正在登录…'
     notice.textContent=''
     try{
       await client.login(form.elements.email.value,form.elements.password.value)
       dialog.oncancel=null
       dialog.close()
       dialog.replaceChildren()
       done()
     }catch(error){
       notice.textContent=error instanceof TypeError?'暂时无法连接登录服务，请重试。':error.message
       button.disabled=false
       button.textContent='登录'
     }
   }
 })
}

export async function startCloud(){
 if(['localhost','127.0.0.1','[::1]'].includes(location.hostname))return
 const response=await fetch('/api/cloud',{cache:'no-store'})
 if(response.status===404)return
 if(!response.ok)throw Error('无法加载云端配置')
 const config=await response.json()
 if(!config.url)return
 const client=cloudClient(config,localStorage)
 if(!await client.resume())await requestLogin(client)
 cloud=client
 window.addEventListener('storage',event=>{
   if(event.key===client.sessionKey&&(!event.newValue||JSON.parse(event.newValue).uid!==client.uid))location.reload()
 })
}
