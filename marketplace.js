
// Imobri x Facebook Marketplace: pacote factual + fila aprovada pelo dono.
// O site nao chama o conector do Muse. Muse executa a fila na conta
// conectada do corretor, com cartao de aprovacao por anuncio.
(function(global){
'use strict';
var API='https://imovia-api.adilielson.workers.dev';
var COORDS={'são mateus':{lat:-18.7197,lng:-39.8587}};
function norm(s){return String(s||'').toLowerCase();}
function titulo(p){var t=String(p.title||'Imóvel').trim();return t.length>100?t.slice(0,97).trim()+'...':t;}
function preco(p){return Math.round(Number(p.price||0));}
function descricao(p){
 var linhas=[];
 linhas.push((p.purpose==='Locação'?'Para alugar':'À venda')+' · '+(p.type||'Imóvel')+' · '+(p.district||'')+', '+(p.city||'')+'/'+(p.uf||'ES'));
 var det=[];
 if(p.beds)det.push(p.beds+(p.beds==1?' quarto':' quartos'));
 if(p.baths)det.push(p.baths+(p.baths==1?' banheiro':' banheiros'));
 if(p.parking)det.push(p.parking+(p.parking==1?' vaga':' vagas'));
 var area=p.area||p.area_total; if(area)det.push(area+' m²');
 if(det.length)linhas.push(det.join(' · '));
 if(p.features)linhas.push(String(p.features));
 if(p.description)linhas.push(String(p.description).trim());
 if(p.purpose==='Locação'&&p.guarantees)linhas.push('Garantia: '+p.guarantees);
 if(p.purpose==='Venda'&&p.payment_terms)linhas.push('Pagamento: '+p.payment_terms);
 linhas.push('Corretor responsável: '+(p.agent||'Adilielson Batista')+' · '+(p.agent_creci||'CRECI-ES 17956-F'));
 linhas.push('Detalhes e fotos: '+(p.url||('https://imobri.com.br'+(p.path||''))));
 linhas.push('Contato direto com o corretor anunciante. O Imobri é portal de anúncios e não intermedia a negociação.');
 return linhas.join('\n\n').slice(0,5000);
}
function pacote(p,fotos){
 var c=COORDS[norm(p.city)]||COORDS['são mateus'];
 var lista=(fotos&&fotos.length?fotos:(p.cover_photo?[p.cover_photo]:[])).map(function(f){return String(f).startsWith('http')?f:API+f;});
 return {property_id:p.id,agent_id:p.agent_id,category:'housing',title:titulo(p),price_brl:preco(p),
  currency:'BRL',description:descricao(p),photos:lista,condition:'used_good',
  latitude:c.lat,longitude:c.lng,location_label:(p.district?p.district+', ':'')+(p.city||'São Mateus')+'/'+(p.uf||'ES'),
  exact_address:p.show_address?(p.address||null):null,purpose:p.purpose,status_imobri:p.status,
  imobri_url:p.url||('https://imobri.com.br'+(p.path||'')),agent:p.agent,creci:p.agent_creci};
}
var ESTADOS={'nao_publicado':'Não publicado',rascunho:'Rascunho',em_revisao:'Em revisão',ativo:'Ativo',vendido:'Vendido',alugado:'Alugado',removido:'Removido',pausado:'Pausado',erro:'Erro'};
function estadoLabel(s){return ESTADOS[s]||'Não publicado';}
function acaoSugerida(p,listing){
 if(!listing||listing.status==='removido'||listing.status==='nao_publicado')return p.status==='Disponível'?'publicar':null;
 if(p.status==='Vendido')return 'marcar_vendido';
 if(p.status==='Alugado')return 'marcar_alugado';
 if(p.status==='Pausado'||p.status==='Excluído')return 'remover';
 return 'atualizar';
}
function podePreparar(user){return user&&['administrador','corretor','secretaria'].includes(user.role);}
function podeAprovar(user,p){return user&&(user.role==='administrador'||(user.role==='corretor'&&Number(user.agent_id)===Number(p.agent_id)));}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
async function abrir(p,user){
 var listing=p.marketplace||null;
 var pack=pacote(p,p.photos);
 var dlg=document.createElement('div');
 dlg.setAttribute('role','dialog');dlg.style.cssText='position:fixed;inset:0;background:rgba(0,40,30,.55);z-index:9999;display:grid;place-items:end center;padding:12px';
 dlg.innerHTML='<div style="background:#fff;border-radius:24px;max-width:560px;width:100%;max-height:88vh;overflow:auto;padding:20px;font-family:Manrope,system-ui">'
 +'<h2 style="margin:0 0 4px">Facebook Marketplace</h2>'
 +'<p style="color:#456">Estado: <strong>'+esc(estadoLabel(listing&&listing.status))+'</strong>'
 +(listing&&listing.url?' · <a href="'+esc(listing.url)+'" target="_blank" rel="noopener">ver anúncio</a>':'')+'</p>'
 +'<p><strong>'+esc(pack.title)+'</strong><br>'+pack.price_brl.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0})+(p.purpose==='Locação'?' / mês':'')+' · '+esc(pack.location_label)+' · '+pack.photos.length+' foto(s)</p>'
 +'<pre style="white-space:pre-wrap;background:#f2f7f4;border-radius:16px;padding:12px;font:inherit;font-size:14px">'+esc(pack.description)+'</pre>'
 +'<p style="color:#456;font-size:14px">Publicação passa por revisão do Facebook e pede sua aprovação em cartão, anúncio por anúncio. Nada é publicado automaticamente sem você aprovar.</p>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
 +(podePreparar(user)?'<button data-mp="fila" style="background:#005540;color:#fff;border:0;border-radius:999px;padding:12px 18px;font-weight:800">Enviar para fila de publicação</button>':'')
 +'<button data-mp="copiar" style="border:2px solid #005540;background:#fff;color:#005540;border-radius:999px;padding:10px 16px;font-weight:800">Copiar texto do anúncio</button>'
 +'<button data-mp="fechar" style="border:0;background:#eef3f0;border-radius:999px;padding:12px 16px;font-weight:800">Fechar</button></div>'
 +'<p data-mp-msg style="font-weight:700"></p></div>';
 document.body.appendChild(dlg);
 dlg.addEventListener('click',async function(e){
  var b=e.target.closest('[data-mp]');if(!b){if(e.target===dlg)dlg.remove();return;}
  var msg=dlg.querySelector('[data-mp-msg]');
  if(b.dataset.mp==='fechar')dlg.remove();
  if(b.dataset.mp==='copiar'){await navigator.clipboard.writeText(pack.title+'\n\n'+pack.description);msg.textContent='Texto copiado. Fotos estão na galeria do imóvel.';}
  if(b.dataset.mp==='fila'){
   b.disabled=true;
   try{
    var r=await global.ImoviaAuth.fetch('/marketplace/'+p.id+'/queue',{method:'POST',body:JSON.stringify({action:acaoSugerida(p,listing)||'publicar',package:pack})});
    var d=await r.json().catch(function(){return{};});
    if(!r.ok)throw new Error(d.error||'Não foi possível enfileirar.');
    msg.textContent=d.duplicado?'Já existe pedido pendente deste imóvel. Sem duplicar.':'Na fila. O Muse publica na sua conta conectada e você aprova o cartão do anúncio.';
   }catch(err){msg.textContent=err.message;b.disabled=false;}
  }
 });
}
var api={pacote:pacote,descricao:descricao,titulo:titulo,estadoLabel:estadoLabel,acaoSugerida:acaoSugerida,podePreparar:podePreparar,podeAprovar:podeAprovar,abrir:abrir,ESTADOS:ESTADOS};
global.ImobriMarketplace=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
