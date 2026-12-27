import kuromoji from 'kuromoji'
import {fileURLToPath} from 'node:url'

const dicPath=fileURLToPath(new URL('./node_modules/kuromoji/dict/', import.meta.url))
let tokenizer
const hiragana=s=>s.replace(/[ァ-ヶ]/g,k=>String.fromCharCode(k.charCodeAt(0)-96))
const parts={名詞:'名词',動詞:'动词',副詞:'副词',助詞:'助词',助動詞:'助动词',形容詞:'形容词',連体詞:'连体词',接続詞:'接续词',感動詞:'感叹词',記号:'符号',接頭詞:'接头词'}
export async function annotate(lines){
  tokenizer??=new Promise((ok,fail)=>kuromoji.builder({dicPath}).build((err,t)=>err?fail(err):ok(t)))
  const t=await tokenizer
  return lines.map(line=>t.tokenize(line).map(w=>({
    text:w.surface_form,
    reading:hiragana(w.reading||''),
    pos:parts[w.pos]||w.pos,
    base:w.basic_form==='*'?w.surface_form:w.basic_form,
    group:w.conjugated_type?.startsWith('五段')?'五段':w.conjugated_type?.includes('一段')?'一段':''
  })))
}
