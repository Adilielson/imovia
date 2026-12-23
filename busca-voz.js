/* Busca por voz do Imobri. Pílula com microfone e tela cheia Fale agora.
   Sem custo novo: reconhecimento de voz do navegador, entendimento local,
   nenhum áudio gravado ou enviado. Negociação é direto com o anunciante. */
(function (global) {
  'use strict';
  var API = 'https://imovia-api.adilielson.workers.dev';

  /* ---------- entendimento local da frase ---------- */
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s.,]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var NUM = { um:1, uma:1, dois:2, duas:2, tres:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10,
    onze:11, doze:12, treze:13, quatorze:14, catorze:14, quinze:15, dezesseis:16, dezessete:17, dezoito:18,
    dezenove:19, vinte:20, trinta:30, quarenta:40, cinquenta:50, sessenta:60, setenta:70, oitenta:80, noventa:90,
    cem:100, cento:100, duzentos:200, duzentas:200, trezentos:300, trezentas:300, quatrocentos:400,
    quinhentos:500, quinhentas:500, seiscentos:600, setecentos:700, oitocentos:800, novecentos:900 };
  function wordsToNumber(text) {
    var tokens = text.split(' '), out = [], i = 0;
    while (i < tokens.length) {
      if (NUM[tokens[i]] !== undefined || tokens[i] === 'mil' || tokens[i] === 'milhao' || tokens[i] === 'milhoes') {
        var total = 0, current = 0, used = false;
        while (i < tokens.length) {
          var t = tokens[i];
          if (t === 'e') { i++; continue; }
          if (NUM[t] !== undefined) { current += NUM[t]; used = true; i++; continue; }
          if (t === 'mil') { total += (current || 1) * 1000; current = 0; used = true; i++; continue; }
          if (t === 'milhao' || t === 'milhoes') { total += (current || 1) * 1000000; current = 0; used = true; i++; continue; }
          break;
        }
        if (used) out.push(String(total + current)); else out.push(tokens[i++]);
      } else { out.push(tokens[i]); i++; }
    }
    return out.join(' ');
  }
  var TYPES = [
    ['kitnet', /\b(kitnet|kit net|quitinete|loft)\b/], ['apartamento', /\b(apartamento|apto|ape)\b/],
    ['casa', /\b(casa|sobrado)\b/], ['terreno', /\b(terreno|lote)\b/],
    ['comercial', /\b(sala comercial|loja|galpao|ponto comercial|comercial)\b/],
    ['cobertura', /\bcobertura\b/], ['rural', /\b(sitio|chacara|fazenda)\b/]
  ];
  function parseQuery(raw, places) {
    var text = wordsToNumber(norm(raw));
    var q = { raw: String(raw || ''), purpose: null, type: null, city: null, district: null,
      beds: null, baths: null, parking: null, priceMax: null, priceMin: null,
      furnished: false, pet: false, keywords: [] };
    if (/\b(alugar|aluguel|locacao|alugando|arrendar)\b/.test(text)) q.purpose = 'Locação';
    else if (/\b(comprar|compra|venda|vender|comprando)\b/.test(text)) q.purpose = 'Venda';
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i][1].test(text)) { q.type = TYPES[i][0]; break; }
    function numBefore(re) { var m = text.match(re); return m ? parseInt(m[1], 10) : null; }
    q.beds = numBefore(/(\d+)\s*(quartos|quarto|dormitorios|dormitorio)/);
    q.baths = numBefore(/(\d+)\s*(banheiros|banheiro)/);
    q.parking = numBefore(/(\d+)\s*(vagas|vaga|garagens|garagem)/);
    if (/\b(mobiliado|mobiliada|mobilia)\b/.test(text)) q.furnished = true;
    if (/\b(pet|cachorro|gato|animais|animal)\b/.test(text)) q.pet = true;
    var money = function (s) { return parseInt(String(s).replace(/[.,]/g, ''), 10); };
    var m;
    if ((m = text.match(/entre\s+([\d.,]+)\s+e\s+([\d.,]+)/))) { q.priceMin = money(m[1]); q.priceMax = money(m[2]); }
    else {
      if ((m = text.match(/(?:ate|no maximo|maximo|abaixo de|menos de)\s+(?:r\$\s*)?([\d.,]+)/))) q.priceMax = money(m[1]);
      if ((m = text.match(/(?:a partir de|acima de|mais de|minimo de)\s+(?:r\$\s*)?([\d.,]+)/))) q.priceMin = money(m[1]);
      if (!q.priceMax && !q.priceMin && (m = text.match(/(?:por|de)\s+(?:r\$\s*)?([\d.,]{4,})/))) q.priceMax = money(m[1]);
    }
    (places || []).forEach(function (p) {
      var n = norm(p.name);
      if (n && text.indexOf(n) !== -1) { if (p.kind === 'city') q.city = p.name; else q.district = p.name; }
    });
    var stop = 'quero procuro buscando busca encontrar imovel imoveis para pra de do da em no na com sem ate por favor um uma uns umas que tenha tenha ser seja perto'.split(' ');
    q.keywords = text.split(' ').filter(function (w) {
      return w.length > 3 && stop.indexOf(w) === -1 && !/^\d+$/.test(w) &&
        !/^(alugar|aluguel|locacao|comprar|compra|venda|quartos|quarto|banheiros|vagas|garagem|mobiliado|mobiliada|casa|apartamento|kitnet|terreno)$/.test(w) &&
        norm(q.city || '') !== w && norm(q.district || '') !== w;
    }).slice(0, 6);
    return q;
  }
  function chipsOf(q) {
    var chips = [];
    var brl = function (v) { return 'R$ ' + Number(v).toLocaleString('pt-BR'); };
    if (q.purpose) chips.push({ key: 'purpose', label: q.purpose === 'Locação' ? 'Alugar' : 'Comprar' });
    if (q.type) chips.push({ key: 'type', label: q.type });
    if (q.city) chips.push({ key: 'city', label: q.city });
    if (q.district) chips.push({ key: 'district', label: q.district });
    if (q.beds) chips.push({ key: 'beds', label: q.beds + (q.beds==1?' quarto':' quartos') });
    if (q.baths) chips.push({ key: 'baths', label: q.baths + ' banheiros' });
    if (q.parking) chips.push({ key: 'parking', label: q.parking + ' vagas' });
    if (q.priceMax) chips.push({ key: 'priceMax', label: 'até ' + brl(q.priceMax) });
    if (q.priceMin) chips.push({ key: 'priceMin', label: 'a partir de ' + brl(q.priceMin) });
    if (q.furnished) chips.push({ key: 'furnished', label: 'mobiliado' });
    if (q.pet) chips.push({ key: 'pet', label: 'aceita pet' });
    return chips;
  }
  function matches(p, q) {
    if (q.purpose && norm(p.purpose) !== norm(q.purpose)) return false;
    if (q.type && norm(p.type + ' ' + (p.subtype || '')).indexOf(q.type) === -1) return false;
    if (q.city && norm(p.city) !== norm(q.city)) return false;
    if (q.district && norm(p.district) !== norm(q.district)) return false;
    if (q.beds && Number(p.beds || 0) < q.beds) return false;
    if (q.baths && Number(p.baths || 0) < q.baths) return false;
    if (q.parking && Number(p.parking || 0) < q.parking) return false;
    var price = Number(p.price || 0);
    if (q.priceMax && price > q.priceMax) return false;
    if (q.priceMin && price < q.priceMin) return false;
    var hay = norm([p.title, p.description, p.features, p.type, p.subtype, p.district, p.city].join(' '));
    if (q.furnished && hay.indexOf('mobiliad') === -1) return false;
    if (q.pet && !/(pet|animais|cachorro|gato)/.test(hay)) return false;
    return true;
  }
  function searchListings(listings, q) {
    var found = (listings || []).filter(function (p) { return matches(p, q); });
    if (q.keywords && q.keywords.length) {
      found.sort(function (a, b) {
        var score = function (p) {
          var hay = norm([p.title, p.description, p.features].join(' '));
          return q.keywords.filter(function (k) { return hay.indexOf(k) !== -1; }).length;
        };
        return score(b) - score(a);
      });
    }
    return found;
  }

  var MASCOT_PHRASES = ['Toque no microfone e fale', 'Quero uma casa de 2 quartos com suíte', 'Fala do seu jeito que eu busco', 'Alugar até mil e quinhentos? Fala aí'];
  var core = { norm: norm, parseQuery: parseQuery, chipsOf: chipsOf, matches: matches, searchListings: searchListings, MASCOT_PHRASES: MASCOT_PHRASES };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
  global.ImobriBuscaVoz = core;
  if (typeof document === 'undefined') return;

  /* ---------- pílula de busca e tela Fale agora ---------- */
  var MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/></svg>';
  var SPARK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8Z"/><path d="M19 15l.9 3.1L23 19l-3.1.9L19 23l-.9-3.1L15 19l3.1-.9Z"/></svg>';
  var css = [
    '.vozPill{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.94);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.7);border-radius:999px;padding:8px 8px 8px 22px;box-shadow:0 22px 50px rgba(0,44,34,.35);max-width:760px;margin:0 auto;font-family:Manrope,system-ui,sans-serif}',
    '.vozPill .vozSpark{flex:0 0 auto;width:24px;height:24px;color:#005540}',
    '.vozInput{flex:1;min-width:0;border:0;background:transparent;font:500 18px Manrope,system-ui,sans-serif;color:#123;padding:14px 6px;outline:none}',
    '.vozInput::placeholder{color:#5a7268}',
    '.vozMic{flex:0 0 auto;width:54px;height:54px;border-radius:50%;border:0;background:#A3D600;color:#003a2c;cursor:pointer;display:grid;place-items:center;box-shadow:0 10px 24px rgba(163,214,0,.45)}',
    '.vozMic svg{width:26px;height:26px}',
    '.vozGo{flex:0 0 auto;border:0;border-radius:999px;background:#005540;color:#fff;padding:16px 24px;font:700 16px Manrope,sans-serif;cursor:pointer}',
    '@media(max-width:560px){.vozInput{font-size:16px;padding:12px 2px}.vozGo{padding:14px 16px}.vozMic{width:50px;height:50px}}',
    '.vozHint{max-width:760px;margin:12px auto 0;text-align:center;color:rgba(255,255,255,.92);font:500 14px Manrope,sans-serif;text-shadow:0 1px 8px rgba(0,44,34,.6)}',
    '.vozSug{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;max-width:760px;margin:12px auto 0;font-family:Manrope,sans-serif}',
    '.vozSug button{background:rgba(0,58,44,.55);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:999px;padding:9px 16px;font:600 13px Manrope,sans-serif;cursor:pointer}',
    '.vozResults{max-width:760px;margin:22px auto 0;background:rgba(255,255,255,.97);border-radius:28px;padding:20px;box-shadow:0 28px 70px rgba(0,44,34,.35);font-family:Manrope,system-ui,sans-serif;color:#123;text-align:left}',
    '.vozResults h2{margin:0 0 6px;font-size:21px;color:#005540}',
    '.vozMsg{font-size:15px;line-height:1.5;margin:0 0 12px;color:#345}',
    '.vozChips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}',
    '.vozChip{background:#005540;color:#fff;border:0;border-radius:999px;padding:8px 13px;font:600 13px Manrope,sans-serif;cursor:pointer}',
    '.vozChip b{color:#A3D600;margin-left:6px}',
    '.vozOpts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
    '.vozOpt{background:#fff;border:2px solid #005540;color:#005540;border-radius:999px;padding:10px 18px;font:700 14px Manrope,sans-serif;cursor:pointer;text-decoration:none}',
    '.vozCard{display:flex;gap:14px;border:1px solid rgba(0,85,64,.16);border-radius:20px;padding:10px;margin:0 0 10px;background:#fff}',
    '.vozCard img{width:118px;height:100px;object-fit:cover;border-radius:14px;background:#dcebe2;flex:0 0 auto}',
    '.vozCard h3{margin:0 0 4px;font-size:16px;line-height:1.3}.vozCard p{margin:0;font-size:13px;color:#456}',
    '.vozPrice{font-weight:800;color:#005540;font-size:18px}',
    '.vozActions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}',
    '.vozActions a{border-radius:999px;padding:9px 15px;font:700 13px Manrope,sans-serif;text-decoration:none}',
    '.vozOpen{background:#A3D600;color:#003a2c}.vozWhats{background:#005540;color:#fff}',
    '@media(max-width:480px){.vozCard img{width:92px;height:92px}}',
    '.vozBar{max-width:1100px;margin:14px auto 0;padding:0 16px}',
    '.vozBar .vozPill{box-shadow:0 14px 34px rgba(0,44,34,.18);border-color:rgba(0,85,64,.18)}',
    '.vozBar .vozResults{margin-bottom:8px}',
    '.faleAgora{position:fixed;inset:0;z-index:120;background:radial-gradient(120% 90% at 50% 0%,#00664d 0%,#005540 45%,#002e23 100%);color:#fff;font-family:Manrope,system-ui,sans-serif;display:flex;flex-direction:column;padding:calc(20px + env(safe-area-inset-top)) 28px calc(28px + env(safe-area-inset-bottom))}',
    '.faleTop{display:flex;align-items:center;justify-content:space-between}',
    '.faleBrand{font:800 18px Manrope,sans-serif;letter-spacing:.02em}.faleBrand span{color:#A3D600}',
    '.faleClose{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);color:#fff;width:48px;height:48px;border-radius:50%;font-size:24px;cursor:pointer}',
    '.faleTitle{font-size:clamp(38px,9vw,56px);font-weight:600;margin:9vh 0 0;letter-spacing:-.01em}',
    '.faleTranscript{font-size:clamp(24px,6vw,34px);line-height:1.35;font-weight:500;margin:22px 0 0;min-height:1.35em;color:#eafff2;word-break:break-word}',
    '.faleTranscript .interim{opacity:.55}',
    '.faleExample{margin-top:16px;font-size:16px;color:rgba(255,255,255,.75);line-height:1.5}',
    '.faleDots{margin-top:auto;display:flex;gap:14px;justify-content:center;padding-bottom:9vh}',
    '.faleDots i{width:16px;height:16px;border-radius:50%;animation:faleBounce 1.15s infinite ease-in-out}',
    '.faleDots i:nth-child(1){background:#A3D600}.faleDots i:nth-child(2){background:#fff;animation-delay:.14s}',
    '.faleDots i:nth-child(3){background:#57c98a;animation-delay:.28s}.faleDots i:nth-child(4){background:#A3D600;animation-delay:.42s;opacity:.75}',
    '@keyframes faleBounce{0%,100%{transform:translateY(0) scale(1)}35%{transform:translateY(-16px) scale(1.12)}}',
    '.faleFoot{text-align:center;font-size:13px;color:rgba(255,255,255,.7);line-height:1.5}',
    '.faleType{display:flex;gap:10px;margin-top:26px}',
    '.faleType input{flex:1;min-width:0;border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.12);color:#fff;border-radius:999px;padding:16px 20px;font:500 17px Manrope,sans-serif;outline:none}',
    '.faleType input::placeholder{color:rgba(255,255,255,.65)}',
    '.faleType button{border:0;border-radius:999px;background:#A3D600;color:#003a2c;padding:16px 24px;font:800 16px Manrope,sans-serif;cursor:pointer}',
    '.vozMascot{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:90;display:flex;align-items:flex-end;gap:8px;font-family:Manrope,system-ui,sans-serif;animation:mascotIn .6s ease both}',
    '.vozMascot[hidden]{display:none}',
    '.vozMascotBtn{position:relative;border:0;background:transparent;padding:0;cursor:pointer;width:104px;flex:0 0 auto;filter:drop-shadow(0 16px 22px rgba(0,44,34,.35))}',
    '.vozMascotBtn img{width:104px;height:auto;display:block;animation:mascotFloat 3.2s ease-in-out infinite;transform-origin:50% 90%}',
    '.vozMascotBtn:active img{animation:mascotJump .45s ease}',
    '.vozMascotRing{position:absolute;right:6px;bottom:8px;width:34px;height:34px;border-radius:50%;background:#A3D600;color:#003a2c;display:grid;place-items:center;box-shadow:0 8px 20px rgba(163,214,0,.5);animation:mascotPulse 2.2s ease-in-out infinite}',
    '.vozMascotRing svg{width:18px;height:18px}',
    '.vozBubble{position:relative;max-width:190px;background:rgba(255,255,255,.94);backdrop-filter:blur(14px);border:1px solid rgba(0,85,64,.18);border-radius:20px 20px 6px 20px;padding:12px 14px;box-shadow:0 18px 40px rgba(0,44,34,.28);color:#005540;font:700 14px/1.35 Manrope,sans-serif;cursor:pointer;text-align:left;animation:bubbleIn .45s ease both;margin-bottom:54px}',
    '.vozBubble small{display:block;margin-top:5px;color:#5a7268;font:600 11px Manrope,sans-serif}',
    '.vozMascotClose{position:absolute;top:-10px;right:96px;width:28px;height:28px;border-radius:50%;border:1px solid rgba(0,85,64,.2);background:#fff;color:#005540;font-size:16px;line-height:1;cursor:pointer;box-shadow:0 6px 16px rgba(0,44,34,.25);z-index:2}',
    '@keyframes mascotFloat{0%,100%{transform:translateY(0) rotate(-1.2deg)}50%{transform:translateY(-9px) rotate(1.2deg)}}',
    '@keyframes mascotPulse{0%,100%{box-shadow:0 0 0 0 rgba(163,214,0,.55)}50%{box-shadow:0 0 0 12px rgba(163,214,0,0)}}',
    '@keyframes mascotJump{0%{transform:translateY(0)}40%{transform:translateY(-16px) scale(1.04)}100%{transform:translateY(0)}}',
    '@keyframes bubbleIn{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}',
    '@keyframes mascotIn{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}',
    'body.vozOpen .vozMascot{display:none}',
    '@media(max-width:560px){.vozMascot{right:10px;bottom:calc(10px + env(safe-area-inset-bottom))}.vozMascotBtn,.vozMascotBtn img{width:84px}.vozBubble{max-width:158px;font-size:13px;margin-bottom:44px}.vozMascotClose{right:78px}}',
    '@media(prefers-reduced-motion:reduce){.vozMascot,.vozMascotBtn img,.vozMascotRing,.vozBubble{animation:none!important}}',
  ].join('');

  var listings = null, places = [], current = null, recognition = null, overlay = null, lastInput = null, lastResults = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function brl(v) { return 'R$ ' + Number(v || 0).toLocaleString('pt-BR'); }
  function loadListings() {
    if (listings) return Promise.resolve(listings);
    return fetch(API + '/public/properties').then(function (r) { return r.json(); }).then(function (rows) {
      listings = Array.isArray(rows) ? rows : [];
      var seen = {};
      listings.forEach(function (p) {
        [['city', p.city], ['district', p.district]].forEach(function (pair) {
          var k = pair[0] + norm(pair[1]);
          if (pair[1] && !seen[k]) { seen[k] = 1; places.push({ kind: pair[0], name: pair[1] }); }
        });
      });
      return listings;
    }).catch(function () { listings = []; return listings; });
  }

  function pillHTML() {
    return '<form class="vozPill" role="search" aria-label="Buscar imóveis falando ou digitando">' +
      '<span class="vozSpark">' + SPARK + '</span>' +
      '<input class="vozInput" type="text" placeholder="Fale ou digite o que você procura" aria-label="Fale ou digite o que você procura" autocomplete="off">' +
      '<button class="vozMic" type="button" aria-label="Buscar por voz">' + MIC + '</button>' +
      '<button class="vozGo" type="submit">Buscar</button></form>';
  }
  function build() {
    if (document.querySelector('.vozPill')) return;
    var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    var hero = document.querySelector('.heroInner');
    var host;
    if (hero) {
      host = document.createElement('div');
      host.innerHTML = pillHTML() +
        '<p class="vozHint">Toque no microfone e fala do seu jeito, sem filtro complicado. A negociação é direto com o anunciante.</p>' +
        '<div class="vozSug">' +
        ['Alugar até R$ 1.500', 'Casa para comprar com 3 quartos', 'Kitnet mobiliada para alugar'].map(function (s) {
          return '<button type="button" data-sug="' + esc(s) + '">' + esc(s) + '</button>';
        }).join('') + '</div><div class="vozOut"></div>';
      var form = hero.querySelector('#searchForm');
      hero.insertBefore(host, form);
      if (form) {
        var label = document.createElement('p');
        label.className = 'vozHint'; label.textContent = 'Ou use os filtros de sempre';
        hero.insertBefore(label, form);
      }
    } else {
      host = document.createElement('div');
      host.className = 'vozBar';
      host.innerHTML = pillHTML() + '<div class="vozOut"></div>';
      var header = document.querySelector('header.top');
      if (header && header.parentNode) header.parentNode.insertBefore(host, header.nextSibling);
      else document.body.insertBefore(host, document.body.firstChild);
    }
    var pill = host.querySelector('.vozPill');
    var input = host.querySelector('.vozInput');
    lastInput = input; lastResults = host.querySelector('.vozOut');
    pill.addEventListener('submit', function (e) { e.preventDefault(); run(input.value); });
    host.querySelector('.vozMic').addEventListener('click', function () { openVoice(input); });
    host.querySelectorAll('[data-sug]').forEach(function (b) {
      b.addEventListener('click', function () { input.value = b.getAttribute('data-sug'); run(input.value); });
    });
    loadListings();
    buildMascot(input);
  }


  var MASCOT_IMG = 'data:image/webp;base64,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';
  function buildMascot(input) {
    try { if (global.localStorage && localStorage.getItem('imobriMascotOff') === '1') return; } catch (e) {}
    if (document.querySelector('.vozMascot')) return;
    var wrap = document.createElement('div');
    wrap.className = 'vozMascot';
    wrap.innerHTML =
      '<button class="vozBubble" type="button" aria-label="Buscar por voz"><span class="vozBubbleText"></span><small>Toque e fale</small></button>' +
      '<button class="vozMascotBtn" type="button" aria-label="Buscar imóvel por voz"><img src="' + MASCOT_IMG + '" alt="Mascote do Imobri incentivando a busca por áudio"><span class="vozMascotRing">' + MIC + '</span></button>' +
      '<button class="vozMascotClose" type="button" aria-label="Fechar mascote">×</button>';
    document.body.appendChild(wrap);
    var text = wrap.querySelector('.vozBubbleText');
    var idx = 0, timer = null;
    var reduced = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show() {
      text.textContent = MASCOT_PHRASES[idx % MASCOT_PHRASES.length]; idx++;
      var bubble = wrap.querySelector('.vozBubble');
      bubble.style.animation = 'none'; void bubble.offsetWidth; bubble.style.animation = '';
    }
    show();
    if (!reduced) {
      timer = setInterval(function () {
        if (document.hidden || document.body.classList.contains('vozOpen')) return;
        show();
      }, 4200);
    }
    function open() { openVoice(input); }
    wrap.querySelector('.vozMascotBtn').addEventListener('click', open);
    wrap.querySelector('.vozBubble').addEventListener('click', open);
    wrap.querySelector('.vozMascotClose').addEventListener('click', function () {
      if (timer) clearInterval(timer);
      wrap.remove();
      try { localStorage.setItem('imobriMascotOff', '1'); } catch (e) {}
    });
  }

  function closeVoice() {
    if (recognition) { try { recognition.stop(); } catch (e) {} recognition = null; }
    if (overlay) { overlay.remove(); overlay = null; }
    document.body.style.overflow = ''; document.body.classList.remove('vozOpen');
  }
  function openVoice(input) {
    closeVoice();
    lastInput = input;
    var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    overlay = document.createElement('section');
    overlay.className = 'faleAgora';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Busca por voz');
    overlay.innerHTML =
      '<div class="faleTop"><div class="faleBrand">Imobri <span>· busca por voz</span></div>' +
      '<button class="faleClose" type="button" aria-label="Cancelar e voltar">×</button></div>' +
      '<h2 class="faleTitle">' + (SR ? 'Fale agora' : 'Digite o que procura') + '</h2>' +
      '<p class="faleTranscript" aria-live="polite"></p>' +
      (SR
        ? '<p class="faleExample">Exemplo: quero alugar uma kitnet mobiliada em São Mateus até mil e quinhentos.</p>'
        : '<p class="faleExample">Neste aparelho a busca por voz não está disponível. Pode digitar aqui embaixo, funciona do mesmo jeito.</p>' +
          '<form class="faleType"><input type="text" placeholder="Exemplo: alugar kitnet até 1500" aria-label="O que você procura"><button type="submit">Buscar</button></form>') +
      '<div class="faleDots" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      '<p class="faleFoot">O microfone só liga quando você toca. Nada é gravado nem enviado, a transcrição fica no seu aparelho.</p>';
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden'; document.body.classList.add('vozOpen');
    overlay.querySelector('.faleClose').addEventListener('click', function () { closeVoice(); input.focus(); });
    document.addEventListener('keydown', function escKey(e) {
      if (e.key === 'Escape') { closeVoice(); document.removeEventListener('keydown', escKey); }
    });
    if (!SR) {
      var typeForm = overlay.querySelector('.faleType');
      var typeInput = typeForm.querySelector('input');
      typeInput.value = input.value;
      typeForm.addEventListener('submit', function (e) {
        e.preventDefault(); input.value = typeInput.value; closeVoice(); run(input.value);
      });
      typeInput.focus();
      return;
    }
    var transcript = overlay.querySelector('.faleTranscript');
    recognition = new SR();
    recognition.lang = 'pt-BR'; recognition.interimResults = true; recognition.continuous = false;
    var finalText = '';
    recognition.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      transcript.innerHTML = esc(finalText) + (interim ? ' <span class="interim">' + esc(interim) + '</span>' : '');
      input.value = (finalText + ' ' + interim).trim();
    };
    recognition.onerror = function (e) {
      if (!overlay) return;
      if (e && (e.error === 'not-allowed' || e.error === 'service-not-allowed')) {
        transcript.textContent = 'O microfone não foi liberado. Pode fechar e digitar na barra de busca.';
      } else if (!finalText.trim()) {
        transcript.textContent = 'Não consegui ouvir. Toque no X e tente de novo, ou digite na barra de busca.';
      }
    };
    recognition.onend = function () {
      recognition = null;
      var text = finalText.trim() || input.value.trim();
      if (overlay && text) { input.value = text; closeVoice(); run(text); }
    };
    try { recognition.start(); } catch (e) { /* usuário pode fechar e digitar */ }
  }

  function run(text) {
    if (!String(text || '').trim()) { if (lastInput) lastInput.focus(); return; }
    if (lastResults) lastResults.innerHTML = '<div class="vozResults"><p class="vozMsg">Procurando nos anúncios do portal…</p></div>';
    loadListings().then(function (rows) {
      current = parseQuery(text, places);
      render(rows, true);
    });
  }
  function render(rows, scroll) {
    if (!lastResults || !current) return;
    var chips = chipsOf(current);
    var found = searchListings(rows, current);
    var html = '<div class="vozResults">';
    if (chips.length) {
      html += '<h2>Entendi assim</h2><p class="vozMsg">Toque numa etiqueta para tirar e buscar de novo. Para corrigir a frase, edite na barra de busca.</p><div class="vozChips">' +
        chips.map(function (c) { return '<button type="button" class="vozChip" data-chip="' + c.key + '">' + esc(c.label) + '<b>×</b></button>'; }).join('') + '</div>';
    }
    if (!current.purpose) {
      html += '<p class="vozMsg">Você quer comprar ou alugar?</p><div class="vozOpts">' +
        '<button type="button" class="vozOpt" data-purpose="Venda">Comprar</button>' +
        '<button type="button" class="vozOpt" data-purpose="Locação">Alugar</button></div>';
    }
    if (found.length) {
      html += '<p class="vozMsg">Achei ' + found.length + (found.length === 1 ? ' anúncio' : ' anúncios') + ' para você.</p>' +
        found.slice(0, 8).map(card).join('');
      if (found.length > 8) html += '<p class="vozMsg">Tem mais resultado. Fala ou digita um ajuste, como preço, quartos ou bairro.</p>';
    } else {
      html += '<p class="vozMsg">Não achei anúncio real com esses critérios agora. Nada de demonstração disfarçada. ' +
        'Você pode ampliar o preço, tirar uma etiqueta aqui de cima ou criar um alerta na área do cliente.</p>' +
        '<div class="vozOpts"><a class="vozOpt" href="cliente.html">Criar alerta</a>' +
        '<button type="button" class="vozOpt" data-clear="1">Limpar e tentar de novo</button></div>';
    }
    html += '</div>';
    lastResults.innerHTML = html;
    lastResults.querySelectorAll('[data-chip]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-chip');
        current[k] = (k === 'furnished' || k === 'pet') ? false : null;
        render(rows, false);
      });
    });
    lastResults.querySelectorAll('[data-purpose]').forEach(function (b) {
      b.addEventListener('click', function () { current.purpose = b.getAttribute('data-purpose'); render(rows, false); });
    });
    var clear = lastResults.querySelector('[data-clear]');
    if (clear) clear.addEventListener('click', function () {
      current = null; lastResults.innerHTML = '';
      if (lastInput) { lastInput.value = ''; lastInput.focus(); }
    });
    if (scroll) lastResults.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function card(p) {
    var rent = norm(p.purpose) === 'locacao';
    var total = rent && p.monthly_total ? '<p>Custo mensal total ' + brl(p.monthly_total) + '</p>' : '';
    var cover = p.cover_photo ? API + p.cover_photo : '';
    var path = p.path || ('/imoveis/' + (p.slug || p.id));
    var phone = String(p.agent_whatsapp || '').replace(/\D/g, '');
    var whats = phone ? '<a class="vozWhats" target="_blank" rel="noopener" href="https://wa.me/' +
      (phone.length <= 11 ? '55' + phone : phone) + '?text=' + encodeURIComponent('Olá, vi seu anúncio no Imobri: ' + p.title) + '">Chamar no WhatsApp</a>' : '';
    return '<article class="vozCard">' + (cover ? '<img src="' + esc(cover) + '" alt="">' : '<img alt="">') +
      '<div><h3>' + esc(p.title) + '</h3><div class="vozPrice">' + brl(p.price) + (rent ? ' /mês' : '') + '</div>' + total +
      '<p>' + esc([p.district, p.city].filter(Boolean).join(', ')) + '</p>' +
      '<p>' + [p.beds ? p.beds + ' quartos' : '', p.area ? p.area + ' m²' : ''].filter(Boolean).join(' · ') + '</p>' +
      '<div class="vozActions"><a class="vozOpen" href="' + esc(path) + '">Ver imóvel</a>' + whats + '</div></div></article>';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})(typeof window !== 'undefined' ? window : globalThis);
