const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...cors}});
const TABLES={agents:['name','creci','whatsapp','email','plan','verified'],cities:['name','uf'],districts:['city_id','name'],owners:['agent_id','name','phone','email','document','notes'],tenants:['agent_id','name','phone','email','document','notes'],properties:['agent_id','owner_id','tenant_id','city_id','district_id','title','type','purpose','price','city','district','address','zip','beds','baths','parking','area','condo_fee','iptu','due_day','description','authorized','status','confirmed_at'],leads:['property_id','agent_id','channel'],plans:['name','price_month','max_properties','highlights']};
// Modulo de gestao de alugueis do Imovia (P0). Inserido no Worker imovia-api.
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const parseDate = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fmtDate = (dt) => dt.toISOString().slice(0, 10);
const addDays = (dt, n) => { const x = new Date(dt); x.setUTCDate(x.getUTCDate() + n); return x; };
function addDuration(start, value, unit) {
  const x = new Date(start);
  if (unit === 'dias') x.setUTCDate(x.getUTCDate() + value);
  else if (unit === 'anos') x.setUTCFullYear(x.getUTCFullYear() + value);
  else x.setUTCMonth(x.getUTCMonth() + value);
  return addDays(x, -1);
}
function firstDue(start, dueDay) {
  let y = start.getUTCFullYear(), m = start.getUTCMonth();
  const make = (yy, mm) => { const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(); return new Date(Date.UTC(yy, mm, Math.min(dueDay, last))); };
  let cand = make(y, m);
  if (cand < start) { m += 1; if (m > 11) { m = 0; y += 1; } cand = make(y, m); }
  return cand;
}
function monthlyDates(first, count, day) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const base = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
    const last = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
    out.push(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Math.min(day, last))));
  }
  return out;
}
function lateCalc(amount, daysLate, feePct, interestPct) {
  const days = Math.max(0, Math.floor(Number(daysLate) || 0));
  const fee = days > 0 ? r2(amount * feePct / 100) : 0;
  const interest = days > 0 ? r2(amount * interestPct / 100 * days / 30) : 0;
  return { days_late: days, late_fee_amount: fee, interest_amount: interest, total_due: r2(amount + fee + interest),
    explanation: days === 0 ? 'Sem atraso: multa e juros zerados.' : `Multa de ${feePct}% uma unica vez apos o vencimento e juros de ${interestPct}% ao mes proporcionais a ${days} dia(s), divididos por 30.` };
}
async function contractDetail(env, id) {
  const contract = await env.DB.prepare(`SELECT c.*,a.name agent_name,a.creci agent_creci,p.address property_address,p.city property_city,p.district property_district FROM contracts c LEFT JOIN agents a ON a.id=c.agent_id LEFT JOIN properties p ON p.id=c.property_id WHERE c.id=?`).bind(id).first();
  if (!contract) return null;
  const q = async (sql) => (await env.DB.prepare(sql).bind(id).all()).results;
  const [parties, guarantees, charges, invoices, transfers] = await Promise.all([
    q('SELECT * FROM contract_parties WHERE contract_id=? ORDER BY id'),
    q('SELECT * FROM contract_guarantees WHERE contract_id=? ORDER BY id'),
    q('SELECT * FROM contract_charges WHERE contract_id=? ORDER BY id'),
    q('SELECT * FROM invoices WHERE contract_id=? ORDER BY due_date,id'),
    q('SELECT * FROM transfers WHERE contract_id=? ORDER BY due_date,id')]);
  const admin = r2(contract.rent * contract.admin_fee_pct / 100);
  return { contract, parties, guarantees, charges, invoices, transfers,
    calculation: { monthly_invoice: r2(contract.rent + contract.condo_fee + contract.iptu + contract.other_fees),
      intermediation: r2(contract.rent * contract.intermediation_pct / 100),
      admin_fee_monthly: admin,
      transfer_net_monthly: r2(contract.rent - admin),
      explanation: 'Fatura do locatario soma aluguel, condominio, IPTU e outras taxas. Repasse liquido parte do aluguel e desconta a taxa de administracao e outros descontos lancados. Condominio e IPTU nao entram no repasse ao proprietario.' } };
}
async function rentalsRoute(req, env, parts, url) {
  const method = req.method;
  const body = (method === 'POST' || method === 'PUT') ? await req.json().catch(() => ({})) : {};
  if (parts[0] === 'contracts' && !parts[1] && method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT c.*,
      (SELECT name FROM contract_parties p WHERE p.contract_id=c.id AND p.role='locador' ORDER BY p.is_main DESC,p.id LIMIT 1) landlord_name,
      (SELECT name FROM contract_parties p WHERE p.contract_id=c.id AND p.role='locatario' ORDER BY p.id LIMIT 1) tenant_name
      FROM contracts c ORDER BY c.id DESC`).all();
    const active = results.filter(c => c.status === 'Ativo');
    const open = await env.DB.prepare("SELECT COALESCE(SUM(net_amount),0) total FROM transfers WHERE status='Pendente'").first();
    return json({ contracts: results, indicators: { active_contracts: active.length,
      active_rent_total: r2(active.reduce((s, c) => s + c.rent, 0)), open_transfers_total: r2(open.total) } });
  }
  if (parts[0] === 'contracts' && !parts[1] && method === 'POST') {
    const rent = r2(body.rent), condo = r2(body.condo_fee), iptu = r2(body.iptu), other = r2(body.other_fees);
    if (!body.start_date || !(rent > 0)) return json({ error: 'Informe a data de inicio e o valor do aluguel.' }, 400);
    const durationValue = Math.max(1, Number(body.duration_value) || 30);
    const durationUnit = ['dias', 'meses', 'anos'].includes(body.duration_unit) ? body.duration_unit : 'meses';
    const guarantee = body.guarantee || {};
    if (guarantee.type === 'Caução' && r2(guarantee.amount) > r2(rent * 3))
      return json({ error: 'A caucao nao pode passar de 3 meses de aluguel.' }, 400);
    if (guarantee.type === 'Seguro fiança' && !guarantee.policy_number)
      return json({ error: 'Informe o numero da apolice do seguro fianca.' }, 400);
    const start = parseDate(body.start_date);
    const end = addDuration(start, durationValue, durationUnit);
    const dueDay = Math.min(28, Math.max(1, Number(body.due_day) || 10));
    const transferDay = Math.min(28, Math.max(1, Number(body.transfer_day) || 15));
    const adminPct = Number(body.admin_fee_pct ?? 10), interPct = Number(body.intermediation_pct ?? 50);
    const first = firstDue(start, dueDay);
    const months = durationUnit === 'dias' ? Math.max(1, Math.ceil(durationValue / 30))
      : durationUnit === 'anos' ? durationValue * 12 : durationValue;
    const count = Math.min(months, 120);
    const ins = await env.DB.prepare(`INSERT INTO contracts
      (agent_id,property_id,property_title,kind,status,start_date,duration_value,duration_unit,end_date,rent,condo_fee,iptu,other_fees,adjustment_index,admin_fee_pct,intermediation_pct,late_interest_pct,late_fee_pct,termination_fee_months,termination_waiver_months,due_day,transfer_day,payment_method,guaranteed_transfer,notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
      body.agent_id || 1, body.property_id || null, body.property_title || 'Imóvel sem título',
      body.kind || 'Residencial', 'Ativo', fmtDate(start), durationValue, durationUnit, fmtDate(end),
      rent, condo, iptu, other, body.adjustment_index || 'IPCA', adminPct, interPct,
      Number(body.late_interest_pct ?? 1), Number(body.late_fee_pct ?? 10),
      Number(body.termination_fee_months ?? 3), Number(body.termination_waiver_months ?? 12),
      dueDay, transferDay, body.payment_method || 'Pix', body.guaranteed_transfer ? 1 : 0, body.notes || null).run();
    const cid = ins.meta.last_row_id;
    for (const p of (body.parties || [])) {
      if (!p.name) continue;
      await env.DB.prepare(`INSERT INTO contract_parties (contract_id,role,name,document,phone,email,share_pct,is_main,notes) VALUES (?,?,?,?,?,?,?,?,?)`)
        .bind(cid, p.role || 'locatario', p.name, p.document || null, p.phone || null, p.email || null,
          p.share_pct ?? null, p.is_main ? 1 : 0, p.notes || null).run();
    }
    if (guarantee.type && guarantee.type !== 'Sem garantia') {
      await env.DB.prepare(`INSERT INTO contract_guarantees (contract_id,type,amount,insurer,policy_number,valid_from,valid_until,notes) VALUES (?,?,?,?,?,?,?,?)`)
        .bind(cid, guarantee.type, r2(guarantee.amount), guarantee.insurer || null, guarantee.policy_number || null,
          guarantee.valid_from || fmtDate(start), guarantee.valid_until || fmtDate(end), guarantee.notes || null).run();
    }
    const admin = r2(rent * adminPct / 100), intermediation = r2(rent * interPct / 100);
    const charge = (direction, role, category, amount, competence, due, desc) =>
      env.DB.prepare(`INSERT INTO contract_charges (contract_id,direction,party_role,category,amount,competence,due_date,description) VALUES (?,?,?,?,?,?,?,?)`)
        .bind(cid, direction, role, category, amount, competence, due, desc).run();
    const comp0 = fmtDate(first).slice(0, 7);
    if (intermediation > 0) await charge('credito', 'corretor', 'Intermediação', intermediation, comp0, fmtDate(first), 'Taxa de intermediacao gerada na criacao do contrato');
    if (admin > 0) await charge('credito', 'imobiliaria', 'Taxa de administração', admin, comp0, fmtDate(first), 'Taxa de administracao do primeiro mes');
    const invoiceAmount = r2(rent + condo + iptu + other);
    const dues = monthlyDates(first, count, dueDay);
    for (const due of dues) {
      const comp = fmtDate(due).slice(0, 7);
      await env.DB.prepare(`INSERT INTO invoices (contract_id,competence,due_date,amount,rent_amount,condo_fee,iptu,other_fees,status) VALUES (?,?,?,?,?,?,?,?,?)`)
        .bind(cid, comp, fmtDate(due), invoiceAmount, rent, condo, iptu, other, 'Aberta').run();
      let tDue = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), transferDay));
      if (tDue <= due) tDue = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, transferDay));
      const net = r2(rent - admin);
      await env.DB.prepare(`INSERT INTO transfers (contract_id,competence,due_date,gross_amount,admin_fee_amount,other_discounts,net_amount,status,calculation) VALUES (?,?,?,?,?,?,?,?,?)`)
        .bind(cid, comp, fmtDate(tDue), rent, admin, 0, net, 'Pendente',
          JSON.stringify({ rent, admin_fee_pct: adminPct, admin_fee_amount: admin, other_discounts: 0, net_amount: net,
            explanation: 'Repasse liquido igual ao aluguel menos a taxa de administracao e outros descontos lancados.' })).run();
    }
    const detail = await contractDetail(env, cid);
    return json({ ok: true, ...detail, first_due_date: fmtDate(first) }, 201);
  }
  const cid = parts[0] === 'contracts' && parts[1] ? Number(parts[1]) : null;
  if (cid && !parts[2] && method === 'GET') {
    const detail = await contractDetail(env, cid);
    return detail ? json(detail) : json({ error: 'Contrato nao encontrado.' }, 404);
  }
  if (cid && parts[2] === 'cancel' && method === 'POST') {
    await env.DB.prepare("UPDATE contracts SET status='Cancelado',cancelled_at=CURRENT_TIMESTAMP WHERE id=?").bind(cid).run();
    await env.DB.prepare("UPDATE invoices SET status='Cancelada' WHERE contract_id=? AND status='Aberta'").bind(cid).run();
    await env.DB.prepare("UPDATE transfers SET status='Cancelado' WHERE contract_id=? AND status='Pendente'").bind(cid).run();
    return json({ ok: true, ...(await contractDetail(env, cid)) });
  }
  if (cid && !parts[2] && method === 'DELETE') {
    const c = await env.DB.prepare('SELECT notes,property_title FROM contracts WHERE id=?').bind(cid).first();
    if (!c) return json({ error: 'Contrato nao encontrado.' }, 404);
    if (!String(c.notes || '').includes('TESTE') && !String(c.property_title || '').includes('TESTE'))
      return json({ error: 'Somente contratos marcados como TESTE podem ser excluidos.' }, 403);
    await env.DB.prepare('DELETE FROM inspection_photos WHERE inspection_id IN (SELECT id FROM inspections WHERE contract_id=?)').bind(cid).run();
    await env.DB.prepare('DELETE FROM inspection_items WHERE inspection_id IN (SELECT id FROM inspections WHERE contract_id=?)').bind(cid).run();
    for (const t of ['contract_charges', 'invoices', 'transfers', 'contract_guarantees', 'contract_parties', 'contract_documents', 'inspections', 'key_terms', 'collection_events'])
      await env.DB.prepare(`DELETE FROM ${t} WHERE contract_id=?`).bind(cid).run();
    await env.DB.prepare('DELETE FROM contracts WHERE id=?').bind(cid).run();
    return json({ ok: true, deleted_test_contract: cid });
  }
  if (cid && parts[2] === 'charges' && method === 'POST') {
    const amount = r2(body.amount);
    if (!(amount > 0) || !body.category) return json({ error: 'Informe categoria e valor do lancamento.' }, 400);
    const r = await env.DB.prepare(`INSERT INTO contract_charges (contract_id,direction,party_role,category,amount,competence,due_date,description) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(cid, body.direction || 'debito', body.party_role || 'locatario', body.category, amount,
        body.competence || null, body.due_date || null, body.description || null).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if (cid && parts[2] === 'late-simulation' && method === 'POST') {
    const c = await env.DB.prepare('SELECT * FROM contracts WHERE id=?').bind(cid).first();
    if (!c) return json({ error: 'Contrato nao encontrado.' }, 404);
    const amount = r2(body.amount || (c.rent + c.condo_fee + c.iptu + c.other_fees));
    return json({ amount, ...lateCalc(amount, body.days_late, c.late_fee_pct, c.late_interest_pct) });
  }
  if (parts[0] === 'invoices' && !parts[1] && method === 'GET') {
    const contractId = url.searchParams.get('contract_id');
    const sql = contractId ? 'SELECT * FROM invoices WHERE contract_id=? ORDER BY due_date,id' : 'SELECT * FROM invoices ORDER BY due_date,id LIMIT 500';
    const stmt = env.DB.prepare(sql);
    const { results } = contractId ? await stmt.bind(Number(contractId)).all() : await stmt.all();
    return json(results);
  }
  if (parts[0] === 'invoices' && parts[1] && parts[2] === 'pay' && method === 'POST') {
    const inv = await env.DB.prepare('SELECT i.*,c.late_fee_pct,c.late_interest_pct FROM invoices i JOIN contracts c ON c.id=i.contract_id WHERE i.id=?')
      .bind(Number(parts[1])).first();
    if (!inv) return json({ error: 'Fatura nao encontrada.' }, 404);
    const paidAt = body.paid_at || fmtDate(new Date());
    const days = Math.max(0, Math.round((parseDate(paidAt) - parseDate(inv.due_date)) / 86400000));
    const calc = lateCalc(inv.amount, days, inv.late_fee_pct, inv.late_interest_pct);
    await env.DB.prepare("UPDATE invoices SET status='Paga',paid_at=?,paid_amount=?,late_fee_amount=?,interest_amount=?,days_late=? WHERE id=?")
      .bind(paidAt, calc.total_due, calc.late_fee_amount, calc.interest_amount, calc.days_late, inv.id).run();
    return json({ ok: true, invoice_id: inv.id, paid_at: paidAt, ...calc });
  }
  if (parts[0] === 'transfers' && !parts[1] && method === 'GET') {
    const contractId = url.searchParams.get('contract_id');
    const sql = contractId ? 'SELECT * FROM transfers WHERE contract_id=? ORDER BY due_date,id' : 'SELECT * FROM transfers ORDER BY due_date,id LIMIT 500';
    const stmt = env.DB.prepare(sql);
    const { results } = contractId ? await stmt.bind(Number(contractId)).all() : await stmt.all();
    return json(results);
  }
  if (parts[0] === 'transfers' && parts[1] && parts[2] === 'pay' && method === 'POST') {
    const paidAt = body.paid_at || fmtDate(new Date());
    await env.DB.prepare("UPDATE transfers SET status='Pago',paid_at=? WHERE id=?").bind(paidAt, Number(parts[1])).run();
    return json({ ok: true, transfer_id: Number(parts[1]), paid_at: paidAt });
  }
  if (parts[0] === 'contract-charges' && method === 'GET') {
    const contractId = url.searchParams.get('contract_id');
    const sql = contractId ? 'SELECT * FROM contract_charges WHERE contract_id=? ORDER BY id' : 'SELECT * FROM contract_charges ORDER BY id DESC LIMIT 500';
    const stmt = env.DB.prepare(sql);
    const { results } = contractId ? await stmt.bind(Number(contractId)).all() : await stmt.all();
    return json(results);
  }
  return null;
}

// Modulo P1 de alugueis: minuta, vistoria, chaves e regua de cobranca sem disparo real.
const isTestText = (s) => String(s || '').toUpperCase().includes('TESTE');
function fillTemplate(tpl, vars) {
  return String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => vars[k] != null && vars[k] !== '' ? String(vars[k]) : '[' + k + ' a preencher]');
}
async function contractIsTest(env, cid) {
  const c = await env.DB.prepare('SELECT notes,property_title FROM contracts WHERE id=?').bind(cid).first();
  if (!c) return false;
  if (isTestText(c.notes) || isTestText(c.property_title)) return true;
  const p = await env.DB.prepare('SELECT name FROM contract_parties WHERE contract_id=?').bind(cid).all();
  return p.results.some(x => isTestText(x.name));
}
async function p1Route(req, env, parts, url) {
  const method = req.method;
  const isMultipart = (req.headers.get('content-type') || '').includes('multipart/form-data');
  const body = (!isMultipart && (method === 'POST' || method === 'PUT')) ? await req.json().catch(() => ({})) : {};
  const cid = parts[0] === 'contracts' && parts[1] ? Number(parts[1]) : null;

  if (cid && parts[2] === 'documents' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id,contract_id,kind,version,title,clauses_json,missing_json,created_at FROM contract_documents WHERE contract_id=? ORDER BY version DESC,id DESC').bind(cid).all();
    return json(results.map(r => ({ ...r, clauses: JSON.parse(r.clauses_json || '[]'), missing: JSON.parse(r.missing_json || '[]') })));
  }
  if (cid && parts[2] === 'documents' && method === 'POST') {
    const clauses = Array.isArray(body.clauses) ? body.clauses.filter(c => c && (c.title || c.text)) : [];
    if (!clauses.length) return json({ error: 'Informe ao menos uma clausula da minuta.' }, 400);
    const last = await env.DB.prepare('SELECT COALESCE(MAX(version),0) v FROM contract_documents WHERE contract_id=? AND kind=?').bind(cid, body.kind || 'minuta').first();
    const version = Number(last.v) + 1;
    const r = await env.DB.prepare('INSERT INTO contract_documents (contract_id,kind,version,title,clauses_json,missing_json) VALUES (?,?,?,?,?,?)')
      .bind(cid, body.kind || 'minuta', version, body.title || 'Minuta de contrato de locacao', JSON.stringify(clauses), JSON.stringify(body.missing || [])).run();
    return json({ ok: true, id: r.meta.last_row_id, version, created_at: new Date().toISOString() }, 201);
  }

  if (cid && parts[2] === 'inspections' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM inspections WHERE contract_id=? ORDER BY id DESC').bind(cid).all();
    for (const ins of results) {
      ins.items = (await env.DB.prepare('SELECT * FROM inspection_items WHERE inspection_id=? ORDER BY id').bind(ins.id).all()).results;
      ins.photos = (await env.DB.prepare('SELECT id,inspection_id,filename,mime,caption,created_at FROM inspection_photos WHERE inspection_id=? ORDER BY id').bind(ins.id).all()).results
        .map(p => ({ ...p, url: '/inspection-photos/' + p.id }));
    }
    return json(results);
  }
  if (cid && parts[2] === 'inspections' && method === 'POST') {
    if (!['entrada', 'saida'].includes(body.kind)) return json({ error: 'Informe vistoria de entrada ou de saida.' }, 400);
    const r = await env.DB.prepare(`INSERT INTO inspections (contract_id,kind,inspection_date,responsible,water_meter,electricity_meter,gas_meter,notes) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(cid, body.kind, body.inspection_date || fmtDate(new Date()), body.responsible || null,
        body.water_meter || null, body.electricity_meter || null, body.gas_meter || null, body.notes || null).run();
    const iid = r.meta.last_row_id;
    for (const item of (body.items || [])) {
      if (!item.room) continue;
      await env.DB.prepare('INSERT INTO inspection_items (inspection_id,room,condition,notes) VALUES (?,?,?,?)')
        .bind(iid, item.room, item.condition || null, item.notes || null).run();
    }
    return json({ ok: true, id: iid }, 201);
  }
  if (parts[0] === 'inspections' && parts[1] && parts[2] === 'photos' && method === 'POST') {
    const iid = Number(parts[1]);
    const form = await req.formData();
    const files = form.getAll('photos').filter(f => typeof f === 'object' && f.size > 0);
    if (!files.length) return json({ error: 'Envie ao menos uma foto da vistoria.' }, 400);
    const saved = [];
    for (const f of files) {
      const buf = await f.arrayBuffer();
      if (buf.byteLength > 2_000_000) return json({ error: 'Foto acima de 2 MB: ' + f.name + '. Reduza a foto e tente de novo.' }, 400);
      const r = await env.DB.prepare('INSERT INTO inspection_photos (inspection_id,filename,mime,caption,data) VALUES (?,?,?,?,?)')
        .bind(iid, f.name, f.type || 'image/jpeg', form.get('caption') || null, buf).run();
      saved.push({ id: r.meta.last_row_id, filename: f.name, url: '/inspection-photos/' + r.meta.last_row_id });
    }
    return json({ ok: true, photos: saved }, 201);
  }
  if (parts[0] === 'inspection-photos' && parts[1] && method === 'GET') {
    const row = await env.DB.prepare('SELECT data,mime FROM inspection_photos WHERE id=?').bind(Number(parts[1])).first();
    if (!row || !row.data) return json({ error: 'Foto nao encontrada.' }, 404);
    const bytes = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data);
    return new Response(bytes, { headers: { 'Content-Type': row.mime || 'image/jpeg', 'Cache-Control': 'private, max-age=86400', ...cors } });
  }

  if (cid && parts[2] === 'key-terms' && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM key_terms WHERE contract_id=? ORDER BY id DESC').bind(cid).all();
    return json(results);
  }
  if (cid && parts[2] === 'key-terms' && method === 'POST') {
    if (!['entrega', 'devolucao'].includes(body.kind)) return json({ error: 'Informe termo de entrega ou de devolucao de chaves.' }, 400);
    const r = await env.DB.prepare(`INSERT INTO key_terms (contract_id,kind,term_date,keys_count,remotes_count,description,delivered_by,received_by,notes) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(cid, body.kind, body.term_date || fmtDate(new Date()), Number(body.keys_count) || 0, Number(body.remotes_count) || 0,
        body.description || null, body.delivered_by || null, body.received_by || null, body.notes || null).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }

  if (parts[0] === 'collection-rules' && !parts[1] && method === 'GET') {
    const { results } = await env.DB.prepare('SELECT * FROM collection_rules ORDER BY timing_days,id').all();
    return json(results);
  }
  if (parts[0] === 'collection-rules' && !parts[1] && method === 'POST') {
    if (!body.name || !body.message_template) return json({ error: 'Informe nome e texto da regra de cobranca.' }, 400);
    const r = await env.DB.prepare('INSERT INTO collection_rules (name,channel,timing_days,message_template,active) VALUES (?,?,?,?,?)')
      .bind(body.name, body.channel === 'E-mail' ? 'E-mail' : 'WhatsApp', Number(body.timing_days) || 0, body.message_template, body.active === 0 ? 0 : 1).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if (parts[0] === 'collection-rules' && parts[1] && parts[1] !== 'today' && method === 'PUT') {
    const rule = await env.DB.prepare('SELECT * FROM collection_rules WHERE id=?').bind(Number(parts[1])).first();
    if (!rule) return json({ error: 'Regra nao encontrada.' }, 404);
    await env.DB.prepare('UPDATE collection_rules SET name=?,channel=?,timing_days=?,message_template=?,active=? WHERE id=?')
      .bind(body.name ?? rule.name, body.channel ?? rule.channel, body.timing_days ?? rule.timing_days,
        body.message_template ?? rule.message_template, body.active ?? rule.active, rule.id).run();
    return json({ ok: true, id: rule.id });
  }
  if (parts[0] === 'collection-rules' && parts[1] && parts[1] !== 'today' && method === 'DELETE') {
    const rule = await env.DB.prepare('SELECT name FROM collection_rules WHERE id=?').bind(Number(parts[1])).first();
    if (!rule) return json({ error: 'Regra nao encontrada.' }, 404);
    if (!isTestText(rule.name)) return json({ error: 'Somente regras marcadas como TESTE podem ser excluidas. Desative a regra para parar de usar.' }, 403);
    await env.DB.prepare('DELETE FROM collection_events WHERE rule_id=?').bind(Number(parts[1])).run();
    await env.DB.prepare('DELETE FROM collection_rules WHERE id=?').bind(Number(parts[1])).run();
    return json({ ok: true, deleted_test_rule: Number(parts[1]) });
  }
  if (parts[0] === 'collection-rules' && parts[1] === 'today' && method === 'GET') {
    const todayStr = url.searchParams.get('date') || fmtDate(new Date());
    const today = parseDate(todayStr);
    const rules = (await env.DB.prepare('SELECT * FROM collection_rules WHERE active=1 ORDER BY timing_days,id').all()).results;
    const invoices = (await env.DB.prepare(`SELECT i.*,c.property_title,c.notes contract_notes,
      (SELECT name FROM contract_parties p WHERE p.contract_id=c.id AND p.role='locatario' ORDER BY p.id LIMIT 1) tenant_name,
      (SELECT phone FROM contract_parties p WHERE p.contract_id=c.id AND p.role='locatario' ORDER BY p.id LIMIT 1) tenant_phone,
      (SELECT email FROM contract_parties p WHERE p.contract_id=c.id AND p.role='locatario' ORDER BY p.id LIMIT 1) tenant_email
      FROM invoices i JOIN contracts c ON c.id=i.contract_id
      WHERE i.status='Aberta' AND c.status='Ativo' ORDER BY i.due_date,i.id LIMIT 500`).all()).results;
    const items = [];
    for (const rule of rules) {
      for (const inv of invoices) {
        const trigger = addDays(parseDate(inv.due_date), Number(rule.timing_days) || 0);
        if (fmtDate(trigger) !== todayStr) continue;
        const test = isTestText(inv.property_title) || isTestText(inv.contract_notes) || isTestText(inv.tenant_name);
        const vars = { nome: inv.tenant_name, valor: 'R$ ' + Number(inv.amount).toFixed(2).replace('.', ','),
          vencimento: inv.due_date.split('-').reverse().join('/'), imovel: inv.property_title, competencia: inv.competence };
        items.push({ rule_id: rule.id, rule_name: rule.name, channel: rule.channel, timing_days: rule.timing_days,
          contract_id: inv.contract_id, invoice_id: inv.id, property_title: inv.property_title,
          tenant_name: inv.tenant_name, due_date: inv.due_date, amount: inv.amount, scheduled_for: todayStr,
          blocked_test: test, message: fillTemplate(rule.message_template, vars) });
      }
    }
    return json({ date: todayStr, sending_enabled: false,
      notice: 'Previa e registro apenas. Nenhuma mensagem e enviada nesta fase.',
      items });
  }
  if (parts[0] === 'collection-events' && parts[1] === 'preview-register' && method === 'POST') {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return json({ error: 'Nenhum item para registrar.' }, 400);
    const saved = [];
    for (const it of items) {
      const test = it.contract_id ? await contractIsTest(env, Number(it.contract_id)) : false;
      const status = test ? 'bloqueado_teste' : 'previa_registrada';
      const r = await env.DB.prepare(`INSERT INTO collection_events (rule_id,contract_id,invoice_id,channel,scheduled_for,recipient_name,message,status) VALUES (?,?,?,?,?,?,?,?)`)
        .bind(it.rule_id || null, it.contract_id || null, it.invoice_id || null, it.channel || null,
          it.scheduled_for || fmtDate(new Date()), it.tenant_name || null, it.message || null, status).run();
      saved.push({ id: r.meta.last_row_id, status, sent: false });
    }
    return json({ ok: true, sending_enabled: false, registered: saved,
      notice: 'Intencoes registradas. Nenhuma mensagem foi enviada.' }, 201);
  }
  if (parts[0] === 'collection-events' && !parts[1] && method === 'GET') {
    const contractId = url.searchParams.get('contract_id');
    const sql = contractId ? 'SELECT * FROM collection_events WHERE contract_id=? ORDER BY id DESC LIMIT 200'
      : 'SELECT * FROM collection_events ORDER BY id DESC LIMIT 200';
    const stmt = env.DB.prepare(sql);
    const { results } = contractId ? await stmt.bind(Number(contractId)).all() : await stmt.all();
    return json(results);
  }
  return null;
}


export default { async fetch(req,env){
 if(req.method==='OPTIONS') return new Response(null,{headers:cors});
 const url=new URL(req.url), parts=url.pathname.split('/').filter(Boolean);
 if(parts[0]==='health') return json({ok:true,service:'imovia-api'});
 if(['contracts','invoices','transfers','contract-charges','collection-rules','collection-events','inspections','inspection-photos'].includes(parts[0])){const r=await p1Route(req.clone(),env,parts,url); if(r) return r; const r2=await rentalsRoute(req,env,parts,url); if(r2) return r2;}
 if(parts[0]==='public'&&parts[1]==='properties'){
   const {results}=await env.DB.prepare(`SELECT p.*,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp FROM properties p JOIN agents a ON a.id=p.agent_id WHERE p.status='Disponível' AND p.authorized=1 ORDER BY p.id DESC`).all();
   return json(results);
 }

 if(parts[0]==='auth'&&parts[1]==='google'&&req.method==='POST'){
   const {credential}=await req.json().catch(()=>({}));
   if(!credential) return json({error:'credential required'},400);
   const r=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential));
   if(!r.ok) return json({error:'invalid token'},401);
   const p=await r.json();
   if(p.aud!=='813195938308-5s37v5mplhd2cr8f1lpqf1rvkr6ot4to.apps.googleusercontent.com') return json({error:'wrong audience'},401);
   await env.DB.prepare(`INSERT INTO users (google_sub,email,name,picture,last_login_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email,name=excluded.name,picture=excluded.picture,last_login_at=CURRENT_TIMESTAMP`).bind(p.sub,p.email,p.name||null,p.picture||null).run();
   const user=await env.DB.prepare(`SELECT id,email,name,picture,role,agent_id FROM users WHERE google_sub=?`).bind(p.sub).first();
   return json({ok:true,user});
 }

 if(parts[0]==='photos'&&parts[1]&&req.method==='GET'){
   const row=await env.DB.prepare(`SELECT data,mime FROM property_photos WHERE id=?`).bind(Number(parts[1])).first();
   if(!row||!row.data) return json({error:'not found'},404);
   const bytes=row.data instanceof ArrayBuffer?row.data:new Uint8Array(row.data);
   return new Response(bytes,{headers:{'Content-Type':row.mime||'image/jpeg','Cache-Control':'public, max-age=31536000',...cors}});
 }
 if(parts[0]==='properties'&&parts[1]&&parts[2]==='photos'){
   const pid=Number(parts[1]);
   if(req.method==='GET'){const {results}=await env.DB.prepare(`SELECT id,property_id,filename,mime,is_cover,sort FROM property_photos WHERE property_id=? ORDER BY is_cover DESC,sort,id`).bind(pid).all();return json(results.map(r=>({...r,url:'/photos/'+r.id})));}
   if(req.method==='POST'){
     const form=await req.formData();
     const files=form.getAll('photos').filter(f=>typeof f==='object'&&f.size>0);
     const coverIndex=Number(form.get('coverIndex')||0);
     if(!files.length) return json({error:'no photos'},400);
     await env.DB.prepare(`UPDATE property_photos SET is_cover=0 WHERE property_id=?`).bind(pid).run();
     let saved=[];
     for(let i=0;i<files.length;i++){
       const f=files[i]; const buf=await f.arrayBuffer();
       if(buf.byteLength>2_000_000) return json({error:'photo over 2MB: '+f.name},400);
       const r=await env.DB.prepare(`INSERT INTO property_photos (property_id,url,sort,is_cover,mime,filename,data) VALUES (?,?,?,?,?,?,?)`).bind(pid,'',i,i===coverIndex?1:0,f.type||'image/jpeg',f.name,buf).run();
       const id=r.meta.last_row_id;
       await env.DB.prepare(`UPDATE property_photos SET url=? WHERE id=?`).bind('/photos/'+id,id).run();
       saved.push({id,filename:f.name,is_cover:i===coverIndex?1:0,url:'/photos/'+id});
     }
     return json({ok:true,photos:saved},201);
   }
 }
 if(parts[0]==='photos'&&parts[1]&&parts[2]==='cover'&&req.method==='PUT'){
   const row=await env.DB.prepare(`SELECT property_id FROM property_photos WHERE id=?`).bind(Number(parts[1])).first();
   if(!row) return json({error:'not found'},404);
   await env.DB.prepare(`UPDATE property_photos SET is_cover=0 WHERE property_id=?`).bind(row.property_id).run();
   await env.DB.prepare(`UPDATE property_photos SET is_cover=1 WHERE id=?`).bind(Number(parts[1])).run();
   return json({ok:true});
 }
 if(parts[0]==='photos'&&parts[1]&&req.method==='DELETE'){
   await env.DB.prepare(`DELETE FROM property_photos WHERE id=?`).bind(Number(parts[1])).run();
   return json({ok:true});
 }
 const table=parts[0];
 if(!TABLES[table]) return json({error:'not found'},404);
 const id=parts[1]?Number(parts[1]):null;
 if(req.method==='GET'&&!id){const {results}=await env.DB.prepare(`SELECT * FROM ${table} ORDER BY id DESC`).all();return json(results);}
 if(req.method==='GET'&&id){const row=await env.DB.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();return row?json(row):json({error:'not found'},404);}
 const body=await req.json().catch(()=>({}));
 const cols=TABLES[table].filter(c=>body[c]!==undefined);
 if(req.method==='POST'){const r=await env.DB.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`).bind(...cols.map(c=>body[c])).run();return json({id:r.meta.last_row_id},201);}
 if(req.method==='PUT'&&id){await env.DB.prepare(`UPDATE ${table} SET ${cols.map(c=>c+'=?').join(',')} WHERE id=?`).bind(...cols.map(c=>body[c]),id).run();return json({ok:true});}
 if(req.method==='DELETE'&&id){await env.DB.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id).run();return json({ok:true});}
 return json({error:'method not allowed'},405);
}};
