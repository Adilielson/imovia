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
 const specsHtml=p=>'<p class="specs">'+[p.beds?p.beds+(p.beds==1?' quarto':' quartos'):'',p.suites?p.suites+(p.suites==1?' suíte':' suítes'):'',p.baths?p.baths+(p.baths==1?' banho':' banhos'):'',p.parking?p.parking+(p.parking==1?' vaga':' vagas'):'',p.area?p.area+' m² úteis':'',p.area_total?p.area_total+' m² totais':''].filter(Boolean).map(s=>'<span>'+esc(s)+'</span>').join('')+'</p>';

 const slugify=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
 const typePluralSlug=t=>{const b=slugify(t||'imovel');const map={'sala-comercial':'salas-comerciais','casa':'casas','apartamento':'apartamentos','kitnet':'kitnets','terreno':'terrenos','lote':'lotes','galpao':'galpoes','loja':'lojas','cobertura':'coberturas','sobrado':'sobrados','chacara':'chacaras','sitio':'sitios','fazenda':'fazendas'};return map[b]||(b.endsWith('s')?b:b+'s');};
 const placeSlugOf=(city,uf)=>[slugify(city),slugify(uf)].filter(Boolean).join('-');
 const propertyPathOf=p=>p.path||('/imoveis/'+[slugify(p.type||'imovel'),p.purpose==='Locação'?'para-locacao':'a-venda',slugify(p.districtName||p.district),slugify(p.cityName||p.city),slugify(p.uf)].filter(Boolean).join('-')+'-'+p.id);
 const cityPathOf=(city,uf)=>'/imoveis-em-'+placeSlugOf(city,uf);
 const districtPathOf=(district,city,uf)=>'/imoveis-em-'+[slugify(district),placeSlugOf(city,uf)].filter(Boolean).join('-');
 const searchPathOf=({purpose,type,city,uf,district})=>'/'+(type?typePluralSlug(type):'imoveis')+(purpose?'-'+(purpose==='Locação'?'para-alugar':'a-venda'):'')+'-em-'+(district?[slugify(district),placeSlugOf(city,uf)].filter(Boolean).join('-'):placeSlugOf(city,uf));
 let routeInfo=null;
 function parseRoute(){
  const seg=slugify(decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g,'')));
  if(!seg||seg==='portal'||seg==='portal-html')return null;
  let purpose=null,typeSlug=null,place=null,m;
  if((m=seg.match(/^(.+?)-(para-alugar|a-venda)-em-(.+)$/))){typeSlug=m[1]==='imoveis'?null:m[1];purpose=m[2]==='para-alugar'?'Locação':'Venda';place=m[3];}
  else if((m=seg.match(/^imoveis-em-(.+)$/))){place=m[1];}
  else if((m=seg.match(/^(.+?)-em-(.+)$/))){typeSlug=m[1];place=m[2];}
  else return null;
  return {purpose,typeSlug,place,path:'/'+seg};
 }
 function resolveRoute(){
  if(!routeInfo)return null;
  const real=listings.filter(p=>!p.demo);
  const pool=real.length?real:listings;
  let cityName=null,uf=null,districtName=null;
  for(const p of pool){
   const c=p.cityName||city(p.cityId)?.name,u=p.uf||city(p.cityId)?.uf,d=p.districtName||district(p.districtId)?.name;
   if(c&&placeSlugOf(c,u)===routeInfo.place){cityName=c;uf=u;break;}
   if(c&&d&&[slugify(d),placeSlugOf(c,u)].join('-')===routeInfo.place){cityName=c;uf=u;districtName=d;break;}
  }
  if(!cityName)return null;
  let type=null;
  if(routeInfo.typeSlug){const f=pool.find(p=>typePluralSlug(p.type)===routeInfo.typeSlug);if(f)type=f.type;}
  return {...routeInfo,cityName,uf,districtName,type};
 }
 function setMeta(name,content,attr='name'){
  let el=document.head.querySelector('meta['+attr+'="'+name+'"]');
  if(!el){el=document.createElement('meta');el.setAttribute(attr,name);document.head.appendChild(el);}
  el.setAttribute('content',content);
 }
 function applyListSeo(info){
  if(!info)return;
  const place=info.districtName?('bairro '+info.districtName+', '+info.cityName+(info.uf?' / '+info.uf:'')):(info.cityName+(info.uf?' / '+info.uf:''));
  const what=info.type?typePluralSlug(info.type).replace(/-/g,' '):'imóveis';
  const action=info.purpose==='Locação'?' para alugar':info.purpose==='Venda'?' à venda':' para comprar e alugar';
  const h1=what.charAt(0).toUpperCase()+what.slice(1)+action+' em '+place;
  document.title=h1+' · Imobri';
  const desc='Veja '+what+action+' em '+place+', com fotos, valores e contato direto com o corretor responsável pelo anúncio, identificado com CRECI.';
  setMeta('description',desc);setMeta('og:title',document.title,'property');setMeta('og:description',desc,'property');
  const canonical='https://imobri.com.br'+searchPathOf({purpose:info.purpose,type:info.type,city:info.cityName,uf:info.uf,district:info.districtName});
  let canon=document.head.querySelector('link[rel="canonical"]');
  if(!canon){canon=document.createElement('link');canon.rel='canonical';document.head.appendChild(canon);}
  canon.href=canonical;setMeta('og:url',canonical,'property');
  const hero=$('#heroTitle');if(hero)hero.textContent=h1;
  const sub=$('#heroSub');if(sub)sub.textContent='Fotos, valores e o corretor responsável identificado com CRECI em cada anúncio.';
 }
 function renderSeoLinks(){
  const real=listings.filter(p=>!p.demo&&p.cityName);
  const box=$('#seoCidades');if(!box)return;
  if(document.getElementById('seoServidor')){box.hidden=true;return;}
  if(!real.length){box.hidden=true;return;}
  const cities=[...new Map(real.map(p=>[placeSlugOf(p.cityName,p.uf),p])).values()];
  const districts=[...new Map(real.filter(p=>p.districtName).map(p=>[slugify(p.districtName)+'-'+placeSlugOf(p.cityName,p.uf),p])).values()];
  const link=(href,text)=>'<a href="'+esc(href)+'">'+esc(text)+'</a>';
  const parts=[];
  cities.forEach(p=>{
   parts.push(link(cityPathOf(p.cityName,p.uf),'Imóveis em '+p.cityName));
   parts.push(link(searchPathOf({purpose:'Locação',city:p.cityName,uf:p.uf}),'Imóveis para alugar em '+p.cityName));
   parts.push(link(searchPathOf({purpose:'Venda',city:p.cityName,uf:p.uf}),'Imóveis à venda em '+p.cityName));
  });
  districts.forEach(p=>parts.push(link(districtPathOf(p.districtName,p.cityName,p.uf),'Imóveis no bairro '+p.districtName+', '+p.cityName)));
  $('#seoCidadesLinks').innerHTML='<p>'+parts.join(' · ')+'</p>';
  box.hidden=false;
  const foot=$('#footerCidades');
  if(foot)foot.innerHTML=cities.map(p=>link(cityPathOf(p.cityName,p.uf),'Imóveis em '+p.cityName)).join('');
 }
 const form=$('#searchForm');
 routeInfo=parseRoute();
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
  const img='<img src="'+esc(photoFor(p,index))+'" alt="Foto de '+esc(p.name)+'" loading="lazy" decoding="async" width="800" height="540">';
  return '<article class="card publicCard"><a class="cardOpen" href="'+esc(propertyPathOf(p))+'" aria-label="Ver '+esc(p.name)+'"><div class="photo">'+img+'<span class="badge available"><i></i>'+esc(p.purpose)+'</span>'+(p.demo?'<span class="badge badgeDemo">Demonstração</span>':'')+'</div>'
  +'<div class="cardbody"><small>'+esc(p.type)+(p.subtype&&String(p.subtype).toLowerCase()!==String(p.type||'').toLowerCase()?' '+esc(String(p.subtype).toLowerCase()):'')+' · '+esc(p.districtName||d?.name||'')+', '+esc(p.cityName||c?.name||'')+'</small><h3>'+esc(p.name)+'</h3>'
  +specsHtml(p)
  +'<div class="price">'+money(p.price)+(p.purpose==='Locação'?'<em> / mês</em>':'')+'</div>'
  +agentHtml(p)+'</div></a>'
  +'<a class="whats" href="'+wa(p)+'" target="_blank" rel="noopener" data-lead="'+esc(p.id)+'">Falar no WhatsApp</a></article>';
 }
 function render(){
  const f=new FormData(form);
  const max=Number(f.get('maxPrice'))||Infinity;
  const info=resolveRoute();
  const list=listings.filter(p=>{
   const cName=p.cityName||city(p.cityId)?.name,cUf=p.uf||city(p.cityId)?.uf,dName=p.districtName||district(p.districtId)?.name;
   return (!f.get('city')||p.cityId===f.get('city')||placeSlugOf(cName,cUf)===f.get('city'))&&
   (!f.get('district')||p.districtId===f.get('district')||slugify(dName)===f.get('district'))&&
   (!f.get('purpose')||p.purpose===f.get('purpose'))&&
   (!f.get('type')||p.type===f.get('type'))&&
   (!info||(placeSlugOf(cName,cUf)===placeSlugOf(info.cityName,info.uf)&&(!info.districtName||slugify(dName)===slugify(info.districtName))&&(!info.purpose||p.purpose===info.purpose)&&(!info.type||p.type===info.type)))&&
   Number(p.price)<=max;
  });
  $('#results').innerHTML=list.length?list.map(card).join(''):'<div class="empty">Nenhum imóvel com esses filtros. Ajuste a busca ou fale com um corretor da região.</div>';
  $('#resultCount').textContent=list.length+' imóvel(is)';
 }
 document.addEventListener('click',e=>{
  const lead=e.target.closest('[data-lead]');
  if(lead){try{const k='imovia.leads.v1',log=JSON.parse(localStorage.getItem(k)||'[]');log.push({property:lead.dataset.lead,at:new Date().toISOString()});localStorage.setItem(k,JSON.stringify(log.slice(-200)));}catch{}}
 });
 form.addEventListener('submit',e=>{e.preventDefault();
  const cityVal=form.elements.city.value;
  const found=listings.find(p=>placeSlugOf(p.cityName||city(p.cityId)?.name,p.uf||city(p.cityId)?.uf)===cityVal);
  if(found){
   const districtVal=form.elements.district.value;
   const dFound=districtVal?listings.find(p=>slugify(p.districtName||district(p.districtId)?.name)===districtVal):null;
   const path=searchPathOf({purpose:form.elements.purpose.value||null,type:form.elements.type.value||null,
     city:found.cityName||city(found.cityId)?.name,uf:found.uf||city(found.cityId)?.uf,
     district:dFound?(dFound.districtName||district(dFound.districtId)?.name):null});
   history.pushState(null,'',path);routeInfo=parseRoute();applyListSeo(resolveRoute());
  }
  render();document.getElementById('imoveis').scrollIntoView({behavior:'smooth'});});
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
 render();applyListSeo(resolveRoute());renderSeoLinks();
 fetch('https://imovia-api.adilielson.workers.dev/public/properties').then(r=>r.json()).then(rows=>{
  if(Array.isArray(rows)&&rows.length){
   listings=rows.map(p=>({id:String(p.id),name:p.title,type:p.type,subtype:p.subtype,purpose:p.purpose,price:p.price,cityId:'',districtId:'',cityName:p.city,districtName:p.district,uf:p.uf,address:p.address,address_number:p.address_number,showAddress:Number(p.show_address),beds:p.beds,suites:p.suites,baths:p.baths,parking:p.parking,area:p.area,area_total:p.area_total,condo_fee:p.condo_fee,iptu:p.iptu,other_monthly:p.other_monthly,monthly_total:p.monthly_total,features:p.features,payment_terms:p.payment_terms,guarantees:p.guarantees,description:p.description,agent:p.agent,agentCreci:p.agent_creci,agentPhone:p.agent_whatsapp,agentPhoto:p.agent_photo_url?'https://imovia-api.adilielson.workers.dev'+p.agent_photo_url:null,cover:p.cover_photo?'https://imovia-api.adilielson.workers.dev'+p.cover_photo:null,path:p.path||null,slug:p.slug||null,city_path:p.city_path||null,district_path:p.district_path||null,img:'casa'}));
   const citySel=form.elements.city,districtSel=form.elements.district;
   [...new Map(listings.filter(p=>p.cityName).map(p=>[placeSlugOf(p.cityName,p.uf),p])).values()]
    .forEach(p=>{const v=placeSlugOf(p.cityName,p.uf);if(![...citySel.options].some(o=>o.value===v))citySel.add(new Option(p.cityName+(p.uf?' / '+p.uf:''),v));});
   [...new Map(listings.filter(p=>p.districtName).map(p=>[slugify(p.districtName),p])).values()]
    .forEach(p=>{const v=slugify(p.districtName);if(![...districtSel.options].some(o=>o.value===v))districtSel.add(new Option(p.districtName,v));});
   [...new Set(listings.map(p=>p.type).filter(Boolean))]
    .forEach(t=>{if(![...form.elements.type.options].some(o=>o.value===t))form.elements.type.add(new Option(t,t));});
   render();applyListSeo(resolveRoute());renderSeoLinks();
  }
 }).catch(()=>{});
})();
