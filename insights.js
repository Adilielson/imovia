const insights=(()=>{
 const stock=['casa','apartamento','residencia','sala'];
 const sum=(list)=>list.reduce((a,p)=>a+Number(p.price||0),0);
 function analyze(){
  const ps=S.properties, rented=ps.filter(p=>p.status==='Locado'), available=ps.filter(p=>p.status==='Disponível');
  const rentTotal=sum(rented.filter(p=>p.purpose==='Locação'));
  const saleTotal=sum(available.filter(p=>p.purpose==='Venda'));
  const rentStock=ps.filter(p=>p.purpose==='Locação'&&p.status!=='Vendido');
  const occupancy=rentStock.length?Math.round(rented.filter(p=>p.purpose==='Locação').length/rentStock.length*100):0;
  const alerts=[];
  for(const p of available){
   if(stock.includes(p.img)||!p.img)alerts.push({p,text:'sem foto real cadastrada',action:'Adicionar fotos'});
  }
  for(const p of rented){
   if(!p.tenantId)alerts.push({p,text:'locado sem inquilino vinculado',action:'Vincular inquilino'});
   if(!Number(p.dueDay))alerts.push({p,text:'locado sem dia de vencimento',action:'Definir vencimento'});
  }
  const ownersNoPhone=S.owners.filter(o=>!String(o.phone||'').trim()).length;
  const next=typeof upcoming==='function'?upcoming().filter(({date})=>(date-new Date())/86400000<=7).length:0;
  return {rentTotal,saleTotal,occupancy,alerts,ownersNoPhone,next,available:available.length};
 }
 function mount(){
  const root=document.getElementById('insights'); if(!root||!window.S)return;
  const a=analyze();
  const metric=(label,value,sub)=>'<div class="insightMetric"><span>'+label+'</span><strong>'+value+'</strong><small>'+sub+'</small></div>';
  let html='<div class="insightHead"><div><h2>Inteligência da carteira</h2><p>Leitura automática dos seus dados, com a próxima ação.</p></div>'+(a.available?'<button id="portais" class="insightCta" type="button">Preparar anúncios</button>':'')+'</div>';
  html+='<div class="insightGrid">'
   +metric('Receita de locação',money(a.rentTotal),'por mês, imóveis locados')
   +metric('Carteira à venda',money(a.saleTotal),a.available+' imóvel(is) disponível(is)')
   +metric('Ocupação',a.occupancy+'%','dos imóveis de locação')
   +metric('Vencimentos',String(a.next),'nos próximos 7 dias')
   +'</div>';
  const items=a.alerts.slice(0,5).map(({p,text,action})=>'<button class="insightAlert" data-property="'+esc(p.id)+'"><span><b>'+esc(p.name)+'</b><small>'+esc(text)+'</small></span><strong>'+esc(action)+'</strong></button>');
  if(a.ownersNoPhone)items.push('<a class="insightAlert" href="#cadastros"><span><b>'+a.ownersNoPhone+' proprietário(s) sem telefone</b><small>sem contato rápido, a negociação trava</small></span><strong>Completar cadastro</strong></a>');
  html+=items.length?'<div class="insightAlerts"><h3>Próximas ações</h3>'+items.join('')+'</div>':'<p class="insightOk">Carteira em ordem. Nenhuma pendência automática encontrada.</p>';
  root.innerHTML=html;
 }
 return {mount,analyze};
})();
window.insights=insights;
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost')){
 window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
