import pkg from './package.json' with {type:'json'}

export function releaseInfo(environment,revision,dirty=false){
 const commit=/^[a-f0-9]{7,64}$/i.test(revision||'')?revision.slice(0,7):''
 return {version:pkg.version,environment,commit,dirty}
}
