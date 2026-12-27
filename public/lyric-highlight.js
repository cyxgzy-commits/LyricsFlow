import {graphemes,characterAt} from './timing.js'

// Keep whitespace and ruby annotations outside the sequence of timed characters.
export function glyphMarkup(text,esc){
 return graphemes(text).map(c=>c.trim()?'<span class="timed-glyph">'+esc(c)+'</span>':esc(c)).join('')
}

const painted=new WeakMap()
export function paintCharacters(row,times,t){
 let state=painted.get(row)
 if(!state){
   state={glyphs:row.querySelectorAll('.timed-glyph'),position:-1}
   painted.set(row,state)
 }
 const position=characterAt(times,t)
 if(state.position===position)return
 state.position=position
 state.glyphs.forEach((el,j)=>{
   el.classList.toggle('lit',j<=position)
   el.classList.toggle('pronounced',j===position)
 })
}
