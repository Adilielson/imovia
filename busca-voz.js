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
    if (q.beds) chips.push({ key: 'beds', label: q.beds + ' quartos' });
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

  var core = { norm: norm, parseQuery: parseQuery, chipsOf: chipsOf, matches: matches, searchListings: searchListings };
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
    '.faleType button{border:0;border-radius:999px;background:#A3D600;color:#003a2c;padding:16px 24px;font:800 16px Manrope,sans-serif;cursor:pointer}'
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
  }

  function closeVoice() {
    if (recognition) { try { recognition.stop(); } catch (e) {} recognition = null; }
    if (overlay) { overlay.remove(); overlay = null; }
    document.body.style.overflow = '';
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
    document.body.style.overflow = 'hidden';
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
