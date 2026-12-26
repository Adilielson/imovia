/* Caixa unificada de mensagens e leads do Imobri.
   Administrador e Secretario veem e respondem todas as conversas, de
   todos os imoveis. A API confere o papel de novo em cada chamada. */
(function () {
  'use strict';
  var API = 'https://imovia-api.adilielson.workers.dev';
  var conversas = [];
  var atual = null;
  var mensagensAtuais = [];
  var ESTAGIOS = { novo: 'Novo', em_atendimento: 'Em atendimento', visita_solicitada: 'Visita solicitada', encerrado: 'Encerrado' };
  var TIPOS = { visita: 'Visita', contato: 'Contato', proposta: 'Proposta', avaliacao: 'Avaliação', proprietario: 'Proprietário', marketplace: 'Marketplace' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dinheiro(v) {
    if (v == null || v === '' || !(Number(v) > 0)) return 'Preço não informado';
    return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  }
  function dataHora(v) {
    if (!v) return '';
    var d = new Date(String(v).replace(' ', 'T') + (String(v).indexOf('T') >= 0 && !/[zZ]|[+-]\d\d:\d\d$/.test(String(v)) ? 'Z' : ''));
    return isNaN(d) ? String(v) : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function assunto(c) { return c.property || c.subject || {}; }
  function capaHtml(c, grande) {
    var a = assunto(c);
    if (a.cover_photo) {
      var src = a.cover_photo.indexOf('http') === 0 ? a.cover_photo : API + a.cover_photo;
      return '<span class="capa"><img src="' + esc(src) + '" alt="Foto de capa de ' + esc(a.title || 'imóvel') + '" loading="lazy"></span>';
    }
    var inicial = String(a.title || c.client.name || 'I').trim().charAt(0).toUpperCase() || 'I';
    return '<span class="capa" aria-hidden="true">' + esc(inicial) + '</span>';
  }
  function origemRotulo(c) { return c.source === 'facebook' ? 'Facebook Marketplace' : 'Site Imobri'; }
  function aviso(texto, tipo) {
    document.getElementById('msg').innerHTML = texto
      ? '<div class="aviso ' + (tipo || 'info') + '" role="status">' + esc(texto) + '</div>' : '';
  }

  function renderLista() {
    var lista = document.getElementById('lista');
    var naoLidas = conversas.reduce(function (s, c) { return s + (c.unread_count || 0); }, 0);
    var pendentes = conversas.reduce(function (s, c) { return s + (c.pending_count || 0); }, 0);
    document.getElementById('contagem').textContent =
      conversas.length + (conversas.length === 1 ? ' conversa' : ' conversas') +
      (naoLidas ? ' · ' + naoLidas + ' não lidas' : '') +
      (pendentes ? ' · ' + pendentes + ' pendentes' : '');
    if (!conversas.length) {
      lista.innerHTML = '<p class="vazio">Nenhuma conversa neste filtro ainda.<br>Leads do site, avaliações, proprietários e mensagens do Marketplace aparecem aqui quando chegarem.</p>';
      return;
    }
    lista.innerHTML = conversas.map(function (c) {
      var a = assunto(c);
      var lugar = [a.district, a.city].filter(Boolean).join(', ');
      return '<button type="button" class="conv' + (atual && atual.id === c.id ? ' ativa' : '') + '" data-conv="' + c.id + '">'
        + capaHtml(c)
        + '<span><h3>' + esc(c.client.name) + '</h3>'
        + '<div class="sub"><strong>' + esc(a.title || 'Imóvel do cliente') + '</strong> · ' + esc(dinheiro(a.price))
        + (a.purpose === 'Locação' && a.price ? '/mês' : '') + (lugar ? ' · ' + esc(lugar) : '') + '</div>'
        + '<div class="prev">' + esc(c.last_message_preview || '') + '</div>'
        + '<div class="selos"><span class="selo' + (c.source === 'facebook' ? ' fb' : '') + '">' + esc(origemRotulo(c)) + '</span>'
        + '<span class="selo">' + esc(TIPOS[c.kind] || c.kind || 'Lead') + '</span>'
        + '<span class="selo">' + esc(ESTAGIOS[c.stage] || c.stage) + '</span>'
        + (c.unread_count ? '<span class="selo nova">' + c.unread_count + ' não lida' + (c.unread_count > 1 ? 's' : '') + '</span>' : '')
        + (c.pending_count ? '<span class="selo pendente">' + c.pending_count + ' pendente de envio</span>' : '')
        + '<span class="selo">' + esc(dataHora(c.last_message_at)) + '</span></div></span></button>';
    }).join('');
    lista.querySelectorAll('[data-conv]').forEach(function (btn) {
      btn.addEventListener('click', function () { abrir(Number(btn.dataset.conv)); });
    });
  }

  function statusMensagem(m) {
    if (m.direction === 'entrada') return 'Recebida · ' + dataHora(m.created_at);
    var mapa = { registrada: 'Registrada na conversa', pendente_envio: 'Pendente de envio ao Messenger', enviada: 'Enviada ao Messenger' };
    return (mapa[m.status] || m.status) + (m.author_name ? ' · ' + m.author_name : '') + ' · ' + dataHora(m.created_at);
  }

  function renderConversa() {
    var box = document.getElementById('conversaBox');
    if (!atual) return;
    var c = atual;
    var a = assunto(c);
    var lugar = [a.district, a.city ? a.city + (a.uf ? ' / ' + a.uf : '') : ''].filter(Boolean).join(', ');
    var faixa = '';
    if (!c.property && c.subject && c.subject.estimate_low && c.subject.estimate_high) {
      faixa = '<div class="muted">Faixa estimada inicial: ' + esc(dinheiro(c.subject.estimate_low)) + ' a ' + esc(dinheiro(c.subject.estimate_high)) + '</div>';
    }
    var detalhes = [];
    if (a.area) detalhes.push(a.area + ' m²');
    if (a.beds != null) detalhes.push(a.beds + (a.beds == 1 ? ' quarto' : ' quartos'));
    if (a.baths != null) detalhes.push(a.baths + (a.baths == 1 ? ' banheiro' : ' banheiros'));
    if (a.parking != null) detalhes.push(a.parking + (a.parking == 1 ? ' vaga' : ' vagas'));
    if (c.detail && c.detail.preferred_when) detalhes.push('Preferência: ' + c.detail.preferred_when);
    if (c.detail && c.detail.preferred_contact) detalhes.push('Melhor contato: ' + c.detail.preferred_contact);
    if (c.detail && c.detail.records && c.detail.records.length > 1) {
      detalhes.push(c.detail.records.length + ' registros reais agrupados: ' + c.detail.records.map(function (id) { return '#' + id; }).join(', '));
    }
    var telefone = String(c.client.phone || '').replace(/\D/g, '');
    var telefoneIntl = telefone ? (telefone.indexOf('55') === 0 ? telefone : '55' + telefone) : '';
    box.innerHTML =
      '<div class="cabecalho">' + capaHtml(c, true)
      + '<div><button type="button" class="btn claro voltarLista" id="voltarLista">‹ Conversas</button>'
      + '<div class="selos"><span class="selo' + (c.source === 'facebook' ? ' fb' : '') + '">' + esc(origemRotulo(c)) + '</span>'
      + '<span class="selo">' + esc(TIPOS[c.kind] || c.kind || 'Lead') + '</span>'
      + (c.listing_status ? '<span class="selo">Anúncio: ' + esc(c.listing_status) + '</span>' : '') + '</div>'
      + '<h2>' + esc(a.title || 'Imóvel do cliente') + '</h2>'
      + '<div class="preco">' + esc(dinheiro(a.price)) + (a.purpose === 'Locação' && a.price ? '<span style="font-size:15px">/mês</span>' : '') + '</div>'
      + faixa
      + '<div class="muted">' + esc([lugar, detalhes.join(' · ')].filter(Boolean).join(' · ')) + '</div>'
      + '<div class="muted">Cliente: <strong>' + esc(c.client.name) + '</strong>'
      + (c.client.phone ? ' · ' + esc(c.client.phone) : '') + (c.client.email ? ' · ' + esc(c.client.email) : '')
      + (c.agent_name ? ' · Corretor: ' + esc(c.agent_name) + (c.agent_creci ? ' · ' + esc(c.agent_creci) : '') : '') + '</div>'
      + '<div class="acoes">'
      + (c.property && c.property.url ? '<a class="btn claro" href="' + esc(c.property.url) + '" target="_blank" rel="noopener">Página do imóvel</a>' : '')
      + (c.fb_url ? '<a class="btn claro" href="' + esc(c.fb_url) + '" target="_blank" rel="noopener">Anúncio no Facebook</a>' : '')
      + (telefoneIntl ? '<a class="btn lima" href="https://wa.me/' + esc(telefoneIntl) + '" target="_blank" rel="noopener">WhatsApp</a>' : '')
      + (telefoneIntl ? '<a class="btn claro" href="tel:+' + esc(telefoneIntl) + '">Ligar</a>' : '')
      + '</div></div></div>'
      + '<div class="mensagens" id="mensagens">'
      + (mensagensAtuais.length ? mensagensAtuais.map(function (m) {
          return '<div class="bolha ' + esc(m.direction) + '">' + esc(m.body)
            + '<small>' + esc(statusMensagem(m)) + '</small></div>';
        }).join('') : '<p class="vazio">Sem mensagens registradas nesta conversa ainda.</p>')
      + '</div>'
      + '<form class="responder" id="responderForm">'
      + (c.source === 'facebook'
          ? '<div class="aviso alerta">Facebook Marketplace: a resposta fica registrada como <strong>pendente de envio</strong> e a ponte Muse envia ao Messenger e confirma aqui. Não é tempo real oficial do Facebook.</div>'
          : '<div class="aviso info">Site Imobri: a resposta fica registrada na conversa. Para falar agora com o cliente, use WhatsApp ou telefone quando houver.</div>')
      + '<label>Responder como equipe<textarea id="resposta" maxlength="2000" placeholder="Escreva a resposta. Visita, preço e negociação só com confirmação da equipe, nada automático."></textarea></label>'
      + '<div class="acoes" style="margin:0"><button class="btn" type="submit" id="enviarResposta">'
      + (c.source === 'facebook' ? 'Registrar e deixar pendente de envio' : 'Registrar resposta') + '</button>'
      + '<label style="min-width:190px">Estágio<select id="estagio">'
      + Object.keys(ESTAGIOS).map(function (s) {
          return '<option value="' + s + '"' + (c.stage === s ? ' selected' : '') + '>' + ESTAGIOS[s] + '</option>';
        }).join('')
      + '</select></label></div><div id="respostaMsg" aria-live="polite"></div></form>';

    var voltar = document.getElementById('voltarLista');
    if (voltar) voltar.addEventListener('click', function () {
      document.body.classList.remove('conversaAberta');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('estagio').addEventListener('change', function (ev) {
      ImoviaAuth.fetch('/mensagens/' + c.id + '/stage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: ev.target.value })
      }).then(function (r) {
        if (!r.ok) throw new Error('estagio');
        atual.stage = ev.target.value;
        var item = conversas.find(function (x) { return x.id === c.id; });
        if (item) item.stage = ev.target.value;
        renderLista();
        aviso('Estágio atualizado para ' + ESTAGIOS[ev.target.value] + '.', 'info');
      }).catch(function () { aviso('Não foi possível mudar o estágio agora.', 'alerta'); });
    });
    document.getElementById('responderForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var texto = document.getElementById('resposta').value.trim();
      if (!texto) { aviso('Escreva a resposta antes de registrar.', 'alerta'); return; }
      var btn = document.getElementById('enviarResposta');
      btn.disabled = true; btn.textContent = 'Registrando…';
      ImoviaAuth.fetch('/mensagens/' + c.id + '/reply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: texto })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(d.error || 'Não foi possível registrar a resposta.');
          return d;
        });
      }).then(function (d) {
        mensagensAtuais.push(d.message);
        var item = conversas.find(function (x) { return x.id === c.id; });
        if (item) {
          item.last_message_preview = texto;
          item.last_message_at = d.message.created_at;
          if (d.message.status === 'pendente_envio') item.pending_count = (item.pending_count || 0) + 1;
          if (item.stage === 'novo') item.stage = 'em_atendimento';
        }
        if (atual.stage === 'novo') atual.stage = 'em_atendimento';
        renderLista(); renderConversa();
        var msgBox = document.getElementById('respostaMsg');
        var extra = '';
        if (d.contact && d.contact.whatsapp_url) {
          extra = ' <a class="btn lima" target="_blank" rel="noopener" href="' + esc(d.contact.whatsapp_url) + '">Enviar este texto pelo WhatsApp</a>';
        }
        if (msgBox) msgBox.innerHTML = '<div class="aviso info">' + esc(d.note || 'Resposta registrada.') + extra + '</div>';
        aviso(d.note || 'Resposta registrada.', 'info');
      }).catch(function (e) {
        aviso(e.message || 'Não foi possível registrar a resposta.', 'alerta');
        btn.disabled = false;
        btn.textContent = c.source === 'facebook' ? 'Registrar e deixar pendente de envio' : 'Registrar resposta';
      });
    });
    var area = document.getElementById('mensagens');
    if (area) area.scrollTop = area.scrollHeight;
  }

  function abrir(id) {
    aviso('', 'info');
    ImoviaAuth.fetch('/mensagens/' + id).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Não foi possível abrir a conversa.');
        return d;
      });
    }).then(function (d) {
      atual = d.conversation;
      mensagensAtuais = d.messages || [];
      document.body.classList.add('conversaAberta');
      renderLista(); renderConversa();
      if (atual.unread_count) {
        ImoviaAuth.fetch('/mensagens/' + id + '/read', { method: 'POST' }).then(function () {
          atual.unread_count = 0;
          var item = conversas.find(function (x) { return x.id === id; });
          if (item) item.unread_count = 0;
          renderLista();
        }).catch(function () {});
      }
      if (window.innerWidth <= 900) window.scrollTo({ top: 0, behavior: 'smooth' });
    }).catch(function (e) { aviso(e.message || 'Não foi possível abrir a conversa.', 'alerta'); });
  }

  function carregar(manterAtual) {
    var params = new URLSearchParams();
    var origem = document.getElementById('filtroOrigem').value;
    var estagio = document.getElementById('filtroEstagio').value;
    var busca = document.getElementById('busca').value.trim();
    if (origem) params.set('source', origem);
    if (estagio) params.set('stage', estagio);
    if (busca) params.set('q', busca);
    var qs = params.toString();
    return ImoviaAuth.fetch('/mensagens' + (qs ? '?' + qs : '')).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Não foi possível carregar as conversas.');
        return d;
      });
    }).then(function (d) {
      conversas = d.conversations || [];
      renderLista();
      if (!manterAtual && conversas.length && window.innerWidth > 900 && !atual) abrir(conversas[0].id);
    }).catch(function (e) {
      document.getElementById('lista').innerHTML = '<p class="vazio">' + esc(e.message || 'Não foi possível carregar as conversas.') + '</p>';
      document.getElementById('contagem').textContent = 'erro ao carregar';
    });
  }

  var timer = null;
  function agendar() {
    clearTimeout(timer);
    timer = setTimeout(function () { carregar(true); }, 350);
  }
  document.getElementById('busca').addEventListener('input', agendar);
  document.getElementById('filtroOrigem').addEventListener('change', function () { carregar(true); });
  document.getElementById('filtroEstagio').addEventListener('change', function () { carregar(true); });
  document.getElementById('atualizar').addEventListener('click', function () {
    carregar(true).then(function () { if (atual) abrir(atual.id); });
  });
  carregar(false);
  setInterval(function () {
    var campo = document.getElementById('resposta');
    if (!document.hidden && !(campo && campo.value.trim())) carregar(true);
  }, 60000);
})();
