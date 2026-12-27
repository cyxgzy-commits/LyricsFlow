import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const fields=new Set(['song','groups','words','viewed','missed','grammar','likes','marked','positions','setting','chat','card'])
const settings=new Set(['kana','zh','font','follow','voice','autoCard','mastery'])
const audioKey=/^[0-9a-f]{64}$/
const localDir=fileURLToPath(new URL('./本机曲库/',import.meta.url))
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s)
function validate({type,key,value,base}){
 if(!fields.has(type)||typeof key!=='string'||!key||key.length>30000||value===undefined||
   !Number.isSafeInteger(base)||base<0)throw Error('record')
 if(type==='song'&&(!validId(key)||key==='summer'))throw Error('id')
 if(type==='setting'&&!settings.has(key))throw Error('setting')
 if(value===null)return
 if(type==='song'){
   if(value.id!==key||!['ja','en'].includes(value.lang)||typeof value.title!=='string'||typeof value.artist!=='string'||
     !Number.isFinite(value.duration)||value.duration<=0||value.file||!Array.isArray(value.lines)||!value.lines.length||value.lines.length>600||
     !value.lines.every(l=>Number.isFinite(l.time)&&Array.isArray(l.words)&&l.words.every(w=>typeof w.text==='string')))throw Error('song')
   if(value.audio&&(!audioKey.test(value.audio.hash)||typeof value.audio.name!=='string'||typeof value.audio.type!=='string'))throw Error('audio')
 }
 if(type==='groups'&&(value.id!==key||!validId(key)||typeof value.name!=='string'||!Array.isArray(value.ids)||!value.ids.every(validId)))throw Error('group')
 if(type==='words'&&(value.key!==key||typeof value.word?.text!=='string'))throw Error('word')
 if(type==='viewed'&&(!['ja','en'].includes(value.lang)||typeof value.songId!=='string'||typeof value.word?.text!=='string'||
   typeof value.key!=='string'||!Number.isFinite(value.viewedAt)||key!==JSON.stringify([value.lang,value.songId,value.word.text,value.word.reading||''])))throw Error('viewed')
 if(type==='missed'&&(value.key!==key||typeof value.prompt!=='string'))throw Error('missed')
 if(type==='grammar'&&(!validId(key)||value.key!==key||typeof value.point!=='string'||!/^(ja|en)\|.+/.test(value.point)))throw Error('grammar')
 if((type==='likes'||type==='marked')&&value!==key)throw Error('bookmark')
 if(type==='positions'&&(!validId(key)||!Number.isFinite(value)||value<0))throw Error('position')
 if(type==='setting'&&(key==='font'?![.87,1,1.2,1.4].includes(value):
   key==='mastery'?!Number.isInteger(value)||value<1||value>10:typeof value!=='boolean'))throw Error('setting')
 if(type==='chat'&&(!Array.isArray(value)||!value.every(h=>typeof h.question==='string'&&typeof h.answer==='string')))throw Error('chat')
 if(type==='card'&&(typeof value.zh!=='string'||typeof value.studyCard!=='string'))throw Error('card')
}

// A monotonically increasing revision per changed item. A deleted key keeps its revision so
// a browser returning with an older local cache cannot accidentally import the song again.
export function openStore(directory=localDir){
 if(directory!==':memory:')mkdirSync(directory,{recursive:true})
 const db=new DatabaseSync(directory===':memory:'?directory:join(directory,'LyricFlow.sqlite'))
 db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;'+
   'CREATE TABLE IF NOT EXISTS media (hash TEXT PRIMARY KEY, content BLOB NOT NULL);'+
   'CREATE TABLE IF NOT EXISTS records (version INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, key TEXT NOT NULL, data TEXT, UNIQUE(type,key));'+
   'CREATE TABLE IF NOT EXISTS identity (id TEXT PRIMARY KEY);')
 if(!db.prepare('SELECT id FROM identity').get())db.prepare('INSERT INTO identity VALUES (?)').run(randomUUID())
 const {id}=db.prepare('SELECT id FROM identity').get()
 const lookup=db.prepare('SELECT version,data FROM records WHERE type=? AND key=?')
 const replace=db.prepare('INSERT OR REPLACE INTO records(type,key,data) VALUES(?,?,?)')
 const after=db.prepare('SELECT type,key,version,data FROM records WHERE version>? ORDER BY version')
 const head=db.prepare('SELECT COALESCE(MAX(version),0) AS latest FROM records')
 const hasMedia=db.prepare('SELECT 1 FROM media WHERE hash=?')
 const getMedia=db.prepare('SELECT content FROM media WHERE hash=?')
 const putMedia=db.prepare('INSERT OR IGNORE INTO media(hash,content) VALUES(?,?)')
 function exchange({cursor=0,changes=[],store}){
   if(!Number.isSafeInteger(cursor)||cursor<0||!Array.isArray(changes)||changes.length>5000)throw Error('request')
   if(store&&store!==id)return {reset:true,store:id}
   const conflicts=[]
   db.exec('BEGIN IMMEDIATE')
   try{
     for(const record of changes){
       validate(record)
       const {type,key,base,seed}=record
       let {value}=record
       const previous=lookup.get(type,key)
       if(previous&&seed){
         // On first import, merge independently created study histories instead of replacing them.
         if(!previous.data||!value)continue
         const old=JSON.parse(previous.data)
         if(type==='chat'){
           const known=new Set(old.map(h=>JSON.stringify(h)))
           value=old.concat(value.filter(h=>!known.has(JSON.stringify(h))))
         }else if(type==='viewed'){if(old.viewedAt>=value.viewedAt)continue}
         else if(type==='groups')value={...old,ids:[...new Set([...old.ids,...value.ids])]}
         else if(type==='positions')value=Math.max(old,value)
         else if(type!=='words'||!value.edited||old.edited)continue
       }else if(previous&&previous.version!==base){
         if(!previous.data&&value!==null)continue
         if(type==='viewed'&&value&&previous.data&&JSON.parse(previous.data).viewedAt>=value.viewedAt)continue
         if(type==='song'&&previous.data!==JSON.stringify(value)&&previous.data){
           conflicts.push(key)
           continue
         }
         if(type==='groups'&&previous.data&&value&&record.before?.ids){
           const prior=record.before,remote=JSON.parse(previous.data)
           const keep=remote.ids.filter(k=>!prior.ids.includes(k)||value.ids.includes(k))
           value={...value,name:prior.name===value.name?remote.name:value.name,ids:[...new Set([...keep,...value.ids.filter(k=>!prior.ids.includes(k))])]}
         }
         if(type==='chat'&&previous.data&&value){
           const remote=JSON.parse(previous.data),seen=new Set(remote.map(turn=>JSON.stringify(turn)))
           value=remote.concat(value.filter(h=>!seen.has(JSON.stringify(h))))
         }
       }
       if(type==='song'&&value?.audio&&!hasMedia.get(value.audio.hash))throw Error('missing audio')
       const data=value===null?null:JSON.stringify(value)
       if(previous?.data!==data)replace.run(type,key,data)
     }
     const rows=after.all(cursor)
     const result={store:id,cursor:head.get().latest,conflicts,rows:rows.map(({data,...entry})=>({...entry,value:data===null?null:JSON.parse(data)}))}
     db.exec('COMMIT')
     return result
   }catch(err){db.exec('ROLLBACK');throw err}
 }
 return {exchange,close:()=>db.close(),has:hash=>!!hasMedia.get(hash),audio:hash=>getMedia.get(hash)?.content,
   upload(hash,bytes){
     if(!bytes.length||!audioKey.test(hash)||hash!==createHash('sha256').update(bytes).digest('hex'))throw Error('invalid audio')
     putMedia.run(hash,bytes)
   }}
}

export async function serveSync(db,req,res,path){
 const json=(value,status=200)=>{
   res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
   res.end(JSON.stringify(value))
 }
 // Only the loopback application can send the custom header. No cross-origin preflight is granted.
 if(req.headers['x-lyricflow']!=='1'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return json({},403)
 const hash=path.slice('/api/sync/audio/'.length)
 const media=path.startsWith('/api/sync/audio/')&&audioKey.test(hash)
 if(media&&req.method==='HEAD'){res.writeHead(db.has(hash)?200:404,{'Cache-Control':'no-store'});return res.end()}
 if(media&&req.method==='GET'){
   const bytes=db.audio(hash)
   if(!bytes)return json({},404)
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.byteLength,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
   return res.end(bytes)
 }
 if(!(media&&req.method==='PUT'||path==='/api/sync'&&req.method==='POST'))return json({},405)
 const max=(media?256:32)*1024*1024
 if(Number(req.headers['content-length'])>max)return json({},413)
 let size=0
 const chunks=[]
 for await(const chunk of req){
   size+=chunk.length
   if(size>max)return json({},413)
   chunks.push(chunk)
 }
 try{
   const data=Buffer.concat(chunks)
   if(media){db.upload(hash,data);return json({ok:true})}
   return json(db.exchange(JSON.parse(data.toString('utf8'))))
 }catch(err){
   console.warn('Local sync failed:',err.code||err.name)
   return json({error:'本机曲库未能保存这次更新，浏览器中的数据仍然保留。'},400)
 }
}
