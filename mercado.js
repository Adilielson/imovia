const market=(()=>{
 const id=()=>document.getElementById('market'), key='imovia.news.v1', interval=900000;
 let data,busy=false,failed=false,last=0,topic='Todas',count=3;
 try{data=JSON.parse(localStorage.getItem(key));if(!Array.isArray(data?.items)||Date.now()-data.checked>86400000)data=null}catch{}
 const fmt=(time,options)=>new Date(time).toLocaleString('pt-BR',options);
 function draw(){
  const root=id();if(!root)return;
  const items=(data?.items||[]).filter(x=>/^https:\/\//i.test(x.link)&&x.date>Date.now()-14*86400000);
  const topics=['Todas',...new Set(items.map(x=>x.topic))];
  if(!topics.includes(topic))topic='Todas';
  const list=items.filter(x=>topic==='Todas'||x.topic===topic);
  root.innerHTML='<div class="newsHead"><div><h2>Mercado imobiliário</h2><p role="status"></p></div><button class="refresh" type="button">↻ Atualizar</button></div><div class="newsFilters"></div><div class="newsGrid"></div>';
  const refresh=root.querySelector('.refresh');
  refresh.onclick=update;refresh.disabled=busy;
  root.querySelector('p').textContent=(busy?'Consultando fontes… ':failed?'Sem atualização. ':'')+(items.length?'Última consulta em '+fmt(data.checked,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):busy?'':'Notícias indisponíveis. Tente novamente.');
  if(!items.length)return;
  for(const t of topics){
   const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-pressed',t===topic);
   b.onclick=()=>{topic=t;count=3;draw();root.querySelector('[aria-pressed=true]').focus({preventScroll:true})};
   root.querySelector('.newsFilters').append(b);
  }
  for(const x of list.slice(0,count)){
   const a=document.createElement('a');a.href=x.link;a.target='_blank';a.rel='noopener noreferrer';
   a.innerHTML='<span></span><strong></strong><small></small>';
   a.firstChild.textContent=x.topic+' ↗';a.children[1].textContent=x.title;
   a.lastChild.textContent=x.source+' · '+fmt(x.date,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
   root.querySelector('.newsGrid').append(a);
  }
  if(list.length>3){
   const more=document.createElement('button');more.className='newsMore';more.textContent=count>=list.length?'Mostrar menos':'Ver mais notícias';
   more.onclick=()=>{const reset=count>=list.length;count=reset?3:count+6;draw();if(reset)root.scrollIntoView({block:'start'})};root.append(more);
  }
 }
 async function update(){
  if(busy||!id()||document.hidden)return;
  busy=true;last=Date.now();draw();
  try{
   const r=await fetch('/api/mercado',{signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error();
   const next=await r.json();if(!next.items?.length)throw Error();
   data=next;failed=false;try{localStorage.setItem(key,JSON.stringify(data))}catch{}
  }catch{failed=true;if(data&&Date.now()-data.checked>86400000)data=null}
  finally{busy=false;draw()}
 }
 function check(){if(Date.now()-last>=(failed?120000:interval))update()}
 document.addEventListener('visibilitychange',check);window.addEventListener('online',update);setInterval(check,30000);
 return {mount(){draw();check()}};
})();
