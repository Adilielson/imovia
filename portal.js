(() => {
 const data=window.demoSeed||{cities:[],districts:[],properties:[]};
 const $=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
 const city=id=>data.cities.find(c=>c.id===id), district=id=>data.districts.find(d=>d.id===id);
 let listings=data.properties.filter(p=>p.status==='Disponível'&&p.authorized!==false);
 const form=$('#searchForm');
 const fill=(name,items,label)=>{const s=form.elements[name];items.forEach(i=>s.add(new Option(label(i),i.id??i)));};
 fill('city',data.cities,c=>c.name+' / '+c.uf);
 fill('district',data.districts,d=>d.name);
 fill('type',[...new Set(listings.map(p=>p.type))],t=>t);
 form.elements.city.addEventListener('change',()=>{
  const s=form.elements.district,current=s.value;
  s.innerHTML='<option value="">Todos</option>';
  data.districts.filter(d=>!form.elements.city.value||d.cityId===form.elements.city.value)
   .forEach(d=>s.add(new Option(d.name,d.id)));
  s.value=[...s.options].some(o=>o.value===current)?current:'';
 });
 function wa(p){
  const phone=String(p.agentPhone||'').replace(/\D/g,'');
  const text=encodeURIComponent('Olá, vi o imóvel '+p.name+' no Imobri ('+money(p.price)+(p.purpose==='Locação'?'/mês':'')+') e quero mais informações.');
  return phone?'https://wa.me/'+phone+'?text='+text:'#';
 }
 function card(p){
  const c=city(p.cityId),d=district(p.districtId);
  const img=p.cover?'<img src="'+p.cover+'" alt="Foto de '+esc(p.name)+'" loading="lazy">':['casa','apartamento','residencia','sala'].includes(p.img)?'<img src="assets/'+p.img+'.jpg" alt="Foto de '+esc(p.name)+'" loading="lazy">':'';
  return '<article class="card publicCard"><button class="cardOpen" data-open="'+esc(p.id)+'" aria-label="Ver '+esc(p.name)+'"><div class="photo">'+img+'<span class="badge available"><i></i>'+esc(p.purpose)+'</span></div>'
  +'<div class="cardbody"><small>'+esc(p.type)+' · '+esc(p.districtName||d?.name||'')+', '+esc(p.cityName||c?.name||'')+'</small><h3>'+esc(p.name)+'</h3>'
  +'<p class="specs">'+[p.beds?p.beds+' quartos':'',p.baths?p.baths+' banhos':'',p.parking?p.parking+' vagas':'',p.area?p.area+' m²':''].filter(Boolean).join(' · ')+'</p>'
  +'<div class="price">'+money(p.price)+(p.purpose==='Locação'?'<em> / mês</em>':'')+'</div>'
  +'<p class="agent">'+esc(p.agent||'Corretor responsável')+'<br><span>'+esc(p.agentCreci||'CRECI não informado')+'</span></p></div></button>'
  +'<a class="whats" href="'+wa(p)+'" target="_blank" rel="noopener" data-lead="'+esc(p.id)+'">Falar no WhatsApp</a></article>';
 }
 function render(){
  const f=new FormData(form);
  const max=Number(f.get('maxPrice'))||Infinity;
  const list=listings.filter(p=>
   (!f.get('city')||p.cityId===f.get('city'))&&
   (!f.get('district')||p.districtId===f.get('district'))&&
   (!f.get('purpose')||p.purpose===f.get('purpose'))&&
   (!f.get('type')||p.type===f.get('type'))&&
   Number(p.price)<=max);
  $('#results').innerHTML=list.length?list.map(card).join(''):'<div class="empty">Nenhum imóvel com esses filtros. Ajuste a busca ou fale com um corretor da região.</div>';
  $('#resultCount').textContent=list.length+' imóvel(is)';
 }
 function detail(id){
  const p=listings.find(x=>x.id===id); if(!p)return;
  const c=city(p.cityId),d=district(p.districtId),dlg=$('#detail');
  dlg.innerHTML='<article class="detail"><button class="detailClose" aria-label="Fechar">×</button>'
  +'<img src="'+(p.cover||('assets/'+esc(p.img)+'.jpg'))+'" alt="Foto de '+esc(p.name)+'">'
  +'<div class="detailBody"><small>'+esc(p.type)+' · '+esc(p.purpose)+'</small><h2>'+esc(p.name)+'</h2>'
  +'<p>'+esc(p.districtName||d?.name||'')+', '+esc(p.cityName||c?.name||'')+' / '+esc(c?.uf||'')+'</p>'
  +'<p class="specs">'+[p.beds?p.beds+' quartos':'',p.baths?p.baths+' banhos':'',p.parking?p.parking+' vagas':'',p.area?p.area+' m²':''].filter(Boolean).join(' · ')+'</p>'
  +'<p>'+esc(p.description||'')+'</p><div class="price">'+money(p.price)+(p.purpose==='Locação'?'<em> / mês</em>':'')+'</div>'
  +'<p class="agent">'+esc(p.agent||'Corretor responsável')+' · Corretor de imóveis<br><span>'+esc(p.agentCreci||'')+'</span></p>'
  +'<a class="whats big" href="'+wa(p)+'" target="_blank" rel="noopener" data-lead="'+esc(p.id)+'">Falar com o corretor no WhatsApp</a></div></article>';
  dlg.showModal();
  dlg.querySelector('.detailClose').onclick=()=>dlg.close();
 }
 document.addEventListener('click',e=>{
  const open=e.target.closest('[data-open]'); if(open)detail(open.dataset.open);
  const lead=e.target.closest('[data-lead]');
  if(lead){try{const k='imovia.leads.v1',log=JSON.parse(localStorage.getItem(k)||'[]');log.push({property:lead.dataset.lead,at:new Date().toISOString()});localStorage.setItem(k,JSON.stringify(log.slice(-200)));}catch{}}
 });
 form.addEventListener('submit',e=>{e.preventDefault();render();document.getElementById('imoveis').scrollIntoView({behavior:'smooth'});});
 form.addEventListener('change',render);
 render();
 fetch('https://imovia-api.adilielson.workers.dev/public/properties').then(r=>r.json()).then(rows=>{
  if(Array.isArray(rows)&&rows.length){
   listings=rows.map(p=>({id:String(p.id),name:p.title,type:p.type,purpose:p.purpose,price:p.price,cityId:'',districtId:'',cityName:p.city,districtName:p.district,beds:p.beds,baths:p.baths,parking:p.parking,area:p.area,description:p.description,agent:p.agent,agentCreci:p.agent_creci,agentPhone:p.agent_whatsapp,cover:p.cover_photo?'https://imovia-api.adilielson.workers.dev'+p.cover_photo:null,img:'casa'}));
   render();
  }
 }).catch(()=>{});
})();
