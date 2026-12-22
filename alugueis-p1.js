// Imovia aluguéis P1: minuta, vistoria e chaves, régua de cobrança sem disparo real.
// Usa utilidades de alugueis.js: API, $, money, esc, fmtDate, api.
const p1Party = (detail, role) => detail.parties.find((p) => p.role === role) || {};
const p1MissingMark = (label) => '[' + label + ' a preencher]';
function p1Val(value, label, missing) {
  if (value == null || String(value).trim() === '') { missing.push(label); return p1MissingMark(label); }
  return String(value);
}
function p1PrintWindow(title, bodyHtml) {
  const w = window.open('', '_blank');
  if (!w) { alert('Permita a abertura de janela para gerar o documento. Na janela, use Imprimir e Salvar como PDF.'); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>body{font-family:Georgia,serif;color:#17211d;max-width:760px;margin:40px auto;padding:0 24px;line-height:1.65}
  header{border-bottom:3px solid #164f45;padding-bottom:12px;margin-bottom:24px}header b{font-family:Arial,sans-serif;font-size:26px;color:#164f45}
  h1{font-size:22px;text-align:center}h2{font-size:16px;margin:22px 0 6px}p{text-align:justify;margin:6px 0}
  .missing{background:#fff3cd;padding:0 4px}.sign{display:grid;grid-template-columns:1fr 1fr;gap:48px;margin-top:64px}
  .sign div{border-top:1px solid #333;padding-top:8px;text-align:center;font-size:14px}
  table{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px}td,th{border:1px solid #bbb;padding:7px;text-align:left}
  img{max-width:220px;margin:6px;border-radius:8px}@media print{body{margin:0}}</style></head>
  <body><header><b>Imobri.</b><div>Gestão de aluguéis</div></header>${bodyHtml}
  <script>window.onload=function(){setTimeout(function(){window.print()},350)}<\/script></body></html>`);
  w.document.close();
}
const p1HighlightMissing = (text) => esc(text).replace(/\[([^\]]+ a preencher)\]/g, '<span class="missing">[$1]</span>');

function p1DefaultClauses(detail) {
  const c = detail.contract;
  const missing = [];
  const locador = p1Party(detail, 'locador');
  const locatario = p1Party(detail, 'locatario');
  const fiador = p1Party(detail, 'fiador');
  const garantia = detail.guarantees[0] || {};
  const parcela = money(detail.calculation.monthly_invoice);
  const comercial = c.kind === 'Comercial';
  const clauses = [
    { title: 'Cláusula primeira · Das partes', text:
      `LOCADOR: ${p1Val(locador.name, 'nome do locador', missing)}, documento ${p1Val(locador.document, 'documento do locador', missing)}. LOCATÁRIO: ${p1Val(locatario.name, 'nome do locatário', missing)}, documento ${p1Val(locatario.document, 'documento do locatário', missing)}.${fiador.name ? ` FIADOR: ${fiador.name}, documento ${p1Val(fiador.document, 'documento do fiador', missing)}.` : ''} Corretor responsável pela intermediação, CRECI ${p1Val(c.agent_creci, 'CRECI do corretor', missing)}.` },
    { title: 'Cláusula segunda · Do objeto', text:
      `O objeto deste contrato é a locação ${comercial ? 'comercial' : 'residencial'} do imóvel ${p1Val(c.property_title, 'descrição do imóvel', missing)}, endereço ${p1Val(c.property_address, 'endereço completo do imóvel', missing)}, que o locatário declara conhecer e receber no estado registrado no termo de vistoria de entrada.` },
    { title: 'Cláusula terceira · Do prazo', text:
      `A locação tem início em ${fmtDate(c.start_date)} e término em ${fmtDate(c.end_date)}, pelo prazo de ${c.duration_value} ${c.duration_unit}. Findo o prazo, a permanência do locatário depende de acordo escrito entre as partes.` },
    { title: 'Cláusula quarta · Do aluguel e dos encargos', text:
      `O aluguel mensal é de ${money(c.rent)}, acrescido de condomínio de ${money(c.condo_fee)}, IPTU mensal de ${money(c.iptu)} e outras taxas de ${money(c.other_fees)}, totalizando a parcela mensal de ${parcela}. O pagamento vence todo dia ${c.due_day} de cada mês, por ${c.payment_method}.` },
    { title: 'Cláusula quinta · Do reajuste', text:
      c.adjustment_index === 'Sem reajuste'
        ? 'As partes acordam que não haverá reajuste automático do aluguel durante a vigência, salvo acordo escrito.'
        : `O aluguel será reajustado a cada 12 meses pela variação acumulada do ${c.adjustment_index}, ou por índice oficial que venha a substituí lo, mediante comunicação ao locatário.` },
    { title: 'Cláusula sexta · Da garantia', text:
      garantia.type
        ? `A garantia desta locação é ${garantia.type}${garantia.amount ? ', no valor de ' + money(garantia.amount) : ''}${garantia.insurer ? ', seguradora ' + garantia.insurer : ''}${garantia.policy_number ? ', apólice ' + garantia.policy_number : ''}. A garantia responde pelos débitos do locatário até a entrega definitiva das chaves.`
        : 'Esta locação é firmada sem garantia, por acordo expresso entre as partes.' },
    { title: 'Cláusula sétima · Do atraso', text:
      `Em caso de atraso, incidirá multa de ${c.late_fee_pct}% sobre o valor devido, uma única vez após o vencimento, e juros de mora de ${c.late_interest_pct}% ao mês, proporcionais aos dias de atraso.` },
    { title: 'Cláusula oitava · Das obrigações do locatário', text:
      'O locatário obriga se a pagar pontualmente o aluguel e os encargos, conservar o imóvel, permitir vistoria mediante aviso prévio, não sublocar nem ceder o imóvel sem autorização escrita e devolvê lo no estado recebido, ressalvado o desgaste natural do uso regular.' },
    { title: 'Cláusula nona · Das obrigações do locador', text:
      'O locador obriga se a entregar o imóvel em condições de uso, garantir o uso pacífico durante a locação e responder pelos reparos estruturais e por defeitos anteriores à entrega, comunicados pelo locatário.' },
    { title: 'Cláusula décima · Da rescisão', text:
      `A rescisão antecipada pelo locatário sujeita o locatário à multa de ${c.termination_fee_months} meses de aluguel, proporcional ao tempo restante, com dispensa após ${c.termination_waiver_months} meses de vigência, além dos débitos existentes e dos reparos apurados na vistoria de saída.` },
    { title: 'Cláusula décima primeira · Da vistoria e das chaves', text:
      'A entrega e a devolução do imóvel serão registradas em termo de vistoria com fotos e leitura dos medidores, e em termo de chaves com a quantidade de chaves e controles, assinados pelas partes.' },
    { title: 'Cláusula décima segunda · Disposições finais', text:
      `As partes elegem o foro da comarca de ${p1Val(c.property_city, 'cidade do foro', missing)} para dirimir questões deste contrato. E, por estarem de acordo, assinam o presente instrumento em duas vias de igual teor.` },
  ];
  return { clauses, missing: [...new Set(missing)] };
}

async function p1RenderMinuta(detail, body) {
  const c = detail.contract;
  let saved = [];
  try { saved = await api(`/contracts/${c.id}/documents`); } catch {}
  const latest = saved[0];
  const base = latest && latest.clauses && latest.clauses.length
    ? { clauses: latest.clauses, missing: latest.missing || [] }
    : p1DefaultClauses(detail);
  body.innerHTML = `
    <p class="muted">Revise e edite as cláusulas. Variáveis sem valor aparecem destacadas como a preencher, nunca inventadas.
    Ao gerar, abre a janela de impressão do navegador: escolha Salvar como PDF para baixar o arquivo, ou imprima direto.
    ${latest ? `Última minuta registrada: versão ${latest.version}, em ${esc(String(latest.created_at || '').slice(0, 10).split('-').reverse().join('/'))}.` : 'Nenhuma minuta registrada ainda neste contrato.'}</p>
    ${base.missing.length ? `<p class="error">Faltam preencher: ${base.missing.map(esc).join(', ')}.</p>` : ''}
    <div id="clauseList">${base.clauses.map((cl, i) => `
      <details ${i < 2 ? 'open' : ''}><summary>${esc(cl.title)}</summary>
      <label>Título<input data-clause-title="${i}" value="${esc(cl.title)}"></label>
      <label>Texto da cláusula<textarea data-clause-text="${i}" rows="5">${esc(cl.text)}</textarea></label>
      <p><button class="ghost danger" type="button" data-remove-clause="${i}">Remover cláusula</button></p></details>`).join('')}
    </div>
    <p><button class="smallBtn" type="button" id="addClause">Adicionar cláusula</button></p>
    <p id="minutaStatus" class="muted" aria-live="polite"></p>
    <div class="actions"><button class="primary" type="button" id="saveMinuta">Salvar versão da minuta</button>
    <button class="primary" type="button" id="pdfMinuta">Gerar PDF da minuta</button></div>`;
  const collect = () => [...body.querySelectorAll('[data-clause-text]')].map((ta) => ({
    title: body.querySelector(`[data-clause-title="${ta.dataset.clauseText}"]`).value.trim(),
    text: ta.value.trim(),
  })).filter((cl) => cl.title || cl.text);
  body.querySelectorAll('[data-remove-clause]').forEach((b) => b.addEventListener('click', () => {
    b.closest('details').remove();
  }));
  $('#addClause', body).addEventListener('click', () => {
    const i = Date.now();
    const d = document.createElement('details');
    d.open = true;
    d.innerHTML = `<summary>Nova cláusula</summary><label>Título<input data-clause-title="${i}" value="Nova cláusula"></label>
      <label>Texto da cláusula<textarea data-clause-text="${i}" rows="5"></textarea></label>`;
    $('#clauseList', body).appendChild(d);
  });
  const save = async () => {
    const clauses = collect();
    const missing = [...new Set(clauses.flatMap((cl) => [...cl.text.matchAll(/\[([^\]]+) a preencher\]/g)].map((m) => m[1])))];
    const r = await api(`/contracts/${c.id}/documents`, { method: 'POST', body: JSON.stringify({
      kind: 'minuta', title: 'Minuta de contrato de locação ' + c.kind.toLowerCase(), clauses, missing }) });
    $('#minutaStatus', body).textContent = `Minuta registrada como versão ${r.version}.`;
    return { clauses, missing, version: r.version };
  };
  $('#saveMinuta', body).addEventListener('click', async () => { try { await save(); } catch (e) { $('#minutaStatus', body).textContent = e.message; } });
  $('#pdfMinuta', body).addEventListener('click', async () => {
    try {
      const { clauses, version } = await save();
      const locador = p1Party(detail, 'locador'); const locatario = p1Party(detail, 'locatario'); const fiador = p1Party(detail, 'fiador');
      p1PrintWindow('Minuta de contrato de locação', `
        <h1>Contrato de locação ${esc(c.kind.toLowerCase())}</h1>
        <p>Minuta versão ${version}, gerada pelo Imobri em ${new Date().toLocaleDateString('pt-BR')}. Imóvel: ${esc(c.property_title)}.</p>
        ${clauses.map((cl) => `<h2>${esc(cl.title)}</h2><p>${p1HighlightMissing(cl.text)}</p>`).join('')}
        <div class="sign"><div>${esc(locador.name || 'Locador')}<br>Locador</div>
        <div>${esc(locatario.name || 'Locatário')}<br>Locatário</div>
        ${fiador.name ? `<div>${esc(fiador.name)}<br>Fiador</div>` : ''}
        <div>Corretor responsável${c.agent_creci ? '<br>CRECI ' + esc(c.agent_creci) : ''}</div></div>`);
    } catch (e) { $('#minutaStatus', body).textContent = e.message; }
  });
}

async function p1CompressPhoto(file) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 900000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

async function p1RenderVistoria(detail, body) {
  const c = detail.contract;
  let inspections = []; let keyTerms = [];
  try { inspections = await api(`/contracts/${c.id}/inspections`); } catch {}
  try { keyTerms = await api(`/contracts/${c.id}/key-terms`); } catch {}
  const entrada = inspections.find((i) => i.kind === 'entrada');
  const saida = inspections.find((i) => i.kind === 'saida');
  const rooms = [...new Set([...(entrada?.items || []), ...(saida?.items || [])].map((i) => i.room))];
  const itemOf = (ins, room) => (ins?.items || []).find((i) => i.room === room);
  body.innerHTML = `
    <h3>Vistorias registradas</h3>
    ${inspections.length ? inspections.map((ins) => `<article class="contractItem"><div>
      <h3>Vistoria de ${ins.kind === 'entrada' ? 'entrada' : 'saída'} · ${fmtDate(ins.inspection_date)}</h3>
      <p class="muted">Responsável: ${esc(ins.responsible || '·')} · Água: ${esc(ins.water_meter || '·')} · Luz: ${esc(ins.electricity_meter || '·')} · Gás: ${esc(ins.gas_meter || '·')}<br>
      ${(ins.items || []).map((i) => `${esc(i.room)}: ${esc(i.condition || '·')}${i.notes ? ', ' + esc(i.notes) : ''}`).join('<br>')}</p>
      <div>${(ins.photos || []).map((p) => `<img class="thumb" data-auth-src="${esc(p.url)}" alt="Foto da vistoria ${esc(p.filename || '')}">`).join('')}</div></div>
      <div><button class="smallBtn" type="button" data-print-inspection="${ins.id}">PDF da vistoria</button></div></article>`).join('')
      : '<p class="muted">Nenhuma vistoria ainda. Registre a vistoria de entrada na entrega do imóvel.</p>'}
    ${entrada && saida ? `<h3>Comparativo entrada e saída</h3><div class="tableWrap"><table>
      <thead><tr><th>Ambiente</th><th>Entrada</th><th>Saída</th></tr></thead><tbody>
      ${rooms.map((room) => `<tr><td>${esc(room)}</td><td>${esc(itemOf(entrada, room)?.condition || '·')}${itemOf(entrada, room)?.notes ? ', ' + esc(itemOf(entrada, room).notes) : ''}</td>
      <td>${esc(itemOf(saida, room)?.condition || '·')}${itemOf(saida, room)?.notes ? ', ' + esc(itemOf(saida, room).notes) : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
    <details open><summary>Nova vistoria</summary>
    <form id="inspectionForm"><div class="grid">
      <label>Tipo<select name="kind"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
      <label>Data<input name="inspection_date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
      <label>Responsável<input name="responsible" placeholder="Quem fez a vistoria"></label>
      <label>Medidor de água<input name="water_meter" placeholder="Leitura atual"></label>
      <label>Medidor de luz<input name="electricity_meter" placeholder="Leitura atual"></label>
      <label>Medidor de gás<input name="gas_meter" placeholder="Leitura atual, se houver"></label>
    </div>
    <div id="roomRows"></div>
    <p><button class="smallBtn" type="button" id="addRoom">Adicionar ambiente</button></p>
    <label>Fotos da vistoria, até 2 MB cada após compressão automática
      <input name="photos" type="file" accept="image/*" multiple></label>
    <label>Observações gerais<textarea name="notes" rows="2"></textarea></label>
    <p id="inspectionStatus" class="muted" aria-live="polite"></p>
    <button class="primary" type="submit">Registrar vistoria</button></form></details>

    <h3>Termos de chaves</h3>
    ${keyTerms.length ? keyTerms.map((t) => `<article class="contractItem"><div>
      <h3>${t.kind === 'entrega' ? 'Entrega' : 'Devolução'} de chaves · ${fmtDate(t.term_date)}</h3>
      <p class="muted">${t.keys_count} chave(s), ${t.remotes_count} controle(s). ${esc(t.description || '')}<br>
      Entregue por ${esc(t.delivered_by || '·')}, recebido por ${esc(t.received_by || '·')}.</p></div>
      <div><button class="smallBtn" type="button" data-print-keys="${t.id}">PDF do termo</button></div></article>`).join('')
      : '<p class="muted">Nenhum termo de chaves registrado.</p>'}
    <details><summary>Novo termo de chaves</summary>
    <form id="keyForm"><div class="grid">
      <label>Tipo<select name="kind"><option value="entrega">Entrega</option><option value="devolucao">Devolução</option></select></label>
      <label>Data<input name="term_date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
      <label>Quantidade de chaves<input name="keys_count" type="number" min="0" value="2"></label>
      <label>Controles e tags<input name="remotes_count" type="number" min="0" value="0"></label>
      <label>Entregue por<input name="delivered_by" placeholder="Nome"></label>
      <label>Recebido por<input name="received_by" placeholder="Nome"></label>
      <label class="wide">Descrição<input name="description" placeholder="Exemplo: 2 chaves da porta, 1 da caixa de correio, 1 controle do portão"></label>
    </div><p id="keyStatus" class="muted" aria-live="polite"></p>
    <button class="primary" type="submit">Registrar termo de chaves</button></form></details>`;
  const roomRow = (room = '') => {
    const div = document.createElement('div');
    div.className = 'grid roomRow';
    div.innerHTML = `<label>Ambiente<input name="room" value="${esc(room)}" placeholder="Exemplo: sala, cozinha, banheiro"></label>
      <label>Estado<select name="condition"><option>Novo</option><option selected>Bom</option><option>Regular</option><option>Precisa de reparo</option></select></label>
      <label>Observação<input name="room_notes" placeholder="Pintura, piso, itens"></label>`;
    $('#roomRows', body).appendChild(div);
  };
  ['Sala', 'Cozinha', 'Banheiro', 'Quarto'].forEach(roomRow);
  $('#addRoom', body).addEventListener('click', () => roomRow());
  body.querySelectorAll('[data-print-inspection]').forEach((b) => b.addEventListener('click', () => {
    const ins = inspections.find((i) => i.id === Number(b.dataset.printInspection));
    p1PrintWindow('Termo de vistoria', `<h1>Termo de vistoria de ${ins.kind === 'entrada' ? 'entrada' : 'saída'}</h1>
      <p>Imóvel: ${esc(c.property_title)}. Data: ${fmtDate(ins.inspection_date)}. Responsável: ${esc(ins.responsible || '·')}.</p>
      <p>Medidores. Água: ${esc(ins.water_meter || '·')}. Luz: ${esc(ins.electricity_meter || '·')}. Gás: ${esc(ins.gas_meter || '·')}.</p>
      <table><thead><tr><th>Ambiente</th><th>Estado</th><th>Observação</th></tr></thead><tbody>
      ${(ins.items || []).map((i) => `<tr><td>${esc(i.room)}</td><td>${esc(i.condition || '·')}</td><td>${esc(i.notes || '')}</td></tr>`).join('')}</tbody></table>
      <p>${esc(ins.notes || '')}</p>
      <div>${(ins.photos || []).map((p) => `<img data-auth-src="${esc(p.url)}" alt="Foto da vistoria">`).join('')}</div>
      <div class="sign"><div>Locador</div><div>Locatário</div></div>`);
  }));
  body.querySelectorAll('[data-print-keys]').forEach((b) => b.addEventListener('click', () => {
    const t = keyTerms.find((x) => x.id === Number(b.dataset.printKeys));
    p1PrintWindow('Termo de chaves', `<h1>Termo de ${t.kind === 'entrega' ? 'entrega' : 'devolução'} de chaves</h1>
      <p>Imóvel: ${esc(c.property_title)}. Data: ${fmtDate(t.term_date)}.</p>
      <p>Foram ${t.kind === 'entrega' ? 'entregues' : 'devolvidas'} ${t.keys_count} chave(s) e ${t.remotes_count} controle(s). ${esc(t.description || '')}</p>
      <p>Entregue por ${esc(t.delivered_by || '·')} e recebido por ${esc(t.received_by || '·')}.</p>
      <div class="sign"><div>${esc(t.delivered_by || 'Quem entrega')}</div><div>${esc(t.received_by || 'Quem recebe')}</div></div>`);
  }));
  $('#inspectionForm', body).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const items = [...body.querySelectorAll('.roomRow')].map((row) => ({
      room: row.querySelector('[name="room"]').value.trim(),
      condition: row.querySelector('[name="condition"]').value,
      notes: row.querySelector('[name="room_notes"]').value.trim(),
    })).filter((i) => i.room);
    const status = $('#inspectionStatus', body);
    try {
      status.textContent = 'Registrando vistoria…';
      const r = await api(`/contracts/${c.id}/inspections`, { method: 'POST', body: JSON.stringify({
        kind: f.get('kind'), inspection_date: f.get('inspection_date'), responsible: f.get('responsible'),
        water_meter: f.get('water_meter'), electricity_meter: f.get('electricity_meter'),
        gas_meter: f.get('gas_meter'), notes: f.get('notes'), items }) });
      const files = [...ev.target.querySelector('[name="photos"]').files];
      if (files.length) {
        const form = new FormData();
        for (const file of files) form.append('photos', await p1CompressPhoto(file));
        const up = await ImoviaAuth.fetch(`/inspections/${r.id}/photos`, { method: 'POST', body: form });
        const data = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(data.error || 'A vistoria foi registrada, mas as fotos não subiram.');
      }
      status.textContent = 'Vistoria registrada.';
      p1RenderVistoria(detail, body);
    } catch (e) { status.textContent = e.message; }
  });
  $('#keyForm', body).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    try {
      await api(`/contracts/${c.id}/key-terms`, { method: 'POST', body: JSON.stringify({
        kind: f.get('kind'), term_date: f.get('term_date'), keys_count: Number(f.get('keys_count')) || 0,
        remotes_count: Number(f.get('remotes_count')) || 0, description: f.get('description'),
        delivered_by: f.get('delivered_by'), received_by: f.get('received_by') }) });
      p1RenderVistoria(detail, body);
    } catch (e) { $('#keyStatus', body).textContent = e.message; }
  });
}

const p1TimingLabel = (d) => d < 0 ? `${Math.abs(d)} dia(s) antes do vencimento` : d === 0 ? 'no dia do vencimento' : `${d} dia(s) depois do vencimento`;
async function p1RenderRegua(detail, body) {
  const c = detail ? detail.contract : null;
  let rules = []; let today = { items: [] }; let events = [];
  try { rules = await api('/collection-rules'); } catch {}
  try { today = await api('/collection-rules/today'); } catch {}
  if (c) { try { events = await api('/collection-events?contract_id=' + c.id); } catch {} }
  const openInvoice = detail ? detail.invoices.find((i) => i.status === 'Aberta') : null;
  const tenant = detail ? p1Party(detail, 'locatario') : {};
  const previewFor = (rule) => {
    if (!openInvoice) return 'Sem fatura aberta neste contrato para prévia.';
    return rule.message_template
      .replaceAll('{{nome}}', tenant.name || '[nome a preencher]')
      .replaceAll('{{valor}}', money(openInvoice.amount))
      .replaceAll('{{vencimento}}', fmtDate(openInvoice.due_date))
      .replaceAll('{{imovel}}', c.property_title)
      .replaceAll('{{competencia}}', openInvoice.competence);
  };
  const todayItems = c ? today.items.filter((i) => i.contract_id === c.id) : today.items;
  body.innerHTML = `
    <p class="preview"><b>Régua em modo prévia.</b> Nada é enviado por WhatsApp ou e-mail nesta fase.
    O botão registra a intenção para conferência. O disparo real só entra depois de uma ativação explícita sua.
    Contatos marcados TESTE ficam bloqueados automaticamente.</p>
    <h3>Regras de lembrete</h3>
    ${rules.length ? rules.map((r) => `<article class="contractItem"><div>
      <h3>${esc(r.name)} <span class="badge ${r.active ? '' : 'off'}">${r.active ? 'Ativa' : 'Desativada'}</span></h3>
      <p class="muted">${esc(r.channel)}, ${p1TimingLabel(r.timing_days)}.<br>${esc(r.message_template)}</p>
      ${c ? `<p class="muted"><b>Prévia com dados deste contrato:</b><br>${esc(previewFor(r))}</p>` : ''}</div>
      <div><button class="smallBtn" type="button" data-toggle-rule="${r.id}" data-active="${r.active}">${r.active ? 'Desativar' : 'Ativar'}</button></div></article>`).join('')
      : '<p class="muted">Nenhuma regra ainda. Crie a primeira abaixo, por exemplo 3 dias antes do vencimento.</p>'}
    <details ${rules.length ? '' : 'open'}><summary>Nova regra de cobrança</summary>
    <form id="ruleForm"><div class="grid">
      <label>Nome da regra<input name="name" required placeholder="Exemplo: Lembrete gentil"></label>
      <label>Canal<select name="channel"><option>WhatsApp</option><option>E-mail</option></select></label>
      <label>Quando, em dias do vencimento<input name="timing_days" type="number" value="-3">
        <span class="muted">Negativo é antes, zero é no dia, positivo é depois.</span></label>
      <label class="wide">Texto da mensagem, com variáveis {{nome}}, {{valor}}, {{vencimento}}, {{imovel}} e {{competencia}}
        <textarea name="message_template" rows="3" required>Olá, {{nome}}. Passando para lembrar que o aluguel de {{imovel}}, no valor de {{valor}}, vence em {{vencimento}}. Qualquer dúvida, me chama por aqui.</textarea></label>
    </div><p id="ruleStatus" class="muted" aria-live="polite"></p>
    <button class="primary" type="submit">Criar regra</button></form></details>
    <h3>Entrariam na régua hoje, ${fmtDate(today.date)}</h3>
    ${todayItems.length ? todayItems.map((i) => `<article class="contractItem"><div>
      <h3>${esc(i.property_title)}</h3>
      <p class="muted">${esc(i.rule_name)} por ${esc(i.channel)} para ${esc(i.tenant_name || '·')}, fatura de ${money(i.amount)} com vencimento em ${fmtDate(i.due_date)}.
      ${i.blocked_test ? '<b>Bloqueado por ser contato de teste.</b>' : ''}<br>${esc(i.message)}</p></div></article>`).join('')
      : '<p class="muted">Nenhuma fatura entra na régua hoje com as regras ativas.</p>'}
    ${todayItems.length ? '<p><button class="primary" type="button" id="registerPreview">Registrar intenções de hoje, sem enviar</button></p><p id="registerStatus" class="muted" aria-live="polite"></p>' : ''}
    ${c ? `<h3>Registros deste contrato</h3>
    ${events.length ? events.map((e) => `<p class="muted">${esc(String(e.scheduled_for || '').split('-').reverse().join('/'))} · ${esc(e.channel || '')} · ${e.status === 'bloqueado_teste' ? 'bloqueado por teste, não enviado' : 'prévia registrada, não enviada'}<br>${esc(e.message || '')}</p>`).join('')
      : '<p class="muted">Nenhuma intenção registrada ainda.</p>'}` : ''}`;
  body.querySelectorAll('[data-toggle-rule]').forEach((b) => b.addEventListener('click', async () => {
    await api('/collection-rules/' + b.dataset.toggleRule, { method: 'PUT',
      body: JSON.stringify({ active: b.dataset.active === '1' ? 0 : 1 }) });
    p1RenderRegua(detail, body);
  }));
  $('#ruleForm', body).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    try {
      await api('/collection-rules', { method: 'POST', body: JSON.stringify({
        name: f.get('name'), channel: f.get('channel'), timing_days: Number(f.get('timing_days')) || 0,
        message_template: f.get('message_template'), active: 1 }) });
      p1RenderRegua(detail, body);
    } catch (e) { $('#ruleStatus', body).textContent = e.message; }
  });
  const reg = $('#registerPreview', body);
  if (reg) reg.addEventListener('click', async () => {
    try {
      const r = await api('/collection-events/preview-register', { method: 'POST', body: JSON.stringify({ items: todayItems }) });
      $('#registerStatus', body).textContent = `${r.registered.length} intenção(ões) registrada(s). Nenhuma mensagem foi enviada.`;
      if (c) setTimeout(() => p1RenderRegua(detail, body), 900);
    } catch (e) { $('#registerStatus', body).textContent = e.message; }
  });
}

window.ImoviaP1 = { renderMinuta: p1RenderMinuta, renderVistoria: p1RenderVistoria, renderRegua: p1RenderRegua };
