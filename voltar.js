(function(){
 var DEST={
  'avaliar.html':'/', 'avaliar':'/', 'anuncie-gratis.html':'/', 'anuncie-gratis':'/',
  'imovel.html':'/', 'login.html':'/', 'cliente.html':'/',
  'cadastro.html':'/meus-imoveis.html', 'meus-imoveis.html':'/painel',
  'alugueis.html':'/painel', 'avaliacoes.html':'/painel', 'usuarios.html':'/painel', 'mensagens.html':'/painel',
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
  var style=document.createElement('style');
  style.textContent='.imobriVoltar{position:fixed;top:calc(12px + env(safe-area-inset-top));left:12px;z-index:9998;display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:10px 18px 10px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.65);background:rgba(255,255,255,.72);backdrop-filter:blur(20px) saturate(1.4);-webkit-backdrop-filter:blur(20px) saturate(1.4);box-shadow:0 12px 32px rgba(0,44,34,.22);color:#005540;font:800 16px Manrope,system-ui,sans-serif;cursor:pointer}.imobriVoltar:active{transform:scale(.97)}body{padding-top:0}@media(max-width:900px){.imobriVoltar{min-width:96px}}';
  document.head.appendChild(style);
  var b=document.createElement('button');b.type='button';b.className='imobriVoltar';b.setAttribute('aria-label','Voltar');
  b.innerHTML='<span aria-hidden="true" style="font-size:22px;line-height:1">‹</span> Voltar';
  b.onclick=go;document.body.appendChild(b);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 window.ImobriVoltar={destination:destination,go:go,DEST:DEST};
})();
