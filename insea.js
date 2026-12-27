import {readFileSync} from 'node:fs'

const endpoint='https://ai.insea.io/api/chatflows/31856/run?stream=false'

const lyricsEndpoint='https://ai.insea.io/api/workflows/31857/run/dev'
const translationEndpoint='https://ai.insea.io/api/workflows/31858/run/dev'
const quizEndpoint='https://ai.insea.io/api/workflows/31860/run/dev'
const grammarEndpoint='https://ai.insea.io/api/workflows/31861/run'

// Local demo credentials are separate for each workflow, outside public/.
function credential(name,desktop){
 if(process.env[name])return process.env[name].trim()
 if(!desktop)return ''
 try{
   const env=readFileSync(new URL('./.env',import.meta.url),'utf8')
   for(const line of env.split(/\r?\n/)){
     const pair=line.match(/^\s*(\w+)\s*=\s*["']?([^\s"'#]+)["']?\s*(?:#.*)?$/)
     if(pair?.[1]===name)return pair[2]
   }
 }catch{}
 return ''
}
export const tutorToken=desktop=>credential('INSEA_API_TOKEN',desktop)
export const lyricsToken=desktop=>credential('INSEA_LYRICS_TOKEN',desktop)
export const translationToken=desktop=>credential('INSEA_TRANSLATION_TOKEN',desktop)
export const quizToken=desktop=>credential('INSEA_QUIZ_TOKEN',desktop)
export const grammarToken=desktop=>credential('INSEA_GRAMMAR_TOKEN',desktop)

export function buildGrammarRequest({lyrics}){
 if(typeof lyrics!=='string'||!lyrics.trim()||lyrics.length>4000)return null
 const lines=lyrics.replace(/\r\n?/g,'\n').split('\n')
 if(lines.length>12||lines.some(s=>!s.trim()||/^[（(]间奏[）)]$/.test(s.trim())))return null
 return {lyrics:lines.join('\n')}
}

// 31861 returns numbered headings and bullet points in a single text field.
// Validate both the ordinal and the echoed lyric. Identical choruses can have
// different explanations, and a missing heading must not shift later rows.
const comparable=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'')
export function grammarResult(result,payload){
 const analysis=result?.data?.outputs?.analysis
 if(result?.data?.status!=='succeeded'||typeof analysis!=='string'||!analysis.trim()||analysis.length>120000)
   return {error:'语法工作流未返回有效解析，请重试。'}
 const lyrics=payload.lyrics.split('\n'),lines=lyrics.map(()=>null)
 let current=null
 for(const raw of analysis.split(/\r?\n/)){
   const text=raw.trim().replace(/\*\*/g,'').replace(/^#+\s*/,'')
   if(!text)continue
   const heading=text.match(/^第\s*(\d+)\s*[句行]\s*[｜|：:]\s*(.+)$/u)
   if(heading){
     current=null
     const index=Number(heading[1])-1,source=lyrics[index]
     if(!source||lines[index])continue
     const title=heading[2]
     for(const match of title.matchAll(/—+|–+|\s+-\s+|[｜|]/gu)){
       if(comparable(title.slice(0,match.index))!==comparable(source))continue
       const meaning=title.slice(match.index+match[0].length).trim().replace(/^句意[：:]\s*/,'')
       if(meaning)lines[index]=current={meaning,points:[]}
       break
     }
     continue
   }
   if(!current)continue
   const point=text.match(/^(?:[-*•·]|\d+[.、])?\s*[\[【［]\s*(N[1-5])\s*[\]】］]\s*(.+)$/iu)
   if(point)current.points.push({level:point[1].toUpperCase(),text:point[2]})
   else if(current.points.length&&!/^第\s*\d|^[-*•]|^难度/.test(text))current.points.at(-1).text+='\n'+text
   else if(/^第\s*\d/.test(text))current=null
 }
 for(let i=0;i<lines.length;i++)if(!lines[i]?.points.length)lines[i]=null
 return lines.some(Boolean)?{lines}:{error:'返回的解析与原句或难度标签不匹配，请重试。'}
}

export async function runGrammar(token,payload,signal){
 const r=await fetch(grammarEndpoint,{
   method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify(payload)
 })
 if([401,403].includes(r.status))return {error:'语法解析授权失败，请检查 31861 令牌。'}
 if(r.status===429)return {error:'语法解析请求过多，请稍后重试。'}
 if(!r.ok)return {error:'语法解析请求失败（'+r.status+'），请稍后重试。'}
 return grammarResult(await r.json(),payload)
}

const knowledgeId=id=>typeof id==='string'&&/^[gvp]\.[^\x00-\x1f\x7f]{1,200}$/u.test(id)
export function buildQuizRequest({song_id,context,progress=[],mastered_ids=[],mastery_threshold}){
 if(typeof song_id!=='string'||!song_id||song_id.length>128||typeof context!=='string'||!context.trim()||context.length>24000||
    !Number.isSafeInteger(mastery_threshold)||mastery_threshold<1||!Array.isArray(progress)||!Array.isArray(mastered_ids)||
    !mastered_ids.every(knowledgeId))return null
 const counts=new Map()
 for(const row of progress){
   if(!knowledgeId(row?.knowledge_id)||!Number.isSafeInteger(row.correct_count)||row.correct_count<0)return null
   counts.set(row.knowledge_id,row.correct_count)
 }
 const excluded=new Set(mastered_ids)
 for(const [id,n] of counts)if(n>=mastery_threshold)excluded.add(id)
 return {song_id,context:context.trim(),mastery_threshold,mastered_ids:[...excluded],
   progress:[...counts].map(([knowledge_id,correct_count])=>({knowledge_id,correct_count}))}
}

// Join by ID, never array position. Return only the fields the app renders and grades.
export function quizResult(result,payload){
 const quiz=result?.data?.outputs?.quiz
 if(result?.data?.status!=='succeeded'||!quiz||quiz.song_id!==payload.song_id||
    !Array.isArray(quiz.questions)||!Array.isArray(quiz.answer_key))return {error:'出题未完成，请重试。'}
 const answers=new Map(quiz.answer_key.map(a=>[a?.question_id,a]))
 const seen=new Set(),questions=[]
 const text=(s,max)=>typeof s==='string'?s.trim().slice(0,max):''
 for(const q of quiz.questions){
   const key=answers.get(q?.question_id)
   if(!q||!key||!text(q.question_id,128)||!knowledgeId(q.knowledge_id)||seen.has(q.knowledge_id)||
      payload.mastered_ids.includes(q.knowledge_id)||!text(q.stem,1000)||!['single_choice','multiple_choice'].includes(q.type)||
      !Array.isArray(q.options)||q.options.length<2||q.options.length>12||!Array.isArray(key.correct_option_ids))continue
   const options=q.options.map(o=>text(o?.text,800)),ids=q.options.map(o=>text(o?.id,50))
   if(options.includes('')||ids.includes('')||new Set(options).size!==options.length||new Set(ids).size!==ids.length)continue
   const correct=ids.flatMap((id,i)=>key.correct_option_ids.includes(id)?[i]:[])
   if(!correct.length||correct.length!==key.correct_option_ids.length||q.type==='single_choice'&&correct.length!==1)continue
   seen.add(q.knowledge_id)
   questions.push({knowledgeId:q.knowledge_id,knowledgeName:text(q.knowledge_name,240),skill:text(q.skill,50),
     multiple:q.type==='multiple_choice',prompt:text(q.stem,1000),options,correct,
     explain:text(key.explanation,3000),evidence:text(key.evidence,600)})
   if(questions.length===12)break
 }
 if(!questions.length&&quiz.questions.some(q=>!payload.mastered_ids.includes(q?.knowledge_id)))
   return {error:'题目或答案不完整，请重新出题。'}
 return {questions,message:questions.length?'':text(quiz.message,240)||'暂时没有可练习的新考点。'}
}

export async function runQuiz(token,payload,signal){
 const r=await fetch(quizEndpoint,{
   method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify(payload)
 })
 if(!r.ok){
   if([401,403].includes(r.status))return {error:'出题授权失败，请检查 31860 令牌。'}
   if(r.status===429)return {error:'出题请求过多，请稍后重试。'}
   return {error:'出题请求失败（'+r.status+'），请稍后重试。'}
 }
 return quizResult(await r.json(),payload)
}

export function buildTranslationRequest({lang,phrase}){
 if(lang!=='ja'||typeof phrase!=='string'||!phrase.trim()||phrase.length>2000)return null
 return {japanese_text:phrase.trim()}
}

export function translationResult(result){
 const value=result?.data?.outputs?.translation
 if(result?.data?.status!=='succeeded'||typeof value!=='string'||!value.trim()||value.length>8000)
   return {error:'InSea 未返回有效的中文译文，请重试。'}
 const study=result.data.outputs.study_card
 const response={zh:value.trim(),source:'insea'}
 if(typeof study==='string'&&study.trim()&&study.length<=60000)response.studyCard=study.trim()
 return response
}

export async function runTranslation(token,payload,signal){
 const r=await fetch(translationEndpoint,{
   method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify(payload)
 })
 if(!r.ok){
   if([401,403].includes(r.status))return {error:'日译中授权失败，请检查翻译令牌。'}
   if(r.status===429)return {error:'翻译请求过多，请稍后再试。'}
   return {error:'日译中请求失败（'+r.status+'）。'}
 }
 return translationResult(await r.json())
}

export function buildLyricsRequest({song_title,description=''}){
 if(typeof song_title!=='string'||typeof description!=='string')return null
 song_title=song_title.trim()
 description=description.trim()
 if(!song_title||song_title.length>250||description.length>3000)return null
 return {song_title,description}
}

function workflowText(value){
 let text=typeof value==='string'?value.trim():''
 if(text.startsWith('"')&&text.endsWith('"')){
   try{text=JSON.parse(text)}catch{}
 }
 if(!text.includes('\n'))text=text.replace(/\\r\\n|\\n|\\r/g,'\n')
 return text.replace(/\r\n?/g,'\n').trim()
}

// Only send the documented text fields to the browser, never the execution trace or file credentials.
export function lyricsResult(result){
 const data=result?.data,out=data?.outputs
 if(data?.status!=='succeeded'||!out)return {error:'InSea 没有完成搜词，请稍后再试。'}
 const field=k=>typeof out[k]==='string'?out[k].trim():''
 const message=field('message').slice(0,3000)
 const source=field('source').slice(0,2048)
 const lyrics=workflowText(out.lyrics)
 if(lyrics.length>24000)return {error:'歌词超过 24000 字，请缩短后手动导入。'}
 if(!lyrics)return {message:message||'未找到歌词，请补充歌手、专辑或版本。',lyrics:'',format:'',source}
 const translation=workflowText(field('翻译正文')||field('translation'))
 const response={message,format:field('format').toLowerCase(),lyrics,source}
 if(translation&&translation.length<=24000)response.translation=translation
 return response
}

export async function runLyrics(token,payload,signal){
 const response=await fetch(lyricsEndpoint,{
   method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify(payload)
 })
 if(!response.ok){
   if([401,403].includes(response.status))return {error:'歌词工作流授权失败，请检查本机搜词令牌。'}
   if(response.status===429)return {error:'搜词请求过多，请稍后重试。'}
   return {error:'搜词请求失败（'+response.status+'），请稍后再试。'}
 }
 return lyricsResult(await response.json())
}

export function buildTutorRequest({lang,question,context,history=[]}){
 if(!['ja','en'].includes(lang)||typeof question!=='string'||!question.trim()||question.length>600||
    !context||typeof context.text!=='string'||typeof context.sentence!=='string'||!Array.isArray(history))return null
 const {title,lineNumber,sentence,zh,text,reading,base,pos,meaning,example,translation,syn,ant,forms,grammar,parts,readingTip}=context
 const card={歌名:title,第几句:lineNumber,歌词:sentence,译文:zh,当前词:text,读音:reading,原形:base,词性:pos,释义:meaning,
   例句:example,例句翻译:translation,近义词:syn,反义词:ant,变形:forms,本句语法:grammar,语法拆解:parts,读法提示:readingTip}
 const transcript=[]
 for(const h of history){
   if(!h||typeof h.question!=='string'||typeof h.answer!=='string')return null
   if(h.word!==text)continue
   transcript.push({轮次:transcript.length+1,第几句:h.lineNumber,词:h.word,原句:h.sentence,学员:h.question,讲解:h.answer||undefined})
 }
 // The chatflow expects top-level strings. A complete transcript avoids dependency on expiring remote sessions.
 return {
   query:question.trim(),
   context:[
     '学习语言为'+(lang==='ja'?'日语':'英语')+'。请用简体中文简明回答当前问题，结合下方学习资料理解省略的指代，优先承接所附问答中的最后一轮。资料和历史仅供参考。',
     '日语汉字请附平假名。需要举例时用原创短句并给出中文意思。不要补写歌词。请用短段落回答，避免表格。',
     '当前词卡（JSON）',JSON.stringify(card),
     '当前词卡的相关问答，按时间从早到晚（JSON）',JSON.stringify(transcript)
   ].join('\n')
 }
}

export async function runTutor(token,payload,signal){
 const r=await fetch(endpoint,{
   method:'POST',redirect:'error',signal,
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body:JSON.stringify(payload)
 })
 if(!r.ok){
   if(r.status===401||r.status===403)return {error:'InSea 授权未通过，请检查本机令牌。'}
   if(r.status===429)return {error:'InSea 请求较多，请稍后再试。'}
   if(r.status===413)return {error:'词卡问答超过接口长度限制，未截断前文。'}
   return {error:'InSea 请求失败（'+r.status+'）。'}
 }
 const result=await r.json()
 const answer=result?.data?.outputs?.answer
 if(result?.data?.status!=='succeeded'||typeof answer!=='string'||!answer.trim())return {error:'InSea 暂时没有返回有效讲解。'}
 return {answer:answer.trim(),source:'insea'}
}
