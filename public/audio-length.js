import {cloud} from './cloud.js'
export function audioLength(file){
 if(cloud&&file?.size>50*1024*1024)return Promise.reject(Error("云端同步支持最大 50 MB 的音频，请选择较小的文件。"))
 return new Promise((ok,fail)=>{
   const audio=new Audio(),local=typeof file!=='string',url=local?URL.createObjectURL(file):file
   const release=()=>{if(local)URL.revokeObjectURL(url)}
   audio.preload='metadata'
   audio.onloadedmetadata=()=>{release();if(Number.isFinite(audio.duration)&&audio.duration>0)ok(audio.duration);else fail(Error('音频时长无效'))}
   audio.onerror=()=>{release();fail(Error('无法读取该音频，请改用 MP3 或 WAV 文件'))}
   audio.src=url
 })
}
