export function releaseLabel({version,environment,commit,dirty}){
 const where={local:'本地',production:'线上',preview:'预览'}[environment]
 return ['LyricFlow v'+version,where,commit,dirty?'未提交改动':''].filter(Boolean).join(' · ')
}
export async function showRelease(){
 const footer=document.getElementById('release')
 try{
   const response=await fetch('/api/version',{cache:'no-store'})
   if(!response.ok)throw Error()
   footer.textContent=releaseLabel(await response.json())
 }catch{footer.textContent='LyricFlow · 版本暂不可用'}
}
