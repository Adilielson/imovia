(() => {
 const data=window.demoSeed||{cities:[],districts:[],properties:[]};
 const $=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
 const city=id=>data.cities.find(c=>c.id===id), district=id=>data.districts.find(d=>d.id===id);
 let listings=data.properties.filter(p=>p.status==='Disponível'&&p.authorized!==false).map(p=>({...p,demo:true}));
 const demoPhotos={casa:['https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80','https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80','https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=1200&q=80'],residencia:['https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=1200&q=80','https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1400&q=80'],apartamento:['https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1200&q=80','https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=80'],sala:['https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80']};
 const photoFor=(p,index=0)=>{
  if(p.cover)return p.cover;
  const options=demoPhotos[p.img]||['https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1400&q=80'];
  const n=parseInt(p.id,10);
  const seed=(Number.isFinite(n)?n:0)+String(p.name||'').length+index;
  return options[seed%options.length];
 };
 const inicial=n=>(String(n||'?').trim()[0]||'?').toUpperCase();
 const agentHtml=(p,extra='')=>'<p class="agent">'+(p.agentPhoto?'<img class="agentAvatar" src="'+esc(p.agentPhoto)+'" alt="Foto de '+esc(p.agent||'corretor')+'" loading="lazy">':'<span class="agentAvatar agentInicial" aria-hidden="true">'+esc(inicial(p.agent))+'</span>')+'<span>'+esc(p.agent||'Corretor responsável')+extra+'<br><span>'+esc(p.agentCreci||'CRECI ainda não informado')+'</span></span></p>';
 const specsHtml=p=>'<p class="specs">'+[p.beds?p.beds+' quartos':'',p.suites?p.suites+' suítes':'',p.baths?p.baths+' banhos':'',p.parking?p.parking+' vagas':'',p.area?p.area+' m² úteis':'',p.area_total?p.area_total+' m² totais':''].filter(Boolean).map(s=>'<span>'+esc(s)+'</span>').join('')+'</p>';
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
 function card(p,index){
  const c=city(p.cityId),d=district(p.districtId);
  const img='<img src="'+esc(photoFor(p,index))+'" alt="Foto de '+esc(p.name)+'" loading="lazy">';
  return '<article class="card publicCard"><button class="cardOpen" data-open="'+esc(p.id)+'" aria-label="Ver '+esc(p.name)+'"><div class="photo">'+img+'<span class="badge available"><i></i>'+esc(p.purpose)+'</span>'+(p.demo?'<span class="badge badgeDemo">Demonstração</span>':'')+'</div>'
  +'<div class="cardbody"><small>'+esc(p.type)+(p.subtype?' '+esc(String(p.subtype).toLowerCase()):'')+' · '+esc(p.districtName||d?.name||'')+', '+esc(p.cityName||c?.name||'')+'</small><h3>'+esc(p.name)+'</h3>'
  +specsHtml(p)
  +'<div class="price">'+money(p.price)+(p.purpose==='Locação'?'<em> / mês</em>':'')+'</div>'
  +agentHtml(p)+'</div></button>'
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
  +'<img src="'+esc(photoFor(p))+'" alt="Foto de '+esc(p.name)+'">'
  +'<div class="detailBody"><small>'+esc(p.type)+(p.subtype?' '+esc(String(p.subtype).toLowerCase()):'')+' · '+esc(p.purpose)+(p.demo?' · Demonstração':'')+'</small><h2>'+esc(p.name)+'</h2>'
  +'<p>'+esc([p.showAddress&&p.address?[p.address,p.address_number].filter(Boolean).join(', '):'',p.districtName||d?.name||'',(p.cityName||c?.name||'')+(p.uf||c?.uf?' / '+(p.uf||c?.uf):'')].filter(Boolean).join(' · '))+'</p>'
  +specsHtml(p)
  +(p.features?'<p class="specs">'+String(p.features).split(',').map(f=>f.trim()).filter(Boolean).map(f=>'<span>'+esc(f)+'</span>').join('')+'</p>':'')
  +'<p>'+esc(p.description||'')+'</p><div class="price">'+money(p.price)+(p.purpose==='Locação'?'<em> / mês</em>':'')+'</div>'
  +(p.purpose==='Locação'&&p.monthly_total?'<p><strong>Custo mensal total '+money(p.monthly_total)+'</strong>'+[p.condo_fee?'condomínio '+money(p.condo_fee):'',p.iptu?'IPTU '+money(p.iptu):'',p.other_monthly?'outros custos '+money(p.other_monthly):''].filter(Boolean).map(x=>' · '+esc(x)).join('')+'</p>':'')
  +(p.purpose!=='Locação'&&(p.condo_fee||p.iptu)?'<p>'+[p.condo_fee?'Condomínio '+money(p.condo_fee)+' por mês':'',p.iptu?'IPTU '+money(p.iptu)+' por mês':''].filter(Boolean).map(esc).join(' · ')+'</p>':'')
  +(p.payment_terms?'<p><strong>Pagamento:</strong> '+esc(p.payment_terms)+'</p>':'')
  +(p.guarantees?'<p><strong>Garantias aceitas:</strong> '+esc(p.guarantees)+'</p>':'')
  +agentHtml(p,' · Corretor de imóveis')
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
 const purposeButtons=[...document.querySelectorAll('[data-purpose]')];
 const syncPurpose=()=>purposeButtons.forEach(b=>b.setAttribute('aria-pressed',String(form.elements.purpose.value===b.dataset.purpose)));
 purposeButtons.forEach(b=>b.addEventListener('click',()=>{
  form.elements.purpose.value=form.elements.purpose.value===b.dataset.purpose?'':b.dataset.purpose;
  syncPurpose();render();
 }));
 form.elements.purpose.addEventListener('change',syncPurpose);
 document.querySelectorAll('[data-filter-type],[data-filter-purpose]').forEach(el=>el.addEventListener('click',()=>{
  if(el.dataset.filterType){
   const s=form.elements.type;
   s.value=[...s.options].some(o=>o.value===el.dataset.filterType)?el.dataset.filterType:'';
  }
  if(el.dataset.filterPurpose)form.elements.purpose.value=el.dataset.filterPurpose;
  syncPurpose();render();
  document.getElementById('imoveis').scrollIntoView({behavior:'smooth'});
 }));
 render();
 fetch('https://imovia-api.adilielson.workers.dev/public/properties').then(r=>r.json()).then(rows=>{
  if(Array.isArray(rows)&&rows.length){
   listings=rows.map(p=>({id:String(p.id),name:p.title,type:p.type,subtype:p.subtype,purpose:p.purpose,price:p.price,cityId:'',districtId:'',cityName:p.city,districtName:p.district,uf:p.uf,address:p.address,address_number:p.address_number,showAddress:Number(p.show_address),beds:p.beds,suites:p.suites,baths:p.baths,parking:p.parking,area:p.area,area_total:p.area_total,condo_fee:p.condo_fee,iptu:p.iptu,other_monthly:p.other_monthly,monthly_total:p.monthly_total,features:p.features,payment_terms:p.payment_terms,guarantees:p.guarantees,description:p.description,agent:p.agent,agentCreci:p.agent_creci,agentPhone:p.agent_whatsapp,agentPhoto:p.agent_photo_url?'https://imovia-api.adilielson.workers.dev'+p.agent_photo_url:null,cover:p.cover_photo?'https://imovia-api.adilielson.workers.dev'+p.cover_photo:null,img:'casa'}));
   render();
  }
 }).catch(()=>{});
})();
