(() => {
  'use strict';
  const titles = {cities:'cidade', districts:'bairro', owners:'proprietário', tenants:'inquilino', properties:'imóvel'};
  const feminine = k => k === 'cities';
  const refs = {cityId:'cities', districtId:'districts', ownerId:'owners', tenantId:'tenants'};
  const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  const h = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const copy = value => JSON.parse(JSON.stringify(value));
  const dlg = () => document.getElementById('dialog');
  let draft, stack, busy = false;
  const active = () => stack[stack.length-1];
  function modal(content) {
    const d = dlg();
    d.setAttribute('aria-labelledby','mf-title');
    d.innerHTML = content;
    if (!d.open) d.showModal();
    d.oncancel = e => {e.preventDefault(); if (!busy) cancel();};
    d.scrollTop = 0;
    d.querySelector('#mf-title')?.focus({preventScroll:true});
  }
  function header(title, subtitle='') {
    return '<header class="mf-head"><div><h2 id="mf-title" tabindex="-1">'+h(title)+'</h2>'+(subtitle?'<p>'+h(subtitle)+'</p>':'')+'</div><button class="mf-close" type="button" data-cancel aria-label="Fechar">×</button></header>';
  }
  function close() {dlg().close(); stack=[];}
  function cancel() {
    if (stack?.length>1) {
      const child = stack.pop();
      draft = child.snapshot;
      renderForm();
    } else close();
  }
  function item(kind,id) {return draft[kind].find(r=>r.id===id);}
  function openRecord(kind,id) {
    if (kind==='properties') { location.href = id ? 'meus-imoveis.html' : 'cadastro.html'; return; }
    if (busy || !Object.hasOwn(titles,kind)) return;
    draft=copy(S);
    const record=id?item(kind,id):null;
    if (id && !record) return;
    stack=[{kind,record:copy(record || {}),editing:!!id}];
    renderForm();
  }
  function readFields() {
    const f=dlg().querySelector('form');
    if (f) Object.assign(active().record,Object.fromEntries(new FormData(f)));
  }
  function input(key,label,settings={}) {
    const {type='text',req=true,extra='',wide=false}=settings;
    return '<label class="mf-field '+(wide?'mf-wide':'')+'"><span>'+h(label)+'</span><input name="'+key+'" type="'+type+'" value="'+h(active().record[key])+'" '+(req?'required ':'')+extra+'></label>';
  }
  function select(key,label,options,add=false) {
    const val=active().record[key] || '';
    return '<div class="mf-field"><label for="mf-'+key+'">'+h(label)+'</label><div class="mf-select"><select required id="mf-'+key+'" name="'+key+'"><option value="">Selecione</option>'+options.map(o=>{
      const [v,t]=Array.isArray(o)?o:[o,o];
      return '<option value="'+h(v)+'" '+(v===val?'selected':'')+'>'+h(t)+'</option>';
    }).join('')+'</select>'+(add?'<button type="button" data-add="'+key+'" aria-label="Cadastrar '+titles[refs[key]]+'" title="Cadastrar '+titles[refs[key]]+'">+</button>':'')+'</div></div>';
  }
  function related(key,label) {
    const rows=draft[refs[key]].filter(r=>key!=='districtId' || r.cityId===active().record.cityId);
    return select(key,label,rows.map(r=>[r.id,key==='cityId'?r.name+' / '+r.uf:r.name]),true);
  }
  function section(title) {return '<h3 class="mf-section">'+h(title)+'</h3>';}
  function driveURL(value,folder=false) {
    try {
      const u=new URL(value);
      if (u.protocol!=='https:' || u.username || u.password || u.port) return '';
      if (folder) return u.hostname==='drive.google.com' && /^\/drive\/(?:u\/\d+\/)?folders\/[\w-]+\/?$/.test(u.pathname)?u.href:'';
      if (u.hostname==='drive.google.com' && (/^\/file\/(?:u\/\d+\/)?d\/[\w-]+(?:\/|$)/.test(u.pathname) || (u.pathname==='/open' && /^[\w-]+$/.test(u.searchParams.get('id')||'')))) return u.href;
      if (u.hostname==='docs.google.com' && /^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/[\w-]+(?:\/|$)/.test(u.pathname)) return u.href;
    } catch {}
    return '';
  }
  function fields() {
    const {kind,record:r}=active();
    if (kind==='cities') return input('name','Cidade',{extra:'maxlength="100"'})+select('uf','Estado',states);
    if (kind==='districts') return related('cityId','Cidade')+input('name','Bairro',{extra:'maxlength="100"'});
    if (kind==='owners' || kind==='tenants') return input('name','Nome completo',{wide:true,extra:'maxlength="160" autocomplete="name"'})+input('phone','Telefone (opcional)',{type:'tel',req:false,extra:'maxlength="28" autocomplete="tel"'})+input('email','E-mail (opcional)',{type:'email',req:false,extra:'maxlength="254" autocomplete="email"'});
    r.purpose ||= 'Locação'; r.status ||= 'Disponível'; r.type ||= 'Apartamento';
    return section('Identificação')+input('name','Nome do imóvel',{wide:true,extra:'maxlength="160" placeholder="Ex.: Apartamento 202"'})+select('type','Tipo',Array.from(new Set(['Apartamento','Casa','Sala comercial','Loja','Terreno','Galpão','Sítio','Outro',r.type])))+related('ownerId','Proprietário')+
      related('cityId','Cidade')+related('districtId','Bairro')+input('address','Endereço e número',{wide:true,extra:'maxlength="250" autocomplete="street-address"'})+
      section('Negociação')+select('purpose','Finalidade',['Locação','Venda'])+select('status','Situação',r.purpose==='Venda'?['Disponível','Vendido']:['Disponível','Locado'])+
      input('price',r.purpose==='Venda'?'Valor de venda (R$)':'Aluguel mensal (R$)',{type:'number',extra:'min="0.01" max="999999999999" step="0.01" inputmode="decimal"'})+
      (r.status==='Locado'?section('Dados da locação')+related('tenantId','Inquilino')+input('dueDay','Dia do vencimento',{type:'number',extra:'min="1" max="31" step="1" inputmode="numeric"'})+
        input('start','Início do contrato',{type:'date'})+input('end','Fim do contrato (opcional)',{type:'date',req:false,extra:r.start?'min="'+h(r.start)+'"':''})+
        section('Contrato no Google Drive')+input('driveFolder','Link da pasta para envio (opcional)',{wide:true,type:'url',req:false,extra:'placeholder="https://drive.google.com/drive/folders/…"'})+
        '<p class="mf-hint">Abra a pasta com uma conta que tenha permissão de edição para enviar o contrato pelo Drive.</p>'+
        input('driveFile','Link do contrato (opcional)',{wide:true,type:'url',req:false,extra:'placeholder="https://drive.google.com/file/d/…"'})+
        links(r):'');
  }
  function links(r) {
    const folder=driveURL(r.driveFolder,true), file=driveURL(r.driveFile);
    return '<div class="mf-links">'+(folder?'<a target="_blank" rel="noopener noreferrer" href="'+h(folder)+'">Abrir pasta para envio ↗</a>':'')+
      (file?'<a target="_blank" rel="noopener noreferrer" href="'+h(file)+'">Ver contrato ↗</a>':'')+'</div>';
  }
  function renderForm() {
    const {kind,editing}=active();
    const title=(editing?'Editar ':feminine(kind)?'Nova ':'Novo ')+titles[kind];
    modal(header(title,stack.length>1?'O cadastro será salvo junto com o formulário principal.':'')+
      '<form class="mf-form"><div class="mf-grid">'+fields()+'</div><p class="mf-error" role="alert" hidden></p><footer class="mf-footer">'+
      (editing?'<button type="button" class="mf-remove">Excluir</button>':'')+
      '<button type="button" data-cancel class="mf-secondary">Cancelar</button><button type="submit" class="mf-primary">'+(stack.length>1?'Usar no cadastro':'Salvar')+'</button></footer></form>');
    const d=dlg(),f=d.querySelector('form');
    d.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=cancel);
    d.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{
      readFields();
      const key=b.dataset.add, cityId=active().record.cityId;
      stack.push({kind:refs[key],record:key==='districtId'?{cityId}: {},parentKey:key,snapshot:copy(draft)});
      renderForm();
    });
    f.onchange=e=>{
      const key=e.target.name;
      if (kind==='properties' && ['purpose','status','cityId'].includes(key)) {
        readFields();
        if (key==='purpose') active().record.status='Disponível';
        if (key==='cityId') active().record.districtId='';
        renderForm();
        d.querySelector('[name="'+key+'"]')?.focus();
      }
      if (key==='start' && f.elements.end) f.elements.end.min=e.target.value;
      if (key==='driveFolder' || key==='driveFile') {
        readFields();
        d.querySelector('.mf-links').outerHTML=links(active().record);
      }
    };
    f.oninput=e=>e.target.setCustomValidity?.('');
    f.onsubmit=e=>{e.preventDefault(); save(f);};
    const remove=d.querySelector('.mf-remove');
    if (remove) remove.onclick=confirmRemoval;
  }
  function fail(msg) {
    const box=dlg().querySelector('.mf-error');
    box.hidden=false; box.textContent=msg; box.scrollIntoView({block:'nearest'});
  }
  function check(f,record,kind) {
    function invalid(key,msg) {const el=f.elements[key]; el.setCustomValidity(msg); el.reportValidity(); return false;}
    const norm=v=>v.trim().toLocaleLowerCase('pt-BR');
    if (!record.name) return invalid('name','Informe um nome.');
    if (['cities','districts'].includes(kind) && draft[kind].some(r=>r.id!==record.id && norm(r.name)===norm(record.name) && (kind==='cities'?r.uf===record.uf:r.cityId===record.cityId))) return invalid('name','Este local já está cadastrado.');
    for (const [key,type] of Object.entries(refs)) {
      if (f.elements[key] && !item(type,record[key])) return invalid(key,'Selecione um cadastro válido.');
    }
    if (kind==='properties') {
      if (!record.address) return invalid('address','Informe o endereço.');
      if (item('districts',record.districtId)?.cityId!==record.cityId) return invalid('districtId','Escolha um bairro da cidade selecionada.');
      record.price=Number(record.price);
      if (record.status==='Locado') {
        record.dueDay=Number(record.dueDay);
        if (record.end && record.end<record.start) return invalid('end','O término deve ser igual ou posterior ao início.');
        for (const k of ['driveFolder','driveFile']) if (record[k] && !driveURL(record[k],k==='driveFolder')) return invalid(k,k==='driveFolder'?'Cole o link de uma pasta do Google Drive.':'Cole o link de um arquivo do Google Drive.');
      } else for (const k of ['tenantId','dueDay','start','end','driveFolder','driveFile']) record[k]=null;
    }
    return true;
  }
  async function persist(next) {
    busy=true; dlg().querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
    try {await commit(next); close();}
    catch(e) {fail(e?.message || 'Falha ao salvar. Tente novamente.');}
    finally {busy=false; dlg().querySelectorAll('button,input,select').forEach(el=>el.disabled=false);}
  }
  async function save(f) {
    if (busy) return;
    readFields();
    const {record,kind,parentKey}=active();
    Object.keys(record).forEach(k=>{if (typeof record[k]==='string') record[k]=record[k].trim();});
    if (!check(f,record,kind)) return;
    record.id ||= crypto.randomUUID();
    const next=copy(draft), index=next[kind].findIndex(r=>r.id===record.id);
    if (index===-1) next[kind].push(copy(record)); else next[kind][index]=copy(record);
    if (stack.length===1) return persist(next);
    draft=next; stack.pop();
    const parent=active().record; parent[parentKey]=record.id;
    if (parentKey==='districtId') parent.cityId=record.cityId;
    if (parentKey==='cityId') parent.districtId='';
    renderForm();
  }
  function confirmRemoval() {
    const {kind,record}=active(), id=record.id;
    const used=(kind==='cities' && draft.districts.some(r=>r.cityId===id)) ||
      Object.entries(refs).some(([k,type])=>type===kind && draft.properties.some(r=>r[k]===id));
    if (used) return fail('Este cadastro está em uso. Altere o vínculo antes de excluir.');
    modal(header('Excluir '+titles[kind]+'?')+'<div class="mf-confirm"><p>Confirma a exclusão de <strong>'+h(record.name)+'</strong>?</p><p class="mf-error" role="alert" hidden></p><footer class="mf-footer"><button class="mf-secondary" data-back>Voltar</button><button class="mf-danger" data-confirm>Excluir cadastro</button></footer></div>');
    dlg().querySelector('[data-cancel]').onclick=renderForm;
    dlg().querySelector('[data-back]').onclick=renderForm;
    dlg().querySelector('[data-confirm]').onclick=()=>persist({...draft,[kind]:draft[kind].filter(r=>r.id!==id)});
  }
  const date=v=>v?String(v).split('-').reverse().join('/'):'Sem prazo definido';
  function detailProperty(id) {
    if (busy) return;
    draft=copy(S); stack=[];
    const p=item('properties',id); if (!p) return;
    const city=item('cities',p.cityId), owner=item('owners',p.ownerId), tenant=item('tenants',p.tenantId);
    const rows=[['Situação',p.status],['Finalidade',p.purpose],[p.purpose==='Venda'?'Valor de venda':'Aluguel mensal',money(p.price)],['Proprietário',owner?.name],['Endereço',p.address],['Bairro',item('districts',p.districtId)?.name],['Cidade',city?city.name+' / '+city.uf:'']];
    if (p.status==='Locado') rows.push(['Inquilino',tenant?.name],['Vencimento mensal','Dia '+p.dueDay],['Início do contrato',date(p.start)],['Fim do contrato',date(p.end)]);
    modal(header(p.name,p.type)+'<div class="mf-detail"><dl>'+rows.map(([label,value])=>'<div><dt>'+h(label)+'</dt><dd>'+h(value||'—')+'</dd></div>').join('')+'</dl>'+
      (p.status==='Locado'?links(p):'')+'<footer class="mf-footer"><button class="mf-primary" data-edit>Editar imóvel</button></footer></div>');
    dlg().querySelector('[data-cancel]').onclick=close; dlg().querySelector('[data-edit]').onclick=()=>{location.href='meus-imoveis.html';};
  }
  window.openRecord=openRecord; window.detailProperty=detailProperty;
})();
