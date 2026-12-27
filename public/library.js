// Membership lives in the browser's preferences, separately from each song's audio and lesson.
export function changeMembers(group,ids,add=true){
 const members=new Set(group.ids)
 for(const id of ids){
   if(add)members.add(id)
   else members.delete(id)
 }
 group.ids=[...members]
}
export function removeFromLibrary(prefs,ids){
 const removed=new Set(ids)
 for(const group of prefs.groups||[])changeMembers(group,removed,false)
 prefs.likes=prefs.likes.filter(id=>!removed.has(id))
 prefs.marked=prefs.marked.filter(key=>!removed.has(key.split('|')[0]))
 for(const id of removed)delete prefs.positions[id]
}
export const groupNameKey=name=>name.trim().normalize('NFKC').toLowerCase()
export function visibleSongs(songs,groups,likes,filter,search=''){
 const group=groups.find(g=>g.id===filter)
 const term=groupNameKey(search)
 return songs.filter(s=>{
   if(filter==='liked'&&!likes.includes(s.id))return false
   if(filter==='ungrouped'&&groups.some(g=>g.ids.includes(s.id)))return false
   if(group&&!group.ids.includes(s.id))return false
   return !term||groupNameKey(s.title+' '+s.artist).includes(term)
 })
}

export function showLibrary(root,{songs,song,demoId,confirmRemoval,prefs,art,esc,icon,fmt,languages,openDialog,modal,close,save,toast,syncLabel}){
 const groups=prefs.groups??=[]
 const chosen=new Set()
 let filter='all',search='',visible=[]
 const entries=()=>[
   ['all','list-music','全部歌曲'],['liked','heart','我喜欢的'],['ungrouped','layers','未分组'],
   ...groups.map(g=>[g.id,'folder-open',g.name])
 ]
 const active=()=>groups.find(g=>g.id===filter)
 const list=(id,q)=>visibleSongs(songs,groups,prefs.likes,id,q)
 const $=css=>root.querySelector(css)
 const action=(key,ic,name)=>'<button type="button" data-lib="'+key+'" aria-label="'+name+'" title="'+name+'">'+icon(ic,17)+'</button>'
 function draw(){
   chosen.clear()
   search=''
   const group=active()
   const filters=entries().map(([id,ic,name])=>
     '<button data-filter="'+esc(id)+'" aria-pressed="'+(filter===id)+'">'+icon(ic,18)+'<span>'+esc(name)+'</span><small>'+list(id).length+'</small></button>')
   const title=entries().find(([id])=>id===filter)[2]
   root.innerHTML='<div class="song-library"><aside class="lib-side" aria-label="歌曲分组">'+
     '<div class="lib-side-title"><div><h2>歌曲列表</h2><small class="lib-sync" role="status">'+syncLabel()+'</small></div><button data-lib="new" title="新建分组">'+icon('plus',16)+'新建分组</button></div>'+
     '<div class="lib-filters">'+filters.slice(0,3).join('')+'<div class="lib-caption">我的分组</div>'+filters.slice(3).join('')+
     (!group&&!groups.length?'<p>勾选歌曲后，点「加入分组」整理歌单。</p>':'')+'</div></aside>'+
     '<section class="lib-main"><div class="lib-title"><div><h2 title="'+esc(title)+'">'+esc(title)+'</h2>'+
     (group?action('rename','pencil','重命名分组')+action('delete','trash-2','删除分组'):'')+'</div>'+
     '<label class="lib-search">'+icon('search',17)+'<input type="search" aria-label="搜索歌名或歌手" placeholder="搜索歌名或歌手"></label></div>'+
     '<div class="lib-batch"><label><input type="checkbox" aria-label="全选当前列表">全选</label>'+
     '<span aria-live="polite"></span><button data-lib="assign">'+icon('folder-open',16)+'加入分组</button>'+
     (group?'<button data-lib="remove">移出分组</button>':'')+
     '<button data-lib="delete-chosen" hidden>'+icon('trash-2',16)+'删除歌曲</button></div>'+
     '<div class="lib-rows" aria-label="歌曲"></div></section></div>'
   $('.lib-search input').oninput=e=>{search=e.target.value;drawRows()}
   $('.lib-batch input').onchange=e=>{
     for(const s of visible)e.target.checked?chosen.add(s.id):chosen.delete(s.id)
     sync()
   }
   $('.song-library').onclick=event=>{
     const button=event.target.closest('button')
     if(!button)return
     if(button.dataset.filter){filter=button.dataset.filter;draw();return}
     switch(button.dataset.lib){
       case 'new':editGroup('new');break
       case 'assign':editGroup('assign');break
       case 'rename':editGroup('rename');break
       case 'remove':changeMembers(group,chosen,false);save();draw();toast('已移出分组，歌曲仍在全部歌曲中');break
       case 'delete':confirmDelete(group);break
       case 'delete-song':confirmRemoval([visible[Number(button.dataset.index)]]);break
       case 'delete-chosen':confirmRemoval(songs.filter(s=>chosen.has(s.id)));break
     }
   }
   drawRows()
   const bar=$('.lib-filters'),now=$('[data-filter][aria-pressed=true]')
   if(bar.scrollWidth>bar.clientWidth)bar.scrollLeft=now.offsetLeft-bar.offsetLeft-10
   else if(now.offsetTop+now.offsetHeight>bar.clientHeight)bar.scrollTop=now.offsetTop-bar.offsetTop
 }
 function drawRows(){
   const rows=$('.lib-rows')
   visible=list(filter,search)
   rows.innerHTML=visible.map((s,i)=>{
     const tags=groups.filter(group=>group.ids.includes(s.id)).map(g=>'<span>'+esc(g.name)+'</span>').join('')
     return '<div class="lib-row"><label><input type="checkbox" data-row="'+i+'" aria-label="选择《'+esc(s.title)+'》"></label>'+
       '<button data-act="song" data-id="'+esc(s.id)+'" class="lib-open">'+
       '<span class="lib-art">'+art(s)+'</span><span class="lib-meta"><strong lang="'+esc(s.lang)+'">'+esc(s.title)+'</strong>'+
       '<small>'+esc(s.artist)+' · '+esc(languages[s.lang].name)+' · '+(s.audioOnly?'仅音频':s.lines.length+' 句')+'</small>'+
       (tags?'<span class="lib-tags">'+tags+'</span>':'')+'</span>'+
       (prefs.likes.includes(s.id)?icon('heart',16,true):'')+
       (s===song?'<span class="lib-current">'+icon('audio-lines',18)+'<span>学习中</span></span>':'')+
       '<span class="lib-time">'+(s.estimated&&!s.file?'纯歌词':fmt(s.duration))+'</span></button>'+
       (s.id===demoId?'<span class="lib-demo">示例</span>':
         '<button class="lib-delete" data-lib="delete-song" data-index="'+i+'" title="删除歌曲" aria-label="删除《'+esc(s.title)+'》">'+icon('trash-2',17)+'</button>')+'</div>'
   }).join('')||'<div class="lib-empty">'+icon('music',30)+'<p>'+
     (search?'没有匹配的歌曲':filter==='liked'?'点击播放器上的爱心，把歌曲收藏到这里。':filter==='ungrouped'?'所有歌曲都已分组。':'这个分组还没有歌曲。')+
     '</p><button class="soft" data-filter="all">查看全部歌曲</button></div>'
   rows.onchange=e=>{
     const s=visible[e.target.dataset.row]
     if(!s)return
     e.target.checked?chosen.add(s.id):chosen.delete(s.id)
     sync()
   }
   rows.scrollTop=0
   sync()
 }
 function sync(){
   const all=$('.lib-batch input')
   let n=0
   for(const box of root.querySelectorAll('[data-row]')){
     box.checked=chosen.has(visible[box.dataset.row].id)
     if(box.checked)n++
   }
   all.indeterminate=n>0&&n<visible.length
   all.checked=n>0&&n===visible.length
   all.disabled=!visible.length
   $('.lib-batch span').textContent=chosen.size?'已选 '+chosen.size+' 首':visible.length+' 首'
   for(const button of root.querySelectorAll('.lib-batch button'))button.disabled=!chosen.size
   $('[data-lib="delete-chosen"]').hidden=![...chosen].some(id=>id!==demoId)
 }
 function editGroup(mode){
   const rename=mode==='rename',assign=!rename&&chosen.size>0
   const options=mode==='assign'?groups.filter(g=>g.id!==filter):[]
   const artists=new Set(songs.filter(s=>chosen.has(s.id)).map(s=>s.artist))
   const artist=artists.size===1?[...artists][0]:''
   const suggested=artist&&artist!=='未知歌手'&&!groups.some(g=>groupNameKey(g.name)===groupNameKey(artist))?artist:''
   openDialog('group',rename?'重命名分组':assign?'将 '+chosen.size+' 首歌加入分组':'新建分组',
     '<form class="group-form">'+(options.length?'<label>选择分组<select name="destination">'+
     options.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+'</option>').join('')+'<option value="">＋ 新建分组</option></select></label>':'')+
     '<label class="group-name">分组名称<input name="groupName" maxlength="40" placeholder="例如 YOASOBI" value="'+esc(rename?active().name:suggested)+'"></label>'+
     (assign?'<p class="small">同一首歌可以加入多个分组。</p>':'')+
     '<p class="bad" role="alert"></p><button class="primary" type="submit"></button></form>')
   const form=modal.querySelector('.group-form'),select=form.elements.destination,field=form.elements.groupName
   function update(){
     form.querySelector('.group-name').hidden=!!select?.value
     form.querySelector('button').textContent=rename?'保存名称':select?.value?'加入分组':assign?'创建并加入':'创建分组'
   }
   if(select)select.onchange=update
   update()
   if(!select)field.select()
   form.onsubmit=e=>{
     e.preventDefault()
     let group=rename?active():groups.find(g=>g.id===select?.value)
     if(!select?.value){
       const name=field.value.trim()
       const duplicate=groups.some(g=>g!==group&&groupNameKey(g.name)===groupNameKey(name))
       if(!name||duplicate){
         form.querySelector('.bad').textContent=duplicate?'已存在同名分组，请换一个名称。':'请输入分组名称。'
         field.focus();return
       }
       if(group)group.name=name
       else{group={id:'g'+crypto.getRandomValues(new Uint32Array(3)).join('-'),name,ids:[]};groups.push(group)}
     }
     if(assign)changeMembers(group,chosen)
     filter=group.id
     save();close();draw()
     toast(rename?'分组名称已更新':assign?'已加入「'+group.name+'」':'分组已创建')
   }
 }
 function confirmDelete(group){
   openDialog('group','删除分组','<p>删除「'+esc(group.name)+'」分组？歌曲、学习记录和其他分组都会保留。</p>'+
     '<div class="group-actions"><button class="soft" data-act="close">取消</button><button class="primary">删除分组</button></div>')
   modal.querySelector('.group-actions .primary').onclick=()=>{
     groups.splice(groups.indexOf(group),1);filter='all';save();close();draw();toast('分组已删除，歌曲已保留')
   }
 }
 draw()
}
