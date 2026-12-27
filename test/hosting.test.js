import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {EventEmitter} from 'node:events'
import handler,{cloudConfig} from '../api/[action].js'
import {createLanguageApi} from '../api-handler.js'

test('hosted import advertises the dedicated converter independently of desktop tools',async()=>{
 const api=createLanguageApi({hostedAudio:true})
 let features
 await api({method:'GET'},{writeHead(){},end:text=>features=JSON.parse(text)},'/api/features')
 assert.equal(features.youtube,true)
 assert.equal(features.desktop,false)
 assert.equal(features.sync,false)
})

test('hosted function accepts parsed JSON and loads the Japanese dictionary',async()=>{
 const res=new EventEmitter()
 res.writeHead=status=>res.status=status
 res.end=text=>res.body=JSON.parse(text)
 const request={method:'POST',url:'/api/readings',headers:{'content-type':'application/json'},body:{lines:['明日も歩きます']}}
 await handler(request,res)
 assert.equal(res.status,200)
 assert.equal(res.body[0].map(w=>w.text).join(''),'明日も歩きます')
 assert.ok(res.body[0].some(w=>w.pos==='动词'))
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url)))
 assert.equal(config.outputDirectory,'public')
 assert.match(config.functions['api/*.js'].includeFiles,/kuromoji\/dict/)
})

test('hosted routes keep desktop capabilities private and accept streamed JSON',async t=>{
 const server=createServer(handler)
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>server.close())
 const url='http://127.0.0.1:'+server.address().port+'/api/'
 const features=await (await fetch(url+'features')).json()
 const release=await (await fetch(url+'version')).json()
 assert.equal(release.version,JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version)
 assert.ok(['production','preview'].includes(release.environment))
 assert.equal(release.dirty,false)
 for(const field of ['sync','desktop'])assert.equal(features[field],false)
 assert.equal(features.youtube,!!cloudConfig(process.env))
 assert.equal(typeof features.grammar,'boolean')
 for(const route of ['library','sync','media','youtube','speak']){
   assert.equal((await fetch(url+route)).status,404)
 }
 const post=(body,origin=url)=>fetch(url+'readings',{method:'POST',headers:{'content-type':'application/json',origin},body})
 assert.equal((await post('invalid')).status,400)
 assert.equal((await post('{"lines":[]}','https://other.invalid')).status,403)
 assert.equal((await post(JSON.stringify({lines:['あ'.repeat(30001)]}))).status,413)
 assert.deepEqual(await (await post('{"lines":[]}')).json(),[])
})
