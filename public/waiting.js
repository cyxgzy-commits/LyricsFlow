// Indeterminate feedback only. The workflow has no per-word progress signal.
const wave='<span class="wait-wave" aria-hidden="true">'+
 [7,13,19,11,23,30,18,25,15,21,11,16,7].map((h,i)=>
   '<i style="height:'+h+'px;animation-delay:-'+(13-i)*.105+'s"></i>').join('')+'</span>'

// A listening version of LyricFlow's cat, with separate eye and headphone layers.
const listener=`<svg class="wait-cat" aria-hidden="true" viewBox="0 0 60 56" fill="none">
  <circle cx="29" cy="29" r="23" fill="#242f6d"/>
  <g class="wait-head">
    <path d="M10 33v-4a19 19 0 0 1 38 0v4" stroke="#65cfd6" stroke-width="3.5"/>
    <path d="M14 29l1-14 10 7q4-1 8 0l10-7 1 14c6 13-4 20-15 20S8 42 14 29" fill="#f6b940"/>
    <path d="M17 23v-4l4 4m20 0v-4l-4 4" fill="#c67b34"/>
    <g class="wait-eyes" fill="#20264c"><circle cx="23" cy="34" r="2.1"/><circle cx="35" cy="34" r="2.1"/></g>
    <path d="M27 38q2 3 4 0" stroke="#20264c" stroke-width="1.8" stroke-linecap="round"/>
    <g fill="#65cfd6" stroke="#14214b" stroke-width="1.6">
      <rect x="6" y="27" width="9" height="14" rx="4"/><rect x="43" y="27" width="9" height="14" rx="4"/>
    </g>
  </g>
  <path class="wait-note" fill="#77e4e4" d="M51 12V4l7-2v4l-5 1.4V14a3 2.5 0 1 1-2-2Z"/>
</svg>`

export function waitingCard(kind){
 const [label,hint]=kind==='quiz'
   ?['正在生成随堂练习','根据本曲的词句和学习进度出题']
   :kind==='lyrics'
   ?['正在匹配歌词和译文','找到后会按时间轴逐句对齐']
   :['正在补充例句和搭配','可以先看原句，或继续追问']
 return '<span class="wait-card">'+listener+'<span class="wait-copy"><strong>'+label+
   '<span aria-hidden="true" class="wait-dots"><i></i><i></i><i></i></span></strong><span>'+
   hint+'</span></span>'+wave+'</span>'
}

export function waitingInline(element,label){
 if(!element.querySelector('.wait-inline'))element.innerHTML='<span class="wait-inline">'+wave+'<span></span></span>'
 element.querySelector('.wait-inline>span:last-child').textContent=label
}
