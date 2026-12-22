
// Acesso seguro com papeis. Token opaco, somente o hash fica no banco.
const ROLES=['administrador','corretor','secretaria','financeiro'];
const ALL_ROLES=[...ROLES,'pendente'];
const SESSION_DAYS=7;
const enc=new TextEncoder();
const b64url=(buf)=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function sha256(text){return b64url(await crypto.subtle.digest('SHA-256',enc.encode(text)));}
function newToken(){const b=new Uint8Array(32);crypto.getRandomValues(b);return b64url(b.buffer);}
const isPublic=(method,parts)=>method==='OPTIONS'||parts[0]==='health'||(parts[0]==='public'&&parts[1]==='properties'&&(method==='GET'||(method==='POST'&&parts[3]==='visit')))||(parts[0]==='auth'&&parts[1]==='google'&&method==='POST')||(parts[0]==='photos'&&method==='GET')||(parts[0]==='agents'&&parts[2]==='photo'&&method==='GET')||(parts[0]==='plans'&&method==='GET');

// Permissoes por modulo. O papel define o padrao inicial e o administrador ajusta por usuario.
const MODULES=[
 {key:'vitrine_imoveis',label:'Vitrine e imóveis'},
 {key:'cadastro_imovel',label:'Cadastro de imóvel'},
 {key:'alugueis_contratos',label:'Aluguéis e contratos'},
 {key:'financeiro',label:'Financeiro, faturas e repasses'},
 {key:'regua_cobranca',label:'Régua de cobrança'},
 {key:'relatorios_inteligencia',label:'Relatórios e inteligência'},
 {key:'usuarios',label:'Usuários'}];
const LEVELS=['sem_acesso','ver','editar'];
const ROLE_DEFAULTS={
 administrador:{vitrine_imoveis:'editar',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'editar',regua_cobranca:'editar',relatorios_inteligencia:'editar',usuarios:'editar'},
 corretor:{vitrine_imoveis:'editar',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'ver',regua_cobranca:'ver',relatorios_inteligencia:'ver',usuarios:'sem_acesso'},
 secretaria:{vitrine_imoveis:'ver',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'sem_acesso',regua_cobranca:'sem_acesso',relatorios_inteligencia:'ver',usuarios:'sem_acesso'},
 financeiro:{vitrine_imoveis:'ver',cadastro_imovel:'sem_acesso',alugueis_contratos:'ver',financeiro:'editar',regua_cobranca:'editar',relatorios_inteligencia:'ver',usuarios:'sem_acesso'},
 pendente:{vitrine_imoveis:'sem_acesso',cadastro_imovel:'sem_acesso',alugueis_contratos:'sem_acesso',financeiro:'sem_acesso',regua_cobranca:'sem_acesso',relatorios_inteligencia:'sem_acesso',usuarios:'sem_acesso'}};
function defaultPermissions(role){return {...(ROLE_DEFAULTS[role]||ROLE_DEFAULTS.pendente)};}
async function loadPermissions(env,user){
  const perms=defaultPermissions(user.role);
  if(user.role==='administrador')return perms;
  try{
    const {results}=await env.DB.prepare('SELECT module,level FROM user_module_permissions WHERE user_id=?').bind(user.id).all();
    for(const r of results)if(perms[r.module]!==undefined&&LEVELS.includes(r.level))perms[r.module]=r.level;
  }catch(e){/* tabela ainda nao criada: vale o padrao do papel */}
  perms.usuarios='sem_acesso';
  return perms;
}
function moduleFor(parts,method){
  const p=parts[0];
  if(p==='admin'||p==='users')return 'usuarios';
  if(p==='collection-rules'||p==='collection-events')return 'regua_cobranca';
  if(['invoices','transfers','contract-charges'].includes(p))return 'financeiro';
  if(['contracts','inspections','inspection-photos'].includes(p))return 'alugueis_contratos';
  if(['owners','tenants'].includes(p))return 'alugueis_contratos';
  if(p==='leads')return 'vitrine_imoveis';
  if(p==='me')return 'cadastro_imovel';
  if(p==='properties')return method==='GET'?'vitrine_imoveis':'cadastro_imovel';
  if(p==='photos')return 'cadastro_imovel';
  if(['agents','cities','districts','plans'].includes(p))return 'cadastro_imovel';
  return null;
}
function moduleAllowed(perms,method,parts){
  const mod=moduleFor(parts,method);
  if(!mod)return false;
  // Listas de apoio para montar telas: leitura liberada para quem usa cadastro ou alugueis.
  if(method==='GET'&&['agents','cities','districts'].includes(parts[0]))
    return ['cadastro_imovel','alugueis_contratos','financeiro'].some(m=>perms[m]&&perms[m]!=='sem_acesso');
  const level=perms[mod]||'sem_acesso';
  if(level==='sem_acesso')return false;
  const readOnly=method==='GET'||parts[2]==='late-simulation';
  return readOnly||level==='editar';
}

function roleAllowed(role,method,parts){
  if(role==='administrador')return true;
  if(parts[0]==='admin'||parts[0]==='users')return false;
  const write=method!=='GET';
  const fin=['invoices','transfers','contract-charges','collection-rules','collection-events'].includes(parts[0]);
  if(role==='financeiro'){
    if(fin)return true;
    if(parts[0]==='contracts')return !write||parts[2]==='late-simulation';
    return false;
  }
  if(role==='secretaria'){
    if(fin)return false;
    if(parts[0]==='contracts'&&(parts[2]==='cancel'||method==='DELETE'))return false;
    if(['agents','plans','users'].includes(parts[0]))return method==='GET'&&parts[0]==='agents';
    return true;
  }
  if(role==='corretor'){
    if(['agents','plans','users','cities','districts'].includes(parts[0]))return method==='GET';
    if(parts[0]==='collection-rules')return method==='GET';
    return true;
  }
  return false;
}
async function sessionUser(req,env){
  const h=req.headers.get('Authorization')||'';
  const token=h.startsWith('Bearer ')?h.slice(7).trim():'';
  if(!token)return null;
  const hash=await sha256(token);
  const row=await env.DB.prepare(`SELECT s.id session_id,s.expires_at,s.revoked_at,u.id,u.email,u.name,u.picture,u.role,u.agent_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).bind(hash).first();
  if(!row||row.revoked_at||new Date(row.expires_at)<=new Date())return null;
  return {...row,token_hash:hash};
}
async function ownerAgentId(env,parts){
  const q=async(sql,id)=>{const r=await env.DB.prepare(sql).bind(id).first();return r?r.agent_id:null;};
  if(parts[0]==='contracts'&&parts[1])return q('SELECT agent_id FROM contracts WHERE id=?',Number(parts[1]));
  if(parts[0]==='properties'&&parts[1])return q('SELECT agent_id FROM properties WHERE id=?',Number(parts[1]));
  if(['owners','tenants','leads'].includes(parts[0])&&parts[1])return q(`SELECT agent_id FROM ${parts[0]} WHERE id=?`,Number(parts[1]));
  if(parts[0]==='invoices'&&parts[1])return q('SELECT c.agent_id FROM invoices i JOIN contracts c ON c.id=i.contract_id WHERE i.id=?',Number(parts[1]));
  if(parts[0]==='transfers'&&parts[1])return q('SELECT c.agent_id FROM transfers t JOIN contracts c ON c.id=t.contract_id WHERE t.id=?',Number(parts[1]));
  if(parts[0]==='inspections'&&parts[1])return q('SELECT c.agent_id FROM inspections i JOIN contracts c ON c.id=i.contract_id WHERE i.id=?',Number(parts[1]));
  if(parts[0]==='inspection-photos'&&parts[1])return q('SELECT c.agent_id FROM inspection_photos p JOIN inspections i ON i.id=p.inspection_id JOIN contracts c ON c.id=i.contract_id WHERE p.id=?',Number(parts[1]));
  if(parts[0]==='photos'&&parts[1])return q('SELECT p.agent_id FROM property_photos ph JOIN properties p ON p.id=ph.property_id WHERE ph.id=?',Number(parts[1]));
  return undefined;
}
async function audit(env,user,method,parts,status){
  try{await env.DB.prepare('INSERT INTO audit_log (user_id,role,action,resource,resource_id,status) VALUES (?,?,?,?,?,?)')
    .bind(user.id,user.role,method,parts[0]||'',parts[1]||null,status).run();}catch(e){}
}
function filterForUser(user,parts,data){
  if(!data||typeof data!=='object')return data;
  if(user.role==='secretaria'&&parts[0]==='contracts'&&(!user.permissions||user.permissions.financeiro==='sem_acesso')){
    if(Array.isArray(data.contracts)){data.indicators={active_contracts:data.indicators?.active_contracts||0};}
    for(const k of ['invoices','transfers','charges','contract_charges'])delete data[k];
    if(data.contract){for(const k of ['rent','condo_fee','iptu','other_fees','admin_fee_pct','intermediation_pct'])delete data.contract[k];}
  }
  if(user.role!=='corretor')return data;
  const own=(rows)=>Array.isArray(rows)?rows.filter(r=>r.agent_id==null||Number(r.agent_id)===Number(user.agent_id)):rows;
  if(Array.isArray(data))return own(data);
  if(Array.isArray(data.contracts))data.contracts=own(data.contracts);
  if(data.contract&&Number(data.contract.agent_id)!==Number(user.agent_id))return null;
  return data;
}

// Perfil do corretor: foto, CRECI, WhatsApp e e mail de contato.
// A foto fica em agent_photos, no D1, como as fotos de imovel. Sem R2 e sem custo novo.
const CRECI_UFS=['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
function parseCreci(value){
  const text=String(value||'').trim().toUpperCase();
  const m=text.match(/CRECI[-\s]?([A-Z]{2})\s*(\d{3,7})(?:[-\s]?([FJ]))?/)||text.match(/^(\d{3,7})(?:[-\s]?([FJ]))?$/);
  if(!m)return null;
  if(m.length===4)return {uf:m[1],number:m[2],type:m[3]||'F'};
  return {uf:'',number:m[1],type:m[2]||'F'};
}
function validCreci(value){
  const c=parseCreci(value);
  return !!(c&&CRECI_UFS.includes(c.uf)&&/^\d{3,7}$/.test(c.number));
}
function buildCreci(body){
  const number=String(body.creci_number||'').replace(/\D/g,'');
  const uf=String(body.creci_uf||'').trim().toUpperCase();
  const type=String(body.creci_type||'F').trim().toUpperCase()==='J'?'J':'F';
  if(!number&&!uf&&body.creci)return validCreci(body.creci)?String(body.creci).trim().toUpperCase():null;
  if(!/^\d{3,7}$/.test(number)||!CRECI_UFS.includes(uf))return null;
  return 'CRECI-'+uf+' '+number+'-'+type;
}
async function agentProfile(env,agentId){
  const a=await env.DB.prepare('SELECT id,name,creci,whatsapp,email,plan,verified FROM agents WHERE id=?').bind(agentId).first();
  if(!a)return null;
  let photo=null;
  try{photo=await env.DB.prepare('SELECT updated_at FROM agent_photos WHERE agent_id=?').bind(agentId).first();}catch(e){}
  const c=parseCreci(a.creci)||{uf:'',number:'',type:'F'};
  return {...a,creci_number:c.number,creci_uf:c.uf,creci_type:c.type,
    photo_url:photo?'/agents/'+a.id+'/photo?v='+encodeURIComponent(String(photo.updated_at||'')):null};
}
async function saveAgentProfile(req,env,agentId){
  const body=await req.json().catch(()=>({}));
  const name=String(body.name||'').trim();
  if(!name)return json({error:'Informe o nome do corretor.',code:'name_required'},400);
  const creci=buildCreci(body);
  if(!creci)return json({error:'Informe o número do CRECI e a UF, por exemplo 17956 e ES. Sem CRECI válido o corretor não anuncia imóvel.',code:'creci_invalid'},400);
  const whatsapp=String(body.whatsapp||'').trim();
  if(whatsapp&&!/^\d{10,13}$/.test(whatsapp.replace(/\D/g,'')))
    return json({error:'Confira o WhatsApp com DDD, só números.',code:'whatsapp_invalid'},400);
  const email=String(body.email||'').trim();
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return json({error:'Confira o e mail de contato.',code:'email_invalid'},400);
  const exists=await env.DB.prepare('SELECT id FROM agents WHERE id=?').bind(agentId).first();
  if(!exists)return json({error:'Corretor não encontrado.',code:'not_found'},404);
  await env.DB.prepare('UPDATE agents SET name=?,creci=?,whatsapp=?,email=? WHERE id=?')
    .bind(name,creci,whatsapp||null,email||null,agentId).run();
  return json({ok:true,profile:await agentProfile(env,agentId)});
}
async function saveAgentPhoto(req,env,agentId){
  const exists=await env.DB.prepare('SELECT id FROM agents WHERE id=?').bind(agentId).first();
  if(!exists)return json({error:'Corretor não encontrado.',code:'not_found'},404);
  const form=await req.formData().catch(()=>null);
  const file=form?form.get('photo'):null;
  if(!file||typeof file!=='object'||!file.size)
    return json({error:'Envie a foto do corretor.',code:'photo_required'},400);
  if(file.type&&!String(file.type).startsWith('image/'))
    return json({error:'O arquivo precisa ser uma imagem.',code:'photo_invalid'},400);
  const buf=await file.arrayBuffer();
  if(buf.byteLength>2_000_000)
    return json({error:'Foto acima de 2 MB. Reduza a foto e tente de novo.',code:'photo_too_large'},400);
  await env.DB.prepare(`INSERT INTO agent_photos (agent_id,data,mime,filename,updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(agent_id) DO UPDATE SET data=excluded.data,mime=excluded.mime,filename=excluded.filename,updated_at=CURRENT_TIMESTAMP`)
    .bind(agentId,buf,file.type||'image/jpeg',file.name||'foto.jpg').run();
  return json({ok:true,profile:await agentProfile(env,agentId)},201);
}
async function removeAgentPhoto(env,agentId){
  await env.DB.prepare('DELETE FROM agent_photos WHERE agent_id=?').bind(agentId).run();
  return json({ok:true,profile:await agentProfile(env,agentId)});
}
// Rotas do proprio corretor. Secretaria e financeiro nao editam perfil de corretor.
async function meRoute(req,env,parts,user,url){
  if(parts[1]==='properties'&&!parts[2]&&req.method==='GET'){
    if(user.role==='financeiro')return json({error:'Seu papel não acessa os imóveis cadastrados.',code:'forbidden'},403);
    let where='',args=[];
    if(user.role==='corretor'){where='WHERE p.agent_id=?';args=[user.agent_id];}
    else if(url.searchParams.get('agent_id')){where='WHERE p.agent_id=?';args=[Number(url.searchParams.get('agent_id'))];}
    const stmt=env.DB.prepare(`SELECT p.*,
      (SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,
      (SELECT COUNT(*) FROM property_photos ph WHERE ph.property_id=p.id) photo_count,
      a.name agent,a.creci agent_creci,
      (SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url
      FROM properties p JOIN agents a ON a.id=p.agent_id ${where} ORDER BY p.id DESC`);
    const {results}=args.length?await stmt.bind(...args).all():await stmt.all();
    return json({properties:results});
  }
  if(parts[1]!=='profile')return json({error:'not found'},404);
  if(!['administrador','corretor'].includes(user.role))
    return json({error:'Só o corretor edita o próprio perfil. Secretaria e financeiro não editam perfil de corretor.',code:'forbidden'},403);
  if(!user.agent_id)
    return json({error:'Sua conta ainda não está vinculada a um corretor. Fale com o administrador.',code:'agent_not_linked'},400);
  const agentId=Number(user.agent_id);
  if(!parts[2]&&req.method==='GET'){
    const profile=await agentProfile(env,agentId);
    return profile?json({profile}):json({error:'Corretor não encontrado.',code:'not_found'},404);
  }
  if(!parts[2]&&req.method==='PUT')return saveAgentProfile(req,env,agentId);
  if(parts[2]==='photo'&&req.method==='POST')return saveAgentPhoto(req,env,agentId);
  if(parts[2]==='photo'&&req.method==='DELETE')return removeAgentPhoto(env,agentId);
  return json({error:'not found'},404);
}

// Tela de usuarios: somente administrador lista, libera e troca papel.
async function adminRoute(req,env,parts,user){
  if(parts[1]==='users'&&!parts[2]&&req.method==='GET'){
    const {results}=await env.DB.prepare(`SELECT u.id,u.name,u.email,u.picture,u.role,u.agent_id,u.last_login_at,u.created_at,a.name agent_name,a.creci agent_creci FROM users u LEFT JOIN agents a ON a.id=u.agent_id ORDER BY CASE WHEN u.role='pendente' THEN 0 ELSE 1 END,u.name,u.email`).all();
    let overrides=[];
    try{overrides=(await env.DB.prepare('SELECT user_id,module,level FROM user_module_permissions').all()).results;}catch(e){}
    for(const u of results){
      u.permissions=defaultPermissions(u.role);
      if(u.role!=='administrador')for(const o of overrides)if(Number(o.user_id)===Number(u.id)&&u.permissions[o.module]!==undefined&&LEVELS.includes(o.level))u.permissions[o.module]=o.level;
      if(u.role!=='administrador')u.permissions.usuarios='sem_acesso';
    }
    await audit(env,user,'GET',['users',null],200);
    return json({users:results,modules:MODULES,levels:LEVELS});
  }
  if(parts[1]==='agents'&&!parts[2]&&req.method==='GET'){
    const {results}=await env.DB.prepare('SELECT id,name,creci,whatsapp,email,plan,verified FROM agents ORDER BY name').all();
    const agents=[];
    for(const a of results)agents.push(await agentProfile(env,a.id));
    return json({agents});
  }
  if(parts[1]==='agents'&&parts[2]&&parts[3]==='profile'&&req.method==='PUT'){
    const res=await saveAgentProfile(req,env,Number(parts[2]));
    await audit(env,user,'PUT',['agents',parts[2]],res.status);
    return res;
  }
  if(parts[1]==='agents'&&parts[2]&&parts[3]==='photo'&&req.method==='POST'){
    const res=await saveAgentPhoto(req,env,Number(parts[2]));
    await audit(env,user,'POST',['agents',parts[2]],res.status);
    return res;
  }
  if(parts[1]==='agents'&&parts[2]&&parts[3]==='photo'&&req.method==='DELETE'){
    const res=await removeAgentPhoto(env,Number(parts[2]));
    await audit(env,user,'DELETE',['agents',parts[2]],res.status);
    return res;
  }
  if(parts[1]==='users'&&parts[2]&&req.method==='PUT'){
    const id=Number(parts[2]);
    const body=await req.json().catch(()=>({}));
    const role=String(body.role||'');
    const agentId=(body.agent_id===null||body.agent_id===undefined||body.agent_id==='')?null:Number(body.agent_id);
    if(!ALL_ROLES.includes(role))return json({error:'Escolha um papel valido.',code:'invalid_role'},400);
    const target=await env.DB.prepare('SELECT id,role,agent_id FROM users WHERE id=?').bind(id).first();
    if(!target)return json({error:'Usuario nao encontrado.',code:'not_found'},404);
    if(id===Number(user.id)&&role!=='administrador')
      return json({error:'Voce nao pode rebaixar o seu proprio acesso de administrador.',code:'self_demote'},403);
    if(target.role==='administrador'&&role!=='administrador'){
      const c=await env.DB.prepare("SELECT COUNT(*) total FROM users WHERE role='administrador'").first();
      if(Number(c.total)<=1)return json({error:'O sistema precisa de pelo menos um administrador.',code:'last_admin'},403);
    }
    if(role==='corretor'&&!agentId)
      return json({error:'Escolha o corretor vinculado para liberar este usuario como corretor.',code:'agent_required'},400);
    if(agentId){
      const agent=await env.DB.prepare('SELECT id FROM agents WHERE id=?').bind(agentId).first();
      if(!agent)return json({error:'Corretor vinculado nao encontrado.',code:'agent_not_found'},400);
    }
    await env.DB.prepare('UPDATE users SET role=?,agent_id=? WHERE id=?').bind(role,agentId,id).run();
    if(body.permissions&&typeof body.permissions==='object'&&role!=='administrador'){
      for(const m of MODULES){
        if(m.key==='usuarios')continue;
        const level=body.permissions[m.key];
        if(!LEVELS.includes(level))continue;
        await env.DB.prepare('INSERT INTO user_module_permissions (user_id,module,level) VALUES (?,?,?) ON CONFLICT(user_id,module) DO UPDATE SET level=excluded.level').bind(id,m.key,level).run();
      }
    }
    await audit(env,user,'PUT',['users',String(id)],200);
    const updated=await env.DB.prepare(`SELECT u.id,u.name,u.email,u.picture,u.role,u.agent_id,u.last_login_at,u.created_at,a.name agent_name,a.creci agent_creci FROM users u LEFT JOIN agents a ON a.id=u.agent_id WHERE u.id=?`).bind(id).first();
    updated.permissions=await loadPermissions(env,updated);
    return json({ok:true,user:updated});
  }
  return json({error:'not found'},404);
}

export const __test={roleAllowed,isPublic,filterForUser,sha256,moduleFor,moduleAllowed,defaultPermissions,MODULES,parseCreci,validCreci,buildCreci};
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...cors}});
const TABLES={agents:['name','creci','whatsapp','email','plan','verified'],cities:['name','uf'],districts:['city_id','name'],owners:['agent_id','name','phone','email','document','notes'],tenants:['agent_id','name','phone','email','document','notes'],properties:['agent_id','owner_id','tenant_id','city_id','district_id','title','type','subtype','purpose','price','city','district','address','zip','beds','baths','parking','area','condo_fee','iptu','due_day','description','authorized','status','confirmed_at','uf','address_number','complement','show_address','suites','area_total','features','payment_terms','guarantees','other_monthly'],leads:['property_id','agent_id','channel'],plans:['name','price_month','max_properties','highlights']};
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


// Pagina propria do imovel: detalhe publico, previa de compartilhamento e lead de visita.
const escHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moneyBR=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
function publicPropertyRow(r){
  if(!r)return null;
  r.monthly_total=r.purpose==='Locação'?Number(r.price||0)+Number(r.condo_fee||0)+Number(r.iptu||0)+Number(r.other_monthly||0):null;
  if(!Number(r.show_address)){r.address=null;r.address_number=null;r.complement=null;r.zip=null;}
  delete r.owner_id;delete r.tenant_id;delete r.due_day;
  return r;
}
async function fetchPublicProperty(env,id){
  const row=await env.DB.prepare(`SELECT p.*,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp,(SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url FROM properties p JOIN agents a ON a.id=p.agent_id WHERE p.id=?`).bind(id).first();
  if(!row)return null;
  const available=row.status==='Disponível'&&Number(row.authorized)===1;
  const photos=(await env.DB.prepare('SELECT id,filename,mime,is_cover,sort FROM property_photos WHERE property_id=? ORDER BY is_cover DESC,sort,id').bind(id).all()).results.map(ph=>({...ph,url:'/photos/'+ph.id}));
  const similar=(await env.DB.prepare(`SELECT p.id,p.title,p.type,p.subtype,p.purpose,p.price,p.city,p.district,p.beds,p.baths,p.parking,p.area,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo FROM properties p WHERE p.status='Disponível' AND p.authorized=1 AND p.id<>? AND (p.purpose=? OR p.type=? OR p.city=?) ORDER BY (p.purpose=?) DESC,(p.city=?) DESC,p.id DESC LIMIT 6`).bind(id,row.purpose,row.type,row.city,row.purpose,row.city).all()).results;
  return {property:publicPropertyRow(row),photos,similar,available};
}
function shareSummary(p){
  const price=moneyBR(p.price)+(p.purpose==='Locação'?'/mês':'');
  const place=[p.district,p.city].filter(Boolean).join(', ');
  const specs=[p.beds?p.beds+' quartos':'',p.baths?p.baths+' banheiros':'',p.area?p.area+' m²':''].filter(Boolean).join(' · ');
  return {title:p.title+' · '+price,description:[place,specs,p.purpose==='Locação'&&p.monthly_total?'Custo mensal total '+moneyBR(p.monthly_total):'',String(p.description||'').slice(0,140)].filter(Boolean).join(' · ')};
}
async function publicPropertyRoute(req,env,parts,url){
  const id=Number(parts[2]);
  if(!id)return json({error:'Imóvel não encontrado.',code:'not_found'},404);
  const data=await fetchPublicProperty(env,id);
  if(parts[3]==='visit'&&req.method==='POST'){
    if(!data||!data.available)return json({error:'Este imóvel não está disponível para visita.',code:'unavailable'},404);
    const body=await req.json().catch(()=>({}));
    const name=String(body.name||'').trim().slice(0,120);
    const phone=String(body.phone||'').replace(/\D/g,'').slice(0,15);
    const when=String(body.preferred_when||'').trim().slice(0,120);
    if(name.length<2||phone.length<10)return json({error:'Informe seu nome e um telefone válido com DDD.',code:'lead_invalid'},400);
    let leadId=null;
    try{
      const r=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel,name,phone,preferred_when,origin) VALUES (?,?,?,?,?,?,?)').bind(id,data.property.agent_id,'agendar_visita',name,phone,when||null,String(body.origin||'pagina_do_imovel').slice(0,60)).run();
      leadId=r.meta.last_row_id;
    }catch(e){
      const r=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel) VALUES (?,?,?)').bind(id,data.property.agent_id,'agendar_visita').run();
      leadId=r.meta.last_row_id;
    }
    return json({ok:true,lead_id:leadId,agent_whatsapp:data.property.agent_whatsapp||null},201);
  }
  if(!data)return json({error:'Imóvel não encontrado.',code:'not_found',similar:[]},404);
  if(parts[3]==='share'&&req.method==='GET'){
    const p=data.property,sum=shareSummary(p);
    const page='https://imobri.com.br/imovel.html?id='+id;
    const image=p.cover_photo?url.origin+p.cover_photo:'https://imobri.com.br/assets/imobri_app_verde.svg';
    const html='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+escHtml(sum.title)+' · Imobri</title>'
      +'<meta name="description" content="'+escHtml(sum.description)+'">'
      +'<meta property="og:type" content="website"><meta property="og:site_name" content="Imobri">'
      +'<meta property="og:title" content="'+escHtml(sum.title)+'">'
      +'<meta property="og:description" content="'+escHtml(sum.description)+'">'
      +'<meta property="og:image" content="'+escHtml(image)+'">'
      +'<meta property="og:url" content="https://imobri.com.br/imovel/'+id+'">'
      +'<meta name="twitter:card" content="summary_large_image">'
      +'<meta http-equiv="refresh" content="0;url='+page+'"></head>'
      +'<body><p>Abrindo o imóvel no Imobri. <a href="'+page+'">Continuar</a></p>'
      +'<script>location.replace('+JSON.stringify(page)+')<\/script></body></html>';
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=300',...cors}});
  }
  if(!data.available)return json({error:'Este imóvel não está mais disponível.',code:'unavailable',similar:data.similar},404);
  return json({property:data.property,photos:data.photos,similar:data.similar,share:shareSummary(data.property)});
}

async function handle(req,env){

 if(req.method==='OPTIONS') return new Response(null,{headers:cors});
 const url=new URL(req.url), parts=url.pathname.split('/').filter(Boolean);
 if(parts[0]==='health') return json({ok:true,service:'imovia-api'});
 if(['contracts','invoices','transfers','contract-charges','collection-rules','collection-events','inspections','inspection-photos'].includes(parts[0])){const r=await p1Route(req.clone(),env,parts,url); if(r) return r; const r2=await rentalsRoute(req,env,parts,url); if(r2) return r2;}
 if(parts[0]==='public'&&parts[1]==='properties'&&parts[2])return publicPropertyRoute(req,env,parts,url);
 if(parts[0]==='public'&&parts[1]==='properties'){
   const {results}=await env.DB.prepare(`SELECT p.*,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp,p.agent_id,(SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url FROM properties p JOIN agents a ON a.id=p.agent_id WHERE p.status='Disponível' AND p.authorized=1 ORDER BY p.id DESC`).all();
   for(const r of results){
     r.monthly_total=r.purpose==='Locação'?Number(r.price||0)+Number(r.condo_fee||0)+Number(r.iptu||0)+Number(r.other_monthly||0):null;
     if(!Number(r.show_address)){r.address=null;r.address_number=null;r.complement=null;r.zip=null;}
   }
   return json(results);
 }

 if(parts[0]==='auth'&&parts[1]==='google'&&req.method==='POST'){
   const {credential}=await req.json().catch(()=>({}));
   if(!credential) return json({error:'credential required'},400);
   const r=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential));
   if(!r.ok) return json({error:'invalid token'},401);
   const p=await r.json();
   if(p.aud!=='813195938308-5s37v5mplhd2cr8f1lpqf1rvkr6ot4to.apps.googleusercontent.com') return json({error:'wrong audience'},401);
   await env.DB.prepare(`INSERT INTO users (google_sub,email,name,picture,role,last_login_at) VALUES (?,?,?,?,'pendente',CURRENT_TIMESTAMP) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email,name=excluded.name,picture=excluded.picture,last_login_at=CURRENT_TIMESTAMP`).bind(p.sub,p.email,p.name||null,p.picture||null).run();
   const user=await env.DB.prepare(`SELECT id,email,name,picture,role,agent_id FROM users WHERE google_sub=?`).bind(p.sub).first();
   const token=newToken();const expires=new Date(Date.now()+SESSION_DAYS*864e5).toISOString();
   await env.DB.prepare('INSERT INTO sessions (user_id,token_hash,expires_at) VALUES (?,?,?)').bind(user.id,await sha256(token),expires).run();
   user.permissions=await loadPermissions(env,user);
   return json({ok:true,user,session_token:token,expires_at:expires});
 }

 if(parts[0]==='agents'&&parts[1]&&parts[2]==='photo'&&req.method==='GET'){
   let row=null;
   try{row=await env.DB.prepare('SELECT data,mime FROM agent_photos WHERE agent_id=?').bind(Number(parts[1])).first();}catch(e){}
   if(!row||!row.data) return json({error:'Foto do corretor não encontrada.'},404);
   const bytes=row.data instanceof ArrayBuffer?row.data:new Uint8Array(row.data);
   return new Response(bytes,{headers:{'Content-Type':row.mime||'image/jpeg','Cache-Control':'public, max-age=86400',...cors}});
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
     if(!files.length) return json({error:'Envie ao menos uma foto.'},400);
     const hasCoverChoice=form.get('coverIndex')!==null;
     const before=await env.DB.prepare('SELECT COUNT(*) total,COALESCE(MAX(sort),-1) max_sort FROM property_photos WHERE property_id=?').bind(pid).first();
     if(hasCoverChoice)await env.DB.prepare(`UPDATE property_photos SET is_cover=0 WHERE property_id=?`).bind(pid).run();
     let saved=[];
     for(let i=0;i<files.length;i++){
       const f=files[i]; const buf=await f.arrayBuffer();
       if(buf.byteLength>2_000_000) return json({error:'Foto acima de 2 MB: '+f.name+'. Reduza a foto e tente de novo.'},400);
       const isCover=hasCoverChoice?(i===coverIndex?1:0):(Number(before.total)===0&&i===0?1:0);
       const r=await env.DB.prepare(`INSERT INTO property_photos (property_id,url,sort,is_cover,mime,filename,data) VALUES (?,?,?,?,?,?,?)`).bind(pid,'',Number(before.max_sort)+1+i,isCover,f.type||'image/jpeg',f.name,buf).run();
       const id=r.meta.last_row_id;
       await env.DB.prepare(`UPDATE property_photos SET url=? WHERE id=?`).bind('/photos/'+id,id).run();
       saved.push({id,filename:f.name,is_cover:isCover,url:'/photos/'+id});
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
   const row=await env.DB.prepare('SELECT property_id,is_cover FROM property_photos WHERE id=?').bind(Number(parts[1])).first();
   if(!row) return json({error:'Foto não encontrada.'},404);
   await env.DB.prepare(`DELETE FROM property_photos WHERE id=?`).bind(Number(parts[1])).run();
   if(row.is_cover){
     const next=await env.DB.prepare('SELECT id FROM property_photos WHERE property_id=? ORDER BY sort,id LIMIT 1').bind(row.property_id).first();
     if(next)await env.DB.prepare('UPDATE property_photos SET is_cover=1 WHERE id=?').bind(next.id).run();
   }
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
}
export default { async fetch(req,env){
 const url=new URL(req.url), parts=url.pathname.split('/').filter(Boolean);
 if(isPublic(req.method,parts))return handle(req,env);
 const user=await sessionUser(req,env).catch(()=>null);
 if(!user)return json({error:'Sessao invalida ou expirada. Entre novamente.',code:'unauthorized'},401);
 if(parts[0]==='auth'&&parts[1]==='me'&&req.method==='GET')return json({ok:true,user:{id:user.id,email:user.email,name:user.name,picture:user.picture,role:user.role,agent_id:user.agent_id,permissions:await loadPermissions(env,user)}});
 if(parts[0]==='auth'&&parts[1]==='logout'&&req.method==='POST'){
   await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=?').bind(user.token_hash).run();
   await audit(env,user,req.method,parts,200);return json({ok:true});
 }
 if(!ROLES.includes(user.role))return json({error:'Acesso aguardando liberacao do administrador.',code:'pending_role'},403);
 user.permissions=await loadPermissions(env,user);
 if(parts[0]==='contracts'&&(parts[2]==='cancel'||req.method==='DELETE')&&!['administrador','corretor'].includes(user.role))
   return json({error:'Seu papel nao permite cancelar ou excluir contrato.',code:'forbidden'},403);
 if(!moduleAllowed(user.permissions,req.method,parts))return json({error:'Voce nao tem acesso a este modulo ou a esta acao.',code:'forbidden_module'},403);
 if(parts[0]==='admin')return adminRoute(req,env,parts,user);
 if(parts[0]==='me'){
   const res=await meRoute(req,env,parts,user,url);
   if(req.method!=='GET')await audit(env,user,req.method,parts,res.status);
   return res;
 }
 if(parts[0]==='agents'&&req.method!=='GET'&&user.role!=='administrador')
   return json({error:'Perfil de corretor se edita em Meu perfil. Você não edita o perfil de outro corretor.',code:'forbidden'},403);
 if(parts[0]==='properties'&&((!parts[1]&&req.method==='POST')||(parts[1]&&req.method==='PUT'))){
   const body=await req.clone().json().catch(()=>({}));
   const faltando=[];
   if(!String(body.title||'').trim())faltando.push('título do anúncio');
   if(!['Venda','Locação'].includes(body.purpose))faltando.push('finalidade, venda ou locação');
   if(!String(body.type||'').trim())faltando.push('tipo de imóvel');
   if(!(Number(body.price)>0))faltando.push('preço maior que zero');
   if(!String(body.city||'').trim())faltando.push('cidade');
   if(!String(body.district||'').trim())faltando.push('bairro');
   if(!Number(body.authorized))faltando.push('confirmação da autorização escrita do proprietário');
   if(body.purpose==='Locação'&&!String(Array.isArray(body.guarantees)?body.guarantees.join(', '):body.guarantees||'').trim())faltando.push('garantia aceita na locação');
   if(faltando.length)return json({error:'Complete antes de publicar: '+faltando.join(', ')+'.',code:'property_invalid',fields:faltando},400);
   for(const k of ['features','payment_terms','guarantees'])if(Array.isArray(body[k]))body[k]=body[k].map(v=>String(v).trim()).filter(Boolean).join(', ');
   body.title=String(body.title).trim().slice(0,90);
   if(body.description)body.description=String(body.description).slice(0,6000);
   body.subtype=body.subtype?String(body.subtype).trim().slice(0,60):null;
   body.show_address=Number(body.show_address)?1:0;
   if(req.method==='PUT'&&user.role==='corretor')delete body.agent_id;
   body.monthly_total=body.purpose==='Locação'?Number(body.price||0)+Number(body.condo_fee||0)+Number(body.iptu||0)+Number(body.other_monthly||0):null;
   req=new Request(req,{body:JSON.stringify(body),headers:{'Content-Type':'application/json',Authorization:req.headers.get('Authorization')||''}});
   if(req.method==='POST'||user.role==='administrador'){
     const agentId=user.role==='corretor'?Number(user.agent_id):Number(body.agent_id||user.agent_id||1);
     const agent=await env.DB.prepare('SELECT id,creci FROM agents WHERE id=?').bind(agentId).first();
     if(!agent||!validCreci(agent.creci))
       return json({error:'Para anunciar imóvel, o corretor precisa ter o número do CRECI com UF no perfil. Complete em Meu perfil e tente de novo.',code:'creci_required'},400);
   }

 }
 if(user.role==='corretor'){
   const owner=await ownerAgentId(env,parts).catch(()=>undefined);
   if(owner!==undefined&&owner!==null&&Number(owner)!==Number(user.agent_id))
     return json({error:'Este registro pertence a outro corretor.',code:'forbidden_owner'},403);
   // Criacao sempre vinculada ao proprio corretor, mesmo se o corpo disser outro.
   if(req.method==='POST'&&['contracts','properties','owners','tenants','leads'].includes(parts[0])&&!parts[1]){
     const body=await req.clone().json().catch(()=>null);
     if(body){body.agent_id=user.agent_id;req=new Request(req,{body:JSON.stringify(body),headers:{'Content-Type':'application/json',Authorization:req.headers.get('Authorization')||''}});}
   }
 }
 const res=await handle(req,env);
 if(req.method!=='GET')await audit(env,user,req.method,parts,res.status);
 const ct=res.headers.get('Content-Type')||'';
 if(req.method==='GET'&&ct.includes('application/json')&&(user.role==='corretor'||user.role==='secretaria')){
   const data=await res.clone().json().catch(()=>null);
   if(data){const filtered=filterForUser(user,parts,data);
     if(filtered===null)return json({error:'Este registro pertence a outro corretor.',code:'forbidden_owner'},403);
     return json(filtered,res.status);}
 }
 return res;
}};
