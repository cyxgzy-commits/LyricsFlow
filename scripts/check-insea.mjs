// Explicit connectivity test. Only send sample material and log counts, never credentials or response text.
import * as api from '../insea.js'
const material=`日语原句、译文与语法
第1句 窓を開ける。 · 打开窗户。 · を 表示动作对象
第2句 雨が降った。 · 下雨了。 · が 表示主语
第3句 庭に猫がいる。 · 院里有猫。 · に 表示存在地点
第4句 友達と歩く。 · 和朋友散步。 · と 表示同行者
第5句 駅まで走る。 · 跑到车站。 · まで 表示终点
第6句 図書館で本を読む。 · 在图书馆看书。 · で 表示动作场所
第7句 妹の鞄は赤い。 · 妹妹的包是红色的。 · の 表示所属
第8句 学校へ行きます。 · 去学校。 · へ 表示方向
第9句 映画を見たい。 · 想看电影。 · たい 表示愿望
第10句 水を飲んでください。 · 请喝水。 · てください 表示请求
第11句 遅いから帰る。 · 因为晚了所以回家。 · から 表示原因
第12句 料理を作っている。 · 正在做饭。 · ている 表示进行
第13句 毎朝パンを食べる。 · 每天早上吃面包。
第14句 寒くなった。 · 变冷了。
单词表
窓 · まど · 名词 · 窗户
雨 · あめ · 名词 · 雨
猫 · ねこ · 名词 · 猫
友達 · ともだち · 名词 · 朋友
駅 · えき · 名词 · 车站
図書館 · としょかん · 名词 · 图书馆
鞄 · かばん · 名词 · 包
学校 · がっこう · 名词 · 学校
映画 · えいが · 名词 · 电影
水 · みず · 名词 · 水
帰る · かえる · 动词 · 回家
料理 · りょうり · 名词 · 料理
食べる · たべる · 动词 · 吃
寒い · さむい · 形容词 · 寒冷`
const cases=[
 ['Tutor',{lang:'ja',question:'请简短解释这个词。',context:{title:'练习',text:'窓',sentence:'窓を開ける。',lineNumber:1},history:[]},r=>r.answer?.length],
 ['Lyrics',{song_title:'蛍の光',description:'1881年の日本の唱歌（稲垣千穎）。原版日文文字のみ。'},r=>r.lyrics?.match(/\[\d+:\d+/g)?.length],
 ['Translation',{lang:'ja',phrase:'窓を開ける'},r=>r.zh?.length],
 ['Grammar',{lyrics:'窓を開けると\n風が入ってきた。'},r=>r.lines?.filter(Boolean).length],
 ['Quiz',{song_id:'lyricflow-check',context:material,mastery_threshold:5,progress:[],mastered_ids:[]},r=>r.questions?.length]
]
await Promise.all(cases.map(async ([name,input,size])=>{
 const key=api[name.toLowerCase()+'Token'](false)
 if(!key){console.log('LyricFlow test',name,'missing');return}
 try{
   const result=await api['run'+name](key,api['build'+name+'Request'](input),AbortSignal.timeout(155000))
   console.log('LyricFlow test',name,result.error|| (size(result)?'OK':'empty'),size(result)||0)
 }catch(err){console.log('LyricFlow test',name,err.name,err.cause?.code||'failed')}
}))
