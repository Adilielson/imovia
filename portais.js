const portals=(()=>{
const types={'Apartamento':'Residential / Apartment','Casa':'Residential / Home','Sala comercial':'Commercial / Office','Loja':'Commercial / Business','Sítio':'Residential / Agricultural','Terreno':'Residential / Land Lot','Galpão':'Commercial / Industrial'};
const states=Object.fromEntries('AC Acre|AL Alagoas|AP Amapá|AM Amazonas|BA Bahia|CE Ceará|DF Distrito Federal|ES Espírito Santo|GO Goiás|MA Maranhão|MT Mato Grosso|MS Mato Grosso do Sul|MG Minas Gerais|PA Pará|PB Paraíba|PR Paraná|PE Pernambuco|PI Piauí|RJ Rio de Janeiro|RN Rio Grande do Norte|RS Rio Grande do Sul|RO Rondônia|RR Roraima|SC Santa Catarina|SP São Paulo|SE Sergipe|TO Tocantins'.split('|').map(s=>[s.slice(0,2),s.slice(3)]));
const xml=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function generate(p,city,district,v){
 const type=types[v.kind],sale=p.purpose==='Venda';
 if(!type||p.status!=='Disponível'||!states[city.uf]||district.cityId!==city.id||!(p.price>0))throw Error('Confira o tipo, a situação, o valor e a localização do imóvel.');
 const images=[...new Set(v.photos.split(/\s+/).filter(Boolean))];
 if(!images.length||images.some(url=>!/^https:\/\//i.test(url)||!URL.canParse(url)))throw Error('Informe links HTTPS das fotos, um por linha.');
 const t=(tag,value,attrs='')=>'<'+tag+attrs+'>'+xml(value)+'</'+tag+'>';
 const contact=t('Name',v.agent)+t('Email',v.email)+t('Telephone',v.phone);
 return '<?xml version="1.0" encoding="UTF-8"?>\n<ListingDataFeed xmlns="http://www.vivareal.com/schemas/1.0/VRSync" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.vivareal.com/schemas/1.0/VRSync http://xml.vivareal.com/vrsync.xsd"><Header>'+
 t('Provider','Imobri')+t('Email',v.email)+t('ContactName',v.agent)+t('PublishDate',new Date().toISOString().slice(0,19))+t('Telephone',v.phone)+'</Header><Listings><Listing>'+
 t('ListingID',p.id)+t('Title',v.title)+t('TransactionType',sale?'For Sale':'For Rent')+t('PublicationType','STANDARD')+'<Media>'+
 images.map((url,i)=>t('Item',url,' medium="image"'+(!i?' primary="true"':''))).join('')+'</Media><Details>'+
 t('UsageType',type.split(' ')[0])+t('PropertyType',type)+t('Description',v.description)+
 (sale?t('ListPrice',p.price,' currency="BRL"'):t('RentalPrice',p.price,' currency="BRL" period="Monthly"'))+
 t(['Terreno','Galpão','Sítio'].includes(v.kind)?'LotArea':'LivingArea',v.area,' unit="square metres"')+t('Bedrooms',v.beds)+t('Bathrooms',v.baths)+t('Garage',v.parking,' type="Parking Space"')+
 '</Details><Location displayAddress="Neighborhood">'+t('Country','Brasil',' abbreviation="BR"')+t('State',states[city.uf],' abbreviation="'+xml(city.uf)+'"')+t('City',city.name)+t('Neighborhood',district.name)+t('Address',v.street)+t('StreetNumber',v.number)+t('PostalCode',v.zip)+'</Location><ContactInfo>'+contact+'</ContactInfo></Listing></Listings></ListingDataFeed>';
}
function open(){
 const d=document.getElementById('dialog'), available=S.properties.filter(p=>p.status==='Disponível');
 const f=document.createElement('form');f.className='portalForm';d.replaceChildren(f);
 f.innerHTML='<div class="newsHead"><h2>Preparar anúncio</h2><button type="button">Fechar</button></div><p>OLX · ZAP Imóveis · Viva Real</p><p>Gere um XML de teste por imóvel. O arquivo inclui endereço completo e contato comercial. Não substitua um catálogo ativo por este arquivo individual.</p>';
 f.querySelector('button').onclick=()=>d.close();
 if(!available.length){f.insertAdjacentHTML('beforeend','<p>Cadastre um imóvel disponível para preparar um anúncio.</p>');d.showModal();return}
 f.insertAdjacentHTML('beforeend','<label>Imóvel disponível<select name="property"></select></label><p class="summary"></p><div class="portalFields"></div><p role="alert"></p><button class="primary">Baixar XML de teste</button><p>Os campos extras valem apenas para esta exportação. Nenhum anúncio será enviado.</p>');
 const select=f.elements.property;
 available.forEach(p=>select.add(new Option(p.name+' · '+p.purpose,p.id)));
 const field=(name,label,opts='')=>'<label>'+label+'<input required name="'+name+'" '+opts+'></label>';
 const group=f.querySelector('.portalFields');
 function fill(){
  const p=available[select.selectedIndex],c=S.cities.find(x=>x.id===p.cityId),b=S.districts.find(x=>x.id===p.districtId);
  f.querySelector('.summary').textContent=[b.name,c.name,c.uf,money(p.price)].join(' · ');
  group.innerHTML='<label>Tipo no portal<select required name="kind"><option value="">Selecione</option></select></label>'+field('title','Título público','maxlength="100"')+'<label>Descrição pública<textarea required name="description" minlength="50" rows="4"></textarea></label><label>Fotos públicas · um link HTTPS por linha<textarea required name="photos" rows="3"></textarea></label>'+
  field('street','Logradouro')+field('number','Número')+field('zip','CEP','pattern="[0-9]{5}-?[0-9]{3}"')+
  field('area','Área (m²) · total para terreno, galpão e sítio, útil para os demais','type="number" min="1"')+['beds','baths','parking'].map((k,i)=>field(k,['Quartos','Banheiros','Vagas'][i],'type="number" min="0"')).join('')+
  '<h3>Contato comercial</h3>'+field('agent','Corretor ou imobiliária')+field('email','E-mail','type="email"')+field('phone','Telefone com DDD','type="tel"');
  for(const k of Object.keys(types))f.elements.kind.add(new Option(k==='Terreno'?'Terreno residencial':k,k));
  f.elements.kind.value=types[p.type]?p.type:'';
  f.elements.title.value=p.name;
  const [street,num]=p.address.split(',');f.elements.street.value=street;f.elements.number.value=num?.trim()||'';
  f.querySelector('[role=alert]').textContent='';
  f.onsubmit=e=>{
   e.preventDefault();
   try{
    const v=Object.fromEntries([...new FormData(f)].map(([k,x])=>[k,x.trim()]));
    if(Object.values(v).some(x=>!x))throw Error('Preencha todos os campos.');
    const data=generate(p,c,b,v);
    const a=document.createElement('a');a.download='imovia-'+p.id+'.xml';a.href=URL.createObjectURL(new Blob([data],{type:'application/xml'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
   }catch(err){f.querySelector('[role=alert]').textContent=err.message}
  };
 }
 select.onchange=fill;fill();d.showModal();
}
document.addEventListener('click',e=>{if(e.target.id==='portais')open()});
return {generate};
})();
