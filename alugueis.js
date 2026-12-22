const API = 'https://imovia-api.adilielson.workers.dev';
const $ = (s, el = document) => el.querySelector(s);
const money = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (s) => s ? new Date(s + 'T12:00:00').toLocaleDateString('pt-BR') : '·';

// Dinheiro intuitivo: digitar 2000 significa R$ 2.000,00. Aceita 2.000,50 e 2000.50.
function parseMoney(v) {
  let s = String(v ?? '').replace(/[^\d.,]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
function formatMoneyInput(input) {
  const n = parseMoney(input.value);
  input.value = n ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}
async function api(path, options = {}) {
  const r = await ImoviaAuth.fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...(options && options.headers) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
  return data;
}

let contracts = [];
let properties = [];

async function loadContracts() {
  const data = await api('/contracts');
  contracts = data.contracts || [];
  const ind = data.indicators || {};
  $('#indicators').innerHTML = `
    <div class="indicator"><span>Contratos ativos</span><strong>${ind.active_contracts ?? 0}</strong></div>
    <div class="indicator"><span>Aluguéis ativos por mês</span><strong>${money(ind.active_rent_total)}</strong></div>
    <div class="indicator"><span>Repasses em aberto</span><strong>${money(ind.open_transfers_total)}</strong></div>`;
  renderList();
}
function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const status = $('#statusFilter').value;
  const rows = contracts.filter((c) => (!status || c.status === status) &&
    (!q || [c.property_title, c.landlord_name, c.tenant_name].join(' ').toLowerCase().includes(q)));
  $('#listCount').textContent = rows.length + (rows.length === 1 ? ' contrato' : ' contratos');
  $('#contractList').innerHTML = rows.length ? rows.map((c) => `
    <article class="contractItem">
      <div><h3>${esc(c.property_title)}</h3>
      <p class="muted">Locador: ${esc(c.landlord_name || '·')} · Locatário: ${esc(c.tenant_name || '·')}<br>
      ${fmtDate(c.start_date)} até ${fmtDate(c.end_date)} · Aluguel de ${money(c.rent)}</p></div>
      <div><span class="badge ${c.status === 'Ativo' ? '' : 'off'}">${esc(c.status)}</span>
      <p><button class="smallBtn" type="button" data-open="${c.id}">Ver contrato</button></p></div>
    </article>`).join('')
    : '<p class="muted">Nenhum contrato ainda. Toque em Novo contrato e crie o primeiro em uma tela só.</p>';
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openDetail(Number(b.dataset.open))));
}

async function loadProperties() {
  try {
    properties = await api('/properties');
    const sel = $('#propertySelect');
    for (const p of properties) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.title || ('Imóvel ' + p.id);
      sel.appendChild(opt);
    }
  } catch { properties = []; }
}

function formValues() {
  const f = new FormData($('#contractForm'));
  const get = (k) => String(f.get(k) || '').trim();
  return {
    kind: get('kind'), property_id: get('property_id') ? Number(get('property_id')) : null,
    property_title: get('property_title'), city: get('city'), district: get('district'),
    landlord: get('landlord'), landlord_document: get('landlord_document'), landlord_phone: get('landlord_phone'),
    tenant: get('tenant'), tenant_document: get('tenant_document'), tenant_phone: get('tenant_phone'),
    guarantor: get('guarantor'), guarantor_document: get('guarantor_document'), guarantor_phone: get('guarantor_phone'),
    start_date: get('start_date'), duration_value: Number(get('duration_value')) || 30, duration_unit: get('duration_unit'),
    rent: parseMoney(get('rent')), condo_fee: parseMoney(get('condo_fee')), iptu: parseMoney(get('iptu')),
    other_fees: parseMoney(get('other_fees')), adjustment_index: get('adjustment_index'),
    admin_fee_pct: Number(get('admin_fee_pct')) || 0, intermediation_pct: Number(get('intermediation_pct')) || 0,
    late_fee_pct: Number(get('late_fee_pct')) || 0, late_interest_pct: Number(get('late_interest_pct')) || 0,
    termination_fee_months: Number(get('termination_fee_months')) || 0,
    termination_waiver_months: Number(get('termination_waiver_months')) || 0,
    payment_method: get('payment_method'), due_day: Number(get('due_day')) || 10,
    transfer_day: Number(get('transfer_day')) || 15, guaranteed_transfer: f.get('guaranteed_transfer') === 'on',
    guarantee_type: get('guarantee_type'), guarantee_amount: parseMoney(get('guarantee_amount')),
    guarantee_insurer: get('guarantee_insurer'), guarantee_policy: get('guarantee_policy'), notes: get('notes'),
  };
}
function firstDuePreview(startStr, dueDay) {
  if (!startStr) return null;
  const start = new Date(startStr + 'T12:00:00');
  const make = (y, m) => new Date(y, m, Math.min(dueDay, new Date(y, m + 1, 0).getDate()));
  let cand = make(start.getFullYear(), start.getMonth());
  if (cand < new Date(start.getFullYear(), start.getMonth(), start.getDate()))
    cand = make(start.getFullYear(), start.getMonth() + 1);
  return cand;
}
function endPreview(v) {
  if (!v.start_date) return null;
  const d = new Date(v.start_date + 'T12:00:00');
  if (v.duration_unit === 'dias') d.setDate(d.getDate() + v.duration_value);
  else if (v.duration_unit === 'anos') d.setFullYear(d.getFullYear() + v.duration_value);
  else d.setMonth(d.getMonth() + v.duration_value);
  d.setDate(d.getDate() - 1);
  return d;
}
function renderPreview() {
  const v = formValues();
  const invoice = v.rent + v.condo_fee + v.iptu + v.other_fees;
  const admin = v.rent * v.admin_fee_pct / 100;
  const net = v.rent - admin;
  const intermediation = v.rent * v.intermediation_pct / 100;
  const due = firstDuePreview(v.start_date, v.due_day);
  const end = endPreview(v);
  $('#preview').innerHTML = `<h3>Prévia financeira</h3><dl>
    <div><dt>Parcela mensal do locatário</dt><dd>${money(invoice)}</dd></div>
    <div><dt>Repasse líquido ao locador</dt><dd>${money(net)}</dd></div>
    <div><dt>Taxa de administração</dt><dd>${money(admin)}</dd></div>
    <div><dt>Intermediação única</dt><dd>${money(intermediation)}</dd></div>
    <div><dt>Primeiro vencimento</dt><dd>${due ? due.toLocaleDateString('pt-BR') : '·'}</dd></div>
    <div><dt>Término do contrato</dt><dd>${end ? end.toLocaleDateString('pt-BR') : '·'}</dd></div></dl>
    <p class="muted">Como calculamos: a parcela soma aluguel, condomínio, IPTU e outras taxas. O repasse parte do aluguel e desconta a administração. O primeiro vencimento nunca cai antes do início do contrato.</p>`;
  const hint = $('#guaranteeHint');
  if (v.guarantee_type === 'Caução') {
    const max = v.rent * 3;
    hint.textContent = v.guarantee_amount > max
      ? `Atenção: a caução de ${money(v.guarantee_amount)} passa do limite de 3 aluguéis, que é ${money(max)}.`
      : `Caução dentro do limite de 3 aluguéis, até ${money(max)}.`;
  } else if (v.guarantee_type === 'Seguro fiança') hint.textContent = 'No seguro fiança, informe a seguradora e o número da apólice.';
  else if (v.guarantee_type === 'Fiança') hint.textContent = 'Na fiança, o fiador fica vinculado ao contrato pelo nome informado acima.';
  else hint.textContent = '';
  try { localStorage.setItem('imovia.alugueis.rascunho', JSON.stringify(Object.fromEntries(new FormData($('#contractForm'))))); } catch {}
}
function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem('imovia.alugueis.rascunho') || '{}');
    for (const [k, val] of Object.entries(draft)) {
      const el = document.querySelector(`#contractForm [name="${k}"]`);
      if (el && el.type !== 'checkbox') el.value = val;
    }
  } catch {}
  const start = document.querySelector('[name="start_date"]');
  if (start && !start.value) start.value = new Date().toISOString().slice(0, 10);
}

async function submitContract(ev) {
  ev.preventDefault();
  const v = formValues();
  const err = $('#formError');
  err.textContent = '';
  if (v.guarantee_type === 'Caução' && v.guarantee_amount > v.rent * 3) {
    err.textContent = 'A caução não pode passar de 3 meses de aluguel.'; return;
  }
  if (v.guarantee_type === 'Seguro fiança' && !v.guarantee_policy) {
    err.textContent = 'Informe o número da apólice do seguro fiança.'; return;
  }
  const btn = $('#submitBtn');
  btn.disabled = true; btn.textContent = 'Criando contrato…';
  try {
    let propertyId = v.property_id;
    if (!propertyId) {
      const created = await api('/properties', { method: 'POST', body: JSON.stringify({
        agent_id: 1, title: v.property_title, purpose: 'Locação', price: v.rent,
        condo_fee: v.condo_fee, iptu: v.iptu, city: v.city || null, district: v.district || null,
        status: 'Alugado', authorized: 0 }) });
      propertyId = created.id;
    }
    await api('/owners', { method: 'POST', body: JSON.stringify({ agent_id: 1, name: v.landlord, document: v.landlord_document || null, phone: v.landlord_phone || null }) }).catch(() => null);
    await api('/tenants', { method: 'POST', body: JSON.stringify({ agent_id: 1, name: v.tenant, document: v.tenant_document || null, phone: v.tenant_phone || null }) }).catch(() => null);
    const parties = [
      { role: 'locador', name: v.landlord, document: v.landlord_document, phone: v.landlord_phone, share_pct: 100, is_main: 1 },
      { role: 'locatario', name: v.tenant, document: v.tenant_document, phone: v.tenant_phone },
    ];
    if (v.guarantor) parties.push({ role: 'fiador', name: v.guarantor, document: v.guarantor_document, phone: v.guarantor_phone });
    const detail = await api('/contracts', { method: 'POST', body: JSON.stringify({
      agent_id: 1, property_id: propertyId, property_title: v.property_title, kind: v.kind,
      start_date: v.start_date, duration_value: v.duration_value, duration_unit: v.duration_unit,
      rent: v.rent, condo_fee: v.condo_fee, iptu: v.iptu, other_fees: v.other_fees,
      adjustment_index: v.adjustment_index, admin_fee_pct: v.admin_fee_pct,
      intermediation_pct: v.intermediation_pct, late_fee_pct: v.late_fee_pct,
      late_interest_pct: v.late_interest_pct, termination_fee_months: v.termination_fee_months,
      termination_waiver_months: v.termination_waiver_months, due_day: v.due_day,
      transfer_day: v.transfer_day, payment_method: v.payment_method,
      guaranteed_transfer: v.guaranteed_transfer, notes: v.notes, parties,
      guarantee: { type: v.guarantee_type, amount: v.guarantee_amount, insurer: v.guarantee_insurer, policy_number: v.guarantee_policy },
    }) });
    try { localStorage.removeItem('imovia.alugueis.rascunho'); } catch {}
    $('#formSection').hidden = true;
    await loadContracts();
    renderDetail(detail);
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Finalizar contrato';
  }
}

let currentDetail = null;
async function openDetail(id) {
  const detail = await api('/contracts/' + id);
  renderDetail(detail);
}
function table(headers, rows) {
  return `<div class="tableWrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function renderDetail(detail) {
  currentDetail = detail;
  const c = detail.contract;
  const sec = $('#detailSection');
  sec.hidden = false;
  const party = (role) => detail.parties.filter((p) => p.role === role).map((p) => esc(p.name)).join(', ') || '·';
  const guarantee = detail.guarantees[0];
  sec.innerHTML = `
  <div class="sectitle"><h2>${esc(c.property_title)}</h2><span class="badge ${c.status === 'Ativo' ? '' : 'off'}">${esc(c.status)}</span></div>
  <p class="muted">Locador: ${party('locador')} · Locatário: ${party('locatario')} · Fiador: ${party('fiador')}<br>
  ${esc(c.kind)} · ${fmtDate(c.start_date)} até ${fmtDate(c.end_date)} · Reajuste pelo ${esc(c.adjustment_index)}<br>
  Garantia: ${guarantee ? esc(guarantee.type) + (guarantee.amount ? ' de ' + money(guarantee.amount) : '') : 'Sem garantia'} · Cobrança por ${esc(c.payment_method)}, vencimento todo dia ${c.due_day}, repasse todo dia ${c.transfer_day}</p>
  <aside class="preview"><h3>Memória de cálculo</h3><dl>
    <div><dt>Parcela mensal</dt><dd>${money(detail.calculation.monthly_invoice)}</dd></div>
    <div><dt>Repasse líquido</dt><dd>${money(detail.calculation.transfer_net_monthly)}</dd></div>
    <div><dt>Administração mensal</dt><dd>${money(detail.calculation.admin_fee_monthly)}</dd></div>
    <div><dt>Intermediação</dt><dd>${money(detail.calculation.intermediation)}</dd></div></dl>
    <p class="muted">${esc(detail.calculation.explanation)}</p></aside>
  <div class="tabs" role="tablist">
    ${['Resumo', 'Minuta', 'Vistoria e Chaves', 'Régua', 'Lançamentos', 'Faturas', 'Repasses'].map((t, i) => `<button type="button" role="tab" data-tab="${t}" aria-selected="${i === 0}">${t}</button>`).join('')}
  </div>
  <div id="tabBody"></div>
  <div class="grid">
    <label>Simular atraso em dias<input id="lateDays" type="number" min="0" value="10"></label>
    <label>&nbsp;<button class="smallBtn" type="button" id="lateBtn">Simular multa e juros</button></label>
  </div>
  <p id="lateResult" class="muted" aria-live="polite"></p>
  ${c.status === 'Ativo' ? '<button class="ghost danger" type="button" id="cancelBtn">Cancelar contrato</button>' : ''}
  <button class="ghost" type="button" id="closeDetail">Voltar para a lista</button>`;
  sec.scrollIntoView({ behavior: 'smooth' });
  const showTab = (name) => {
    sec.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    const body = $('#tabBody', sec);
    if (name === 'Resumo') {
      body.innerHTML = `<p>Aluguel de ${money(c.rent)}, condomínio de ${money(c.condo_fee)}, IPTU de ${money(c.iptu)} e outras taxas de ${money(c.other_fees)}.<br>
      Multa por atraso de ${c.late_fee_pct}% e juros de ${c.late_interest_pct}% ao mês, proporcionais aos dias de atraso.<br>
      Multa rescisória de ${c.termination_fee_months} meses de aluguel, com dispensa após ${c.termination_waiver_months} meses.</p>`;
    } else if (name === 'Minuta') {
      body.innerHTML = '<p class="muted">Carregando minuta…</p>';
      window.ImoviaP1.renderMinuta(detail, body);
    } else if (name === 'Vistoria e Chaves') {
      body.innerHTML = '<p class="muted">Carregando vistoria e chaves…</p>';
      window.ImoviaP1.renderVistoria(detail, body);
    } else if (name === 'Régua') {
      body.innerHTML = '<p class="muted">Carregando régua de cobrança…</p>';
      window.ImoviaP1.renderRegua(detail, body);
    } else if (name === 'Lançamentos') {
      body.innerHTML = table(['Categoria', 'Responsável', 'Competência', 'Valor'], detail.charges.map((x) =>
        `<tr><td>${esc(x.category)}</td><td>${esc(x.party_role)}</td><td>${esc(x.competence || '·')}</td><td>${money(x.amount)}</td></tr>`).join(''))
        + `<form id="chargeForm" class="grid">
          <label>Categoria<input name="category" required placeholder="Exemplo: reparo, desconto, multa"></label>
          <label>Valor<input name="amount" class="money" inputmode="decimal" required placeholder="0,00"></label>
          <label>Responsável<select name="party_role"><option value="locatario">Locatário</option><option value="locador">Locador</option><option value="imobiliaria">Imobiliária</option><option value="corretor">Corretor</option></select></label>
          <label>Competência<input name="competence" placeholder="2027-01"></label>
          <label>&nbsp;<button class="smallBtn" type="submit">Adicionar lançamento</button></label></form>`;
      $('#chargeForm', sec).addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const f = new FormData(ev.target);
        await api(`/contracts/${c.id}/charges`, { method: 'POST', body: JSON.stringify({
          category: f.get('category'), amount: parseMoney(f.get('amount')),
          party_role: f.get('party_role'), competence: f.get('competence') || null, direction: 'debito' }) });
        openDetail(c.id);
      });
    } else if (name === 'Faturas') {
      body.innerHTML = table(['Vencimento', 'Competência', 'Valor', 'Status', 'Ação'], detail.invoices.map((i) =>
        `<tr><td>${fmtDate(i.due_date)}</td><td>${esc(i.competence)}</td><td>${money(i.paid_amount || i.amount)}</td><td>${esc(i.status)}${i.days_late ? `, ${i.days_late} dias de atraso` : ''}</td>
        <td>${i.status === 'Aberta' ? `<button class="smallBtn" type="button" data-pay-invoice="${i.id}">Registrar pagamento</button>` : '·'}</td></tr>`).join(''));
      body.querySelectorAll('[data-pay-invoice]').forEach((b) => b.addEventListener('click', async () => {
        await api(`/invoices/${b.dataset.payInvoice}/pay`, { method: 'POST', body: JSON.stringify({}) });
        await loadContracts(); openDetail(c.id);
      }));
    } else {
      body.innerHTML = table(['Repasse', 'Competência', 'Aluguel', 'Administração', 'Líquido', 'Status', 'Ação'], detail.transfers.map((t) =>
        `<tr><td>${fmtDate(t.due_date)}</td><td>${esc(t.competence)}</td><td>${money(t.gross_amount)}</td><td>${money(t.admin_fee_amount)}</td><td><b>${money(t.net_amount)}</b></td><td>${esc(t.status)}</td>
        <td>${t.status === 'Pendente' ? `<button class="smallBtn" type="button" data-pay-transfer="${t.id}">Marcar pago</button>` : '·'}</td></tr>`).join(''));
      body.querySelectorAll('[data-pay-transfer]').forEach((b) => b.addEventListener('click', async () => {
        await api(`/transfers/${b.dataset.payTransfer}/pay`, { method: 'POST', body: JSON.stringify({}) });
        await loadContracts(); openDetail(c.id);
      }));
    }
  };
  sec.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  showTab('Resumo');
  $('#lateBtn', sec).addEventListener('click', async () => {
    const r = await api(`/contracts/${c.id}/late-simulation`, { method: 'POST', body: JSON.stringify({ days_late: Number($('#lateDays', sec).value) || 0 }) });
    $('#lateResult', sec).textContent = `Parcela de ${money(r.amount)} com ${r.days_late} dia(s) de atraso: multa de ${money(r.late_fee_amount)}, juros de ${money(r.interest_amount)}, total de ${money(r.total_due)}. ${r.explanation}`;
  });
  const cancel = $('#cancelBtn', sec);
  if (cancel) cancel.addEventListener('click', async () => {
    if (!confirm('Cancelar este contrato? Faturas abertas e repasses pendentes serão cancelados.')) return;
    const d = await api(`/contracts/${c.id}/cancel`, { method: 'POST', body: JSON.stringify({}) });
    await loadContracts(); renderDetail(d);
  });
  $('#closeDetail', sec).addEventListener('click', () => { sec.hidden = true; $('#listSection').scrollIntoView({ behavior: 'smooth' }); });
}

document.addEventListener('DOMContentLoaded', async () => {
  restoreDraft();
  renderPreview();
  $('#contractForm').addEventListener('input', renderPreview);
  document.querySelectorAll('.money').forEach((input) => input.addEventListener('blur', () => { formatMoneyInput(input); renderPreview(); }));
  $('#propertySelect').addEventListener('change', (ev) => {
    const p = properties.find((x) => x.id === Number(ev.target.value));
    if (!p) return;
    const set = (name, val) => { const el = document.querySelector(`[name="${name}"]`); if (el && val != null) el.value = val; };
    set('property_title', p.title || '');
    set('rent', p.price ? Number(p.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    set('condo_fee', p.condo_fee ? Number(p.condo_fee).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    set('iptu', p.iptu ? Number(p.iptu).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    renderPreview();
  });
  $('#contractForm').addEventListener('submit', submitContract);
  $('#newContractBtn').addEventListener('click', () => { $('#formSection').hidden = false; $('#formSection').scrollIntoView({ behavior: 'smooth' }); });
  $('#closeForm').addEventListener('click', () => { $('#formSection').hidden = true; });
  $('#reguaBtn').addEventListener('click', () => { $('#reguaSection').hidden = false; $('#reguaSection').scrollIntoView({ behavior: 'smooth' }); window.ImoviaP1.renderRegua(null, $('#reguaBody')); });
  $('#closeRegua').addEventListener('click', () => { $('#reguaSection').hidden = true; });
  $('#search').addEventListener('input', renderList);
  $('#statusFilter').addEventListener('change', renderList);
  try { await loadContracts(); } catch (e) { $('#contractList').innerHTML = `<p class="error">${esc(e.message)}</p>`; }
  loadProperties();
});
