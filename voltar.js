(function(){
 var DEST={
  'avaliar.html':'/', 'avaliar':'/', 'anuncie-gratis.html':'/', 'anuncie-gratis':'/',
  'imovel.html':'/', 'login.html':'/', 'cliente.html':'/',
  'cadastro.html':'/meus-imoveis.html', 'meus-imoveis.html':'/painel',
  'alugueis.html':'/painel', 'avaliacoes.html':'/painel', 'usuarios.html':'/painel', 'mensagens.html':'/painel',
  'visitas.html':'/painel',
  'perfil.html':'/painel', 'painel.html':'/'
 };
 function page(){var p=location.pathname.split('/').filter(Boolean).pop()||'';return p;}
 function destination(){return DEST[page()]||null;}
 function go(){
  var dest=destination();
  var ref=''; try{ref=document.referrer?new URL(document.referrer):null;}catch(e){}
  if(history.length>1 && ref && ref.origin===location.origin && ref.pathname!==location.pathname){history.back();return;}
  if(dest) location.href=dest;
 }
 function mount(){
  if(!destination()||document.querySelector('.imobriVoltar'))return;
  var b=document.createElement('button');b.type='button';b.className='imobriVoltar';b.setAttribute('aria-label','Voltar');
  b.innerHTML='<span aria-hidden="true" class="imobriVoltarSeta">‹</span> Voltar';
  b.onclick=go;
  var bar=document.querySelector('.top .bar, header .bar');
  var brand=bar?bar.querySelector('.brand'):null;
  if(bar&&brand){brand.insertAdjacentElement('afterend',b);}
  else if(bar){bar.insertBefore(b,bar.firstChild);}
  else{var main=document.querySelector('main');if(main)main.insertBefore(b,main.firstChild);else document.body.insertBefore(b,document.body.firstChild);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 window.ImobriVoltar={destination:destination,go:go,DEST:DEST};
})();
