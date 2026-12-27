// node --experimental-vm-modules test/check-modules.mjs
// Link the browser module graph without starting the app or accessing a user's data.
import {SourceTextModule} from 'node:vm'
import {readFileSync} from 'node:fs'
const modules=new Map()
function build(url){
  if(!modules.has(url.href))modules.set(url.href,new SourceTextModule(readFileSync(url,'utf8'),{identifier:url.href}))
  return modules.get(url.href)
}
const entry=build(new URL('../public/app.js',import.meta.url))
await entry.link((specifier,referrer)=>build(new URL(specifier,referrer.identifier)))
console.log('Linked '+modules.size+' UI modules')
