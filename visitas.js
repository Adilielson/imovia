/* Area de Visitas do Imobri: agenda ligada aos leads.
   Horarios livres vem das janelas que o corretor informa.
   Visita confirmada abre na Agenda Google ja preenchida. */
(function () {
  'use strict';
  var dados = { visits: [], availability: [], properties: [], pending_leads: [] };
  var conversaAtual = null;
  var ESTADOS = {
    aguardando_confirmacao: 'Aguardando confirmação', confirmada: 'Confirmada',
    realizada: 'Realizada', remarcada: 'Remarcada', cancelada: 'Cancelada'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function aviso(texto, tipo) {
    document.getElementById('msg').innerHTML = texto
      ? '<div class="aviso ' + (tipo || 'info') + '" role="status">' + esc(texto) + '</div>' : '';
    if (texto) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function diaBonito(iso) {
    if (!iso) return 'Sem dia marcado';
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d)) return iso;
    var hoje = new Date(); hoje.setHours(12, 0, 0, 0);
    var amanha = new Date(hoje.getTime() + 864e5);
    var rotulo = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    if (d.getTime() === hoje.getTime()) return 'Hoje · ' + rotulo;
    if (d.getTime() === amanha.getTime()) return 'Amanhã · ' + rotulo;
    return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
  }
  function imovelTexto(v) {
    return [v.property_title, v.property_district, v.property_city].filter(Boolean).join(' · ') || 'Imóvel não escolhido';
  }
  function googleUrl(v) {
    if (!v.visit_date || !v.visit_time) return null;
    var ini = v.visit_date.replace(/-/g, '') + 'T' + v.visit_time.replace(':', '') + '00';
    var fimMin = Number(v.visit_time.slice(0, 2)) * 60 + Number(v.visit_time.slice(3, 5)) + (Number(v.duration_min) || 60);
    var fim = v.visit_date.replace(/-/g, '') + 'T' + String(Math.floor(fimMin / 60) % 24).padStart(2, '0') + String(fimMin % 60).padStart(2, '0') + '00';
    var texto = 'Visita · ' + v.client_name + ' · ' + imovelTexto(v);
    var detalhes = 'Cliente: ' + v.client_name + (v.client_phone ? '\nTelefone: ' + v.client_phone : '')
      + '\nImóvel: ' + imovelTexto(v)
      + '\nResponsável: ' + (v.responsible_name || 'Adilielson Batista')
      + (v.notes ? '\nObservação: ' + v.notes : '') + '\nAgendado pelo Imobri.';
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(texto)
      + '&dates=' + ini + '/' + fim + '&details=' + encodeURIComponent(detalhes)
      + '&location=' + encodeURIComponent([v.property_district, v.property_city].filter(Boolean).join(', ') || 'São Mateus, ES');
  }

  function renderImoveis() {
    var sel = document.getElementById('vImovel');
    sel.innerHTML = '<option value="">Escolher depois</option>' + dados.properties.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.title) + ' · ' + esc([p.district, p.city].filter(Boolean).join(', ')) + '</option>';
    }).join('');
  }
  function renderPendentes() {
    var box = document.getElementById('pendentes');
    if (!dados.pending_leads.length) {
      box.innerHTML = '<p class="vazio">Ninguém aguardando agora. Lead que pedir visita aparece aqui.</p>';
      return;
    }
    box.innerHTML = dados.pending_leads.map(function (l) {
      return '<div class="visita"><div class="topo"><h3>' + esc(l.client_name || 'Cliente') + '</h3>'
        + '<span class="selo">' + (l.client_phone ? 'Tem telefone' : 'Aguardando telefone') + '</span></div>'
        + '<div class="linha">' + esc(imovelTexto(l)) + '</div>'
        + (l.client_phone ? '<div class="muted">' + esc(l.client_phone) + '</div>' : '')
        + '<div class="acoes"><button type="button" class="btn pequeno" data-agendar="' + l.conversation_id + '">Agendar</button>'
        + '<a class="btn claro pequeno" href="mensagens.html">Ver conversa</a></div></div>';
    }).join('');
    box.querySelectorAll('[data-agendar]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lead = dados.pending_leads.find(function (l) { return String(l.conversation_id) === b.getAttribute('data-agendar'); });
        if (!lead) return;
        conversaAtual = lead.conversation_id;
        document.getElementById('vNome').value = lead.client_name || '';
        document.getElementById('vTelefone').value = lead.client_phone || '';
        document.getElementById('vImovel').value = lead.property_id || '';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        document.getElementById(lead.client_phone ? 'vDia' : 'vTelefone').focus();
      });
    });
  }
  function renderLista() {
    var box = document.getElementById('lista');
    var ativas = dados.visits.filter(function (v) { return v.status !== 'cancelada'; });
    var canceladas = dados.visits.filter(function (v) { return v.status === 'cancelada'; });
    if (!dados.visits.length) {
      box.innerHTML = '<p class="vazio">Nenhuma visita marcada ainda.<br>Use Nova visita ou agende um lead acima.</p>';
      return;
    }
    function cartao(v) {
      var g = googleUrl(v);
      return '<div class="visita"><div class="topo"><h3>' + esc(v.client_name) + '</h3>'
        + '<span class="selo ' + esc(v.status) + '">' + esc(ESTADOS[v.status] || v.status) + '</span></div>'
        + '<div class="linha">' + esc(imovelTexto(v)) + '</div>'
        + '<div class="linha">' + (v.visit_time ? '<strong>' + esc(v.visit_time) + '</strong> · ' : '')
        + esc(v.responsible_name || 'Adilielson Batista') + ' acompanha'
        + (v.responsible_phone ? ' · ' + esc(v.responsible_phone) : '') + '</div>'
        + (v.client_phone ? '<div class="muted">' + esc(v.client_phone) + '</div>' : '<div class="muted">Sem telefone ainda</div>')
        + (v.notes ? '<div class="muted">' + esc(v.notes) + '</div>' : '')
        + '<div class="acoes">'
        + (v.whatsapp_url ? '<a class="btn claro pequeno" href="' + esc(v.whatsapp_url) + '" target="_blank" rel="noopener">WhatsApp</a>' : '')
        + (g && v.status !== 'cancelada' ? '<a class="btn pequeno" href="' + esc(g) + '" target="_blank" rel="noopener">Adicionar à agenda</a>' : '')
        + (v.status !== 'confirmada' && v.status !== 'cancelada' && v.status !== 'realizada'
          ? '<button type="button" class="btn claro pequeno" data-estado="confirmada" data-id="' + v.id + '">Confirmar</button>' : '')
        + (v.status === 'confirmada'
          ? '<button type="button" class="btn claro pequeno" data-estado="realizada" data-id="' + v.id + '">Realizada</button>' : '')
        + (v.status !== 'cancelada'
          ? '<button type="button" class="btn claro pequeno" data-estado="cancelada" data-id="' + v.id + '">Cancelar</button>' : '')
        + '</div></div>';
    }
    var html = '', diaAtual = null;
    ativas.forEach(function (v) {
      if (v.visit_date !== diaAtual) { diaAtual = v.visit_date; html += '<p class="dia">' + esc(diaBonito(v.visit_date)) + '</p>'; }
      html += cartao(v);
    });
    if (canceladas.length) {
      html += '<details><summary>Canceladas (' + canceladas.length + ')</summary>'
        + canceladas.map(cartao).join('') + '</details>';
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-estado]').forEach(function (b) {
      b.addEventListener('click', function () { mudarEstado(b.getAttribute('data-id'), b.getAttribute('data-estado')); });
    });
  }
  function renderJanelas() {
    var box = document.getElementById('janelas');
    if (!dados.availability.length) {
      box.innerHTML = '<p class="vazio">Nenhum horário informado ainda.<br>Exemplo: terça, das 14h às 18h.</p>';
      return;
    }
    box.innerHTML = dados.availability.map(function (j) {
      return '<div class="janela"><span><strong>' + esc(diaBonito(j.date)) + '</strong><br>'
        + esc(j.start_time) + ' às ' + esc(j.end_time) + ' · '
        + (j.kind === 'bloqueio' ? 'Bloqueado' : 'Posso receber visita') + '</span>'
        + '<button type="button" data-apagar-janela="' + j.id + '" aria-label="Apagar horário">Apagar</button></div>';
    }).join('');
    box.querySelectorAll('[data-apagar-janela]').forEach(function (b) {
      b.addEventListener('click', function () {
        ImoviaAuth.fetch('/visitas/disponibilidade/' + b.getAttribute('data-apagar-janela'), { method: 'DELETE' })
          .then(function () { carregar(); }).catch(function () { aviso('Não consegui apagar agora. Tente de novo.', 'alerta'); });
      });
    });
  }
  function render() { renderImoveis(); renderPendentes(); renderLista(); renderJanelas(); }

  function carregar() {
    return ImoviaAuth.fetch('/visitas').then(function (r) { return r.json(); }).then(function (d) {
      if (d.error) throw new Error(d.error);
      dados = d; render();
    }).catch(function (e) { aviso(e.message || 'Não consegui carregar as visitas agora.', 'alerta'); });
  }
  function mudarEstado(id, estado) {
    ImoviaAuth.fetch('/visitas/' + id, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: estado })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.error) { aviso(d.error, 'alerta'); return; }
      aviso('Visita ' + (ESTADOS[estado] || estado).toLowerCase() + '.');
      carregar();
    }).catch(function () { aviso('Não consegui atualizar agora. Tente de novo.', 'alerta'); });
  }
  function buscarHorarios() {
    var dia = document.getElementById('vDia').value;
    var box = document.getElementById('horarios');
    var ajuda = document.getElementById('horariosAjuda');
    box.innerHTML = '';
    if (!dia) { ajuda.textContent = 'Escolha o dia para ver os horários livres.'; return; }
    ajuda.textContent = 'Buscando horários livres…';
    ImoviaAuth.fetch('/visitas/disponibilidade?date=' + dia + '&duration=' + document.getElementById('vDuracao').value)
      .then(function (r) { return r.json(); }).then(function (d) {
        if (!d.windows || !d.windows.length) {
          ajuda.textContent = 'Você ainda não informou horários para esse dia. Digite o horário abaixo ou informe em Meus horários disponíveis.';
          return;
        }
        if (!d.slots.length) {
          ajuda.textContent = 'Nenhum horário livre nesse dia nas janelas informadas.';
          return;
        }
        ajuda.textContent = 'Horários livres nesse dia. Toque em um:';
        box.innerHTML = d.slots.map(function (h) {
          return '<button type="button" class="horario" data-hora="' + h + '">' + h + '</button>';
        }).join('');
        box.querySelectorAll('[data-hora]').forEach(function (b) {
          b.addEventListener('click', function () {
            box.querySelectorAll('.horario').forEach(function (x) { x.classList.remove('sel'); });
            b.classList.add('sel');
            document.getElementById('vHora').value = b.getAttribute('data-hora');
          });
        });
      }).catch(function () { ajuda.textContent = 'Não consegui buscar os horários agora. Digite o horário abaixo.'; });
  }

  document.getElementById('vDia').addEventListener('change', buscarHorarios);
  document.getElementById('vDuracao').addEventListener('change', buscarHorarios);
  document.getElementById('vResponsavelTipo').addEventListener('change', function () {
    document.getElementById('outraPessoa').hidden = this.value !== 'outra';
  });
  document.getElementById('formVisita').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var outra = document.getElementById('vResponsavelTipo').value === 'outra';
    var corpo = {
      client_name: document.getElementById('vNome').value.trim(),
      client_phone: document.getElementById('vTelefone').value.trim(),
      property_id: document.getElementById('vImovel').value || null,
      conversation_id: conversaAtual,
      visit_date: document.getElementById('vDia').value || null,
      visit_time: document.getElementById('vHora').value || null,
      duration_min: Number(document.getElementById('vDuracao').value),
      responsible_name: outra ? document.getElementById('vResponsavelNome').value.trim() : 'Adilielson Batista',
      responsible_phone: outra ? document.getElementById('vResponsavelTelefone').value.trim() : '',
      status: document.getElementById('vEstado').value,
      notes: document.getElementById('vObs').value.trim()
    };
    if (outra && !corpo.responsible_name) { aviso('Informe o nome de quem vai acompanhar a visita.', 'alerta'); return; }
    var btn = document.getElementById('salvarVisita');
    btn.disabled = true;
    ImoviaAuth.fetch('/visitas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo)
    }).then(function (r) { return r.json(); }).then(function (d) {
      btn.disabled = false;
      if (d.error) { aviso(d.error, 'alerta'); return; }
      conversaAtual = null;
      ev.target.reset();
      document.getElementById('outraPessoa').hidden = true;
      document.getElementById('horarios').innerHTML = '';
      aviso('Visita salva: ' + d.visit.client_name
        + (d.visit.visit_date ? ', ' + diaBonito(d.visit.visit_date).toLowerCase() : '')
        + (d.visit.visit_time ? ' às ' + d.visit.visit_time : '') + '.');
      carregar();
    }).catch(function () { btn.disabled = false; aviso('Não consegui salvar agora. Tente de novo.', 'alerta'); });
  });
  document.getElementById('formJanela').addEventListener('submit', function (ev) {
    ev.preventDefault();
    ImoviaAuth.fetch('/visitas/disponibilidade', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: document.getElementById('jDia').value,
        start_time: document.getElementById('jInicio').value,
        end_time: document.getElementById('jFim').value,
        kind: document.getElementById('jTipo').value
      })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.error) { aviso(d.error, 'alerta'); return; }
      aviso('Horário salvo. A IA já consulta essa janela antes de propor visita.');
      carregar(); buscarHorarios();
    }).catch(function () { aviso('Não consegui salvar o horário agora.', 'alerta'); });
  });

  carregar();
})();
