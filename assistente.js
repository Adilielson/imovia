/* Bri · assistente virtual do Imobri. Busca por voz ou texto nos anúncios reais.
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
  global.ImobriAssistente = core;
  if (typeof document === 'undefined') return;

  /* ---------- mascote e interface ---------- */
  var MASCOT = '<svg viewBox="0 0 120 120" aria-hidden="true"><path fill="#005540" d="M14 52 60 14l46 38v50a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8Z"/><path fill="#A3D600" d="M48 110V76a12 12 0 0 1 24 0v34Z"/><circle cx="42" cy="62" r="6" fill="#fff"/><circle cx="78" cy="62" r="6" fill="#fff"/><circle cx="43" cy="63" r="3" fill="#005540"/><circle cx="79" cy="63" r="3" fill="#005540"/><path d="M50 84q10 8 20 0" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="30" cy="76" r="5" fill="#A3D600" opacity=".85"/><circle cx="90" cy="76" r="5" fill="#A3D600" opacity=".85"/></svg>';
  var css = [
    '.briFab{position:fixed;left:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:90;display:flex;align-items:center;gap:10px;background:rgba(0,85,64,.92);backdrop-filter:blur(14px);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:8px 18px 8px 8px;font:600 15px Manrope,system-ui,sans-serif;box-shadow:0 16px 40px rgba(0,58,44,.35);cursor:pointer}',
    '.briFab svg{width:46px;height:46px;background:#fff;border-radius:50%;padding:4px;box-sizing:border-box}',
    '.briFab small{display:block;font-weight:500;opacity:.85;font-size:12px;text-align:left}',
    '.briPanel{position:fixed;inset:auto 12px calc(12px + env(safe-area-inset-bottom)) 12px;z-index:95;max-width:520px;margin:auto;background:rgba(255,255,255,.96);backdrop-filter:blur(18px);border:1px solid rgba(0,85,64,.18);border-radius:28px;box-shadow:0 28px 70px rgba(0,58,44,.35);font-family:Manrope,system-ui,sans-serif;color:#123;max-height:88dvh;display:flex;flex-direction:column;overflow:hidden}',
    '@media(min-width:720px){.briPanel{left:24px;right:auto;margin:0;width:480px}}',
    '.briHead{display:flex;gap:12px;align-items:center;background:linear-gradient(135deg,#005540,#003a2c);color:#fff;padding:16px 18px}',
    '.briHead svg{width:54px;height:54px;background:#fff;border-radius:50%;padding:5px;box-sizing:border-box}',
    '.briHead h2{margin:0;font-size:20px}.briHead p{margin:2px 0 0;font-size:13px;opacity:.88}',
    '.briClose{margin-left:auto;background:rgba(255,255,255,.16);color:#fff;border:0;width:38px;height:38px;border-radius:50%;font-size:20px;cursor:pointer}',
    '.briBody{padding:16px 18px;overflow:auto}',
    '.briMsg{background:#eef7f2;border-radius:18px;padding:12px 14px;font-size:15px;line-height:1.45;margin:0 0 12px}',
    '.briChips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
    '.briChip{background:#005540;color:#fff;border:0;border-radius:999px;padding:8px 12px;font:600 13px Manrope,sans-serif;cursor:pointer}',
    '.briChip b{color:#A3D600;margin-left:6px}',
    '.briOpts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}',
    '.briOpt{background:#fff;border:2px solid #005540;color:#005540;border-radius:999px;padding:10px 16px;font:700 14px Manrope,sans-serif;cursor:pointer}',
    '.briCard{display:flex;gap:12px;border:1px solid rgba(0,85,64,.16);border-radius:20px;padding:10px;margin:0 0 10px;background:#fff}',
    '.briCard img{width:104px;height:92px;object-fit:cover;border-radius:14px;background:#dcebe2}',
    '.briCard h3{margin:0 0 4px;font-size:15px;line-height:1.3}.briCard p{margin:0;font-size:13px;color:#456}',
    '.briPrice{font-weight:800;color:#005540;font-size:17px}',
    '.briActions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}',
    '.briActions a{border-radius:999px;padding:8px 14px;font:700 13px Manrope,sans-serif;text-decoration:none}',
    '.briOpen{background:#A3D600;color:#003a2c}.briWhats{background:#005540;color:#fff}',
    '.briFoot{padding:12px 14px calc(12px + env(safe-area-inset-bottom));border-top:1px solid rgba(0,85,64,.14);background:#fff}',
    '.briRow{display:flex;gap:10px;align-items:center}',
    '.briMic{flex:0 0 auto;width:58px;height:58px;border-radius:50%;border:0;background:#A3D600;color:#003a2c;font-size:24px;cursor:pointer;box-shadow:0 10px 24px rgba(163,214,0,.45)}',
    '.briMic.listening{background:#005540;color:#fff;animation:briPulse 1.1s infinite}',
    '@keyframes briPulse{0%{box-shadow:0 0 0 0 rgba(0,85,64,.45)}100%{box-shadow:0 0 0 18px rgba(0,85,64,0)}}',
    '.briInput{flex:1;min-width:0;border:2px solid rgba(0,85,64,.25);border-radius:999px;padding:15px 16px;font:500 16px Manrope,sans-serif}',
    '.briSend{flex:0 0 auto;border:0;border-radius:999px;background:#005540;color:#fff;padding:15px 18px;font:700 15px Manrope,sans-serif;cursor:pointer}',
    '.briHint{font-size:12px;color:#678;margin:8px 4px 0;line-height:1.4}',
    '.briSug{display:flex;gap:8px;overflow:auto;padding:0 0 10px}',
    '.briSug button{white-space:nowrap;background:#eef7f2;border:1px solid rgba(0,85,64,.2);color:#005540;border-radius:999px;padding:9px 14px;font:600 13px Manrope,sans-serif;cursor:pointer}'
  ].join('');

  var listings = null, places = [], current = null, recognition = null, listening = false;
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

  function build() {
    if (document.getElementById('briFab')) return;
    var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    var fab = document.createElement('button');
    fab.id = 'briFab'; fab.className = 'briFab'; fab.type = 'button';
    fab.setAttribute('aria-label', 'Abrir Bri, assistente de busca do Imobri');
    fab.innerHTML = MASCOT + '<span>Bri<small>Fala o que você procura</small></span>';
    document.body.appendChild(fab);
    var panel = null;
    fab.addEventListener('click', function () { panel ? close() : open(); });

    function close() { if (panel) panel.remove(); panel = null; stopMic(); fab.focus(); }
    function open() {
      panel = document.createElement('section');
      panel.className = 'briPanel'; panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Bri, assistente de busca do Imobri');
      var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
      panel.innerHTML =
        '<div class="briHead">' + MASCOT + '<div><h2>Oi, eu sou o Bri</h2>' +
        '<p>Assistente do portal para buscar anúncios. A negociação é direto com o anunciante.</p></div>' +
        '<button class="briClose" type="button" aria-label="Fechar assistente">×</button></div>' +
        '<div class="briBody"><p class="briMsg">Me fala do seu jeito, sem filtro complicado. Exemplo: quero alugar uma kitnet mobiliada em São Mateus até mil e quinhentos.</p>' +
        '<div class="briSug">' +
        ['Quero alugar até R$ 1.500', 'Casa para comprar com 3 quartos', 'Apartamento mobiliado para alugar', 'Terreno para comprar'].map(function (s) {
          return '<button type="button" data-sug="' + esc(s) + '">' + esc(s) + '</button>';
        }).join('') + '</div><div class="briOut" aria-live="polite"></div></div>' +
        '<div class="briFoot"><div class="briRow">' +
        (SR ? '<button class="briMic" type="button" aria-label="Falar com o Bri">🎙</button>' : '') +
        '<input class="briInput" type="text" placeholder="Ou digite aqui o que procura" aria-label="O que você procura">' +
        '<button class="briSend" type="button">Buscar</button></div>' +
        '<p class="briHint">' + (SR
          ? 'O microfone só liga quando você toca. Nada é gravado nem enviado, a transcrição fica no seu aparelho e você confere antes de buscar.'
          : 'Neste navegador a busca por voz não está disponível. Pode digitar ou tocar numa sugestão.') + '</p></div>';
      document.body.appendChild(panel);
      var input = panel.querySelector('.briInput');
      panel.querySelector('.briClose').addEventListener('click', close);
      panel.querySelector('.briSend').addEventListener('click', function () { run(input.value); });
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') run(input.value); });
      panel.querySelectorAll('[data-sug]').forEach(function (b) {
        b.addEventListener('click', function () { input.value = b.getAttribute('data-sug'); run(input.value); });
      });
      var mic = panel.querySelector('.briMic');
      if (mic) mic.addEventListener('click', function () { listening ? stopMic() : startMic(input, mic); });
      loadListings();
      input.focus();
    }
    function startMic(input, mic) {
      var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
      if (!SR) return;
      recognition = new SR();
      recognition.lang = 'pt-BR'; recognition.interimResults = true; recognition.continuous = false;
      listening = true; mic.classList.add('listening'); mic.textContent = '■';
      input.placeholder = 'Ouvindo, pode falar';
      recognition.onresult = function (e) {
        var text = '';
        for (var i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        input.value = text;
      };
      recognition.onend = function () { stopMic(); if (input.value.trim()) run(input.value); };
      recognition.onerror = function () {
        stopMic();
        say('Não consegui ouvir desta vez. Pode tocar no microfone de novo ou digitar aqui embaixo.');
      };
      try { recognition.start(); } catch (e) { stopMic(); }
    }
    function stopMic() {
      listening = false;
      if (recognition) { try { recognition.stop(); } catch (e) {} recognition = null; }
      if (panel) {
        var mic = panel.querySelector('.briMic');
        if (mic) { mic.classList.remove('listening'); mic.textContent = '🎙'; }
        var input = panel.querySelector('.briInput');
        if (input) input.placeholder = 'Ou digite aqui o que procura';
      }
    }
    function say(html) {
      if (!panel) return;
      panel.querySelector('.briOut').innerHTML = '<p class="briMsg">' + html + '</p>';
    }
    function run(text) {
      if (!String(text || '').trim()) { say('Me conta o que procura, falando ou digitando.'); return; }
      say('Procurando nos anúncios do portal…');
      loadListings().then(function (rows) {
        current = parseQuery(text, places);
        render(rows);
      });
    }
    function render(rows) {
      if (!panel || !current) return;
      var out = panel.querySelector('.briOut');
      var chips = chipsOf(current);
      var found = searchListings(rows, current);
      var html = '';
      if (chips.length) {
        html += '<p class="briMsg">Entendi assim. Toque numa etiqueta para tirar e buscar de novo.</p><div class="briChips">' +
          chips.map(function (c) { return '<button type="button" class="briChip" data-chip="' + c.key + '">' + esc(c.label) + '<b>×</b></button>'; }).join('') + '</div>';
      }
      if (!current.purpose) {
        html += '<p class="briMsg">Você quer comprar ou alugar?</p><div class="briOpts">' +
          '<button type="button" class="briOpt" data-purpose="Venda">Comprar</button>' +
          '<button type="button" class="briOpt" data-purpose="Locação">Alugar</button></div>';
      }
      if (found.length) {
        html += '<p class="briMsg">Achei ' + found.length + (found.length === 1 ? ' anúncio' : ' anúncios') + ' para você.</p>' +
          found.slice(0, 8).map(card).join('');
        if (found.length > 8) html += '<p class="briMsg">Tem mais resultado. Quer refinar por preço, quartos ou bairro? É só falar ou digitar o ajuste.</p>';
      } else {
        html += '<p class="briMsg">Não achei anúncio real com esses critérios agora. Nada de demonstração disfarçada. ' +
          'Você pode ampliar o preço, tirar uma etiqueta aqui de cima ou criar um alerta na área do cliente para ser avisado quando entrar imóvel parecido.</p>' +
          '<div class="briOpts"><a class="briOpt" style="text-decoration:none" href="cliente.html">Criar alerta</a>' +
          '<button type="button" class="briOpt" data-clear="1">Limpar e tentar de novo</button></div>';
      }
      out.innerHTML = html;
      out.querySelectorAll('[data-chip]').forEach(function (b) {
        b.addEventListener('click', function () {
          var k = b.getAttribute('data-chip');
          current[k] = (k === 'furnished' || k === 'pet') ? false : null;
          render(rows);
        });
      });
      out.querySelectorAll('[data-purpose]').forEach(function (b) {
        b.addEventListener('click', function () { current.purpose = b.getAttribute('data-purpose'); render(rows); });
      });
      var clear = out.querySelector('[data-clear]');
      if (clear) clear.addEventListener('click', function () {
        current = parseQuery('', places);
        panel.querySelector('.briInput').value = '';
        say('Pronto, limpei. Me fala de novo o que procura.');
      });
      out.scrollIntoView({ block: 'nearest' });
    }
    function card(p) {
      var rent = norm(p.purpose) === 'locacao';
      var total = rent && p.monthly_total ? '<p>Custo mensal total ' + brl(p.monthly_total) + '</p>' : '';
      var cover = p.cover_photo ? API + p.cover_photo : '';
      var path = p.path || ('/imoveis/' + (p.slug || p.id));
      var phone = String(p.agent_whatsapp || '').replace(/\D/g, '');
      var whats = phone ? '<a class="briWhats" target="_blank" rel="noopener" href="https://wa.me/' +
        (phone.length <= 11 ? '55' + phone : phone) + '?text=' + encodeURIComponent('Olá, vi seu anúncio no Imobri: ' + p.title) + '">Chamar no WhatsApp</a>' : '';
      return '<article class="briCard">' + (cover ? '<img src="' + esc(cover) + '" alt="">' : '<img alt="">') +
        '<div><h3>' + esc(p.title) + '</h3><div class="briPrice">' + brl(p.price) + (rent ? ' /mês' : '') + '</div>' + total +
        '<p>' + esc([p.district, p.city].filter(Boolean).join(', ')) + '</p>' +
        '<p>' + [p.beds ? p.beds + ' quartos' : '', p.area ? p.area + ' m²' : ''].filter(Boolean).join(' · ') + '</p>' +
        '<div class="briActions"><a class="briOpen" href="' + esc(path) + '">Ver imóvel</a>' + whats + '</div></div></article>';
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})(typeof window !== 'undefined' ? window : globalThis);
