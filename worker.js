
// Acesso seguro com papeis. Token opaco, somente o hash fica no banco.
const ROLES=['administrador','corretor','secretaria','financeiro'];
const ALL_ROLES=[...ROLES,'cliente','pendente'];
const CLIENT_ROLES=['cliente','pendente'];
const SESSION_DAYS=30;
// Renovacao deslizante: usando o app, a sessao empurra o vencimento
// para 30 dias a frente. Sem uso por 30 dias, pede login de novo.
const SESSION_RENEW_WHEN_DAYS_LEFT=25;
const ROLE_RANK={administrador:4,corretor:3,secretaria:2,financeiro:2,cliente:1,pendente:1};
const enc=new TextEncoder();
const b64url=(buf)=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function sha256(text){return b64url(await crypto.subtle.digest('SHA-256',enc.encode(text)));}
function newToken(){const b=new Uint8Array(32);crypto.getRandomValues(b);return b64url(b.buffer);}

// Login por e-mail e senha, criado pelo administrador para quem tem
// dificuldade com Google. Senha nunca em texto puro: PBKDF2 SHA-256 via
// WebCrypto, salt aleatorio por pessoa. Hash e salt nunca saem na API.
const PASSWORD_ITERATIONS=120000;
const PASSWORD_MIN=8;
function b64urlBytes(text){
  const b64=String(text||'').replace(/-/g,'+').replace(/_/g,'/');
  const bin=atob(b64+'='.repeat((4-b64.length%4)%4));
  return Uint8Array.from(bin,c=>c.charCodeAt(0));
}
async function pbkdf2(password,saltBytes,iterations){
  const key=await crypto.subtle.importKey('raw',enc.encode(String(password)),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:saltBytes,iterations},key,256);
  return b64url(bits);
}
async function hashPassword(password){
  const salt=new Uint8Array(16);crypto.getRandomValues(salt);
  return {password_hash:await pbkdf2(password,salt,PASSWORD_ITERATIONS),
    password_salt:b64url(salt.buffer),password_iterations:PASSWORD_ITERATIONS};
}
function timingSafeEqual(a,b){
  const x=String(a||''),y=String(b||'');
  let diff=x.length^y.length;
  for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x.charCodeAt(i)||0)^(y.charCodeAt(i)||0);
  return diff===0;
}
async function verifyPassword(password,user){
  if(!user||!user.password_hash||!user.password_salt)return false;
  const calc=await pbkdf2(password,b64urlBytes(user.password_salt),Number(user.password_iterations)||PASSWORD_ITERATIONS);
  return timingSafeEqual(calc,user.password_hash);
}
function normalizeEmail(value){return String(value||'').trim().toLowerCase().slice(0,160);}
function validEmail(value){return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(value));}
function validPassword(value){const s=String(value||'');return s.length>=PASSWORD_MIN&&s.length<=128;}
let authColumnsReady=false;
async function ensureAuthColumns(env){
  if(authColumnsReady)return;
  for(const sql of [
    'ALTER TABLE users ADD COLUMN password_hash TEXT',
    'ALTER TABLE users ADD COLUMN password_salt TEXT',
    'ALTER TABLE users ADD COLUMN password_iterations INTEGER',
    'ALTER TABLE users ADD COLUMN disabled_at TEXT']){
    try{await env.DB.prepare(sql).run();}catch(e){/* coluna ja existe */}
  }
  try{await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email))').run();}catch(e){/* duplicado antigo: a checagem na rota continua */}
  try{await env.DB.prepare('CREATE TABLE IF NOT EXISTS user_module_permissions (user_id INTEGER NOT NULL,module TEXT NOT NULL,level TEXT NOT NULL,PRIMARY KEY(user_id,module))').run();}catch(e){}
  authColumnsReady=true;
}
function publicUser(user){
  if(!user)return user;
  const out={...user};
  delete out.password_hash;delete out.password_salt;delete out.password_iterations;delete out.google_sub;
  out.has_password=user.has_password!==undefined?!!Number(user.has_password):!!user.password_hash;
  out.has_google=user.has_google!==undefined?!!Number(user.has_google):!!user.google_sub;
  out.active=!user.disabled_at;
  return out;
}
async function issueSession(env,user){
  const token=newToken();const expires=new Date(Date.now()+SESSION_DAYS*864e5).toISOString();
  await env.DB.prepare('INSERT INTO sessions (user_id,token_hash,expires_at) VALUES (?,?,?)').bind(user.id,await sha256(token),expires).run();
  const out=publicUser(user);
  out.role=out.role==='pendente'?'cliente':out.role;
  out.permissions=await loadPermissions(env,out);
  return {ok:true,user:out,session_token:token,expires_at:expires};
}
const isPublic=(method,parts)=>method==='OPTIONS'||parts[0]==='health'||(parts[0]==='public'&&(method==='GET'||method==='HEAD')&&parts[1]==='icons')||(parts[0]==='public'&&method==='GET'&&['properties','seo','sitemap.xml','robots.txt'].includes(parts[1]))||(parts[0]==='public'&&parts[1]==='properties'&&method==='POST'&&parts[3]==='visit')||(parts[0]==='public'&&parts[1]==='owner-leads'&&method==='POST'&&!parts[2])||(parts[0]==='public'&&parts[1]==='valuation'&&method==='POST'&&!parts[2])||(parts[0]==='public'&&parts[1]==='tenant-applications'&&method==='POST')||(parts[0]==='auth'&&parts[1]==='google'&&method==='POST')||(parts[0]==='auth'&&parts[1]==='password'&&method==='POST')||(parts[0]==='auth'&&parts[1]==='pair'&&method==='POST')||(parts[0]==='photos'&&method==='GET')||(parts[0]==='agents'&&parts[2]==='photo'&&method==='GET')||(parts[0]==='plans'&&method==='GET');

// Permissoes por modulo. O papel define o padrao inicial e o administrador ajusta por usuario.
const MODULES=[
 {key:'vitrine_imoveis',label:'Vitrine e imóveis'},
 {key:'cadastro_imovel',label:'Cadastro de imóvel'},
 {key:'alugueis_contratos',label:'Aluguéis e contratos'},
 {key:'financeiro',label:'Financeiro, faturas e repasses'},
 {key:'regua_cobranca',label:'Régua de cobrança'},
 {key:'relatorios_inteligencia',label:'Relatórios e inteligência'},
 {key:'usuarios',label:'Usuários'},{key:'avaliacoes',label:'Imóveis avaliados e comparáveis'},
 {key:'mensagens',label:'Mensagens e leads'},
 {key:'excluir_registros',label:'Excluir registros'},
 {key:'administracao_geral',label:'Administração geral, sem usuários e senhas'}];
const LEVELS=['sem_acesso','ver','editar'];
const ROLE_DEFAULTS={
 administrador:{vitrine_imoveis:'editar',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'editar',regua_cobranca:'editar',relatorios_inteligencia:'editar',usuarios:'editar',avaliacoes:'editar',mensagens:'editar',excluir_registros:'editar',administracao_geral:'editar'},
 corretor:{vitrine_imoveis:'editar',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'ver',regua_cobranca:'ver',relatorios_inteligencia:'ver',usuarios:'sem_acesso',avaliacoes:'editar',mensagens:'editar',excluir_registros:'editar',administracao_geral:'sem_acesso'},
 // Secretario atende todos os imoveis cadastrados: mensagens sem filtro
 // por corretor dono. Continua sem financeiro, sem usuarios e sem excluir,
 // salvo marcacao explicita do administrador nos modulos equivalentes.
 secretaria:{vitrine_imoveis:'editar',cadastro_imovel:'editar',alugueis_contratos:'editar',financeiro:'sem_acesso',regua_cobranca:'sem_acesso',relatorios_inteligencia:'ver',usuarios:'sem_acesso',avaliacoes:'editar',mensagens:'editar',excluir_registros:'sem_acesso',administracao_geral:'sem_acesso'},
 financeiro:{vitrine_imoveis:'ver',cadastro_imovel:'sem_acesso',alugueis_contratos:'ver',financeiro:'editar',regua_cobranca:'editar',relatorios_inteligencia:'ver',usuarios:'sem_acesso',avaliacoes:'sem_acesso',mensagens:'sem_acesso',excluir_registros:'sem_acesso',administracao_geral:'sem_acesso'},
 pendente:{vitrine_imoveis:'sem_acesso',cadastro_imovel:'sem_acesso',alugueis_contratos:'sem_acesso',financeiro:'sem_acesso',regua_cobranca:'sem_acesso',relatorios_inteligencia:'sem_acesso',usuarios:'sem_acesso',avaliacoes:'sem_acesso',mensagens:'sem_acesso',excluir_registros:'sem_acesso',administracao_geral:'sem_acesso'},
 cliente:{vitrine_imoveis:'sem_acesso',cadastro_imovel:'sem_acesso',alugueis_contratos:'sem_acesso',financeiro:'sem_acesso',regua_cobranca:'sem_acesso',relatorios_inteligencia:'sem_acesso',usuarios:'sem_acesso',avaliacoes:'sem_acesso',mensagens:'sem_acesso',excluir_registros:'sem_acesso',administracao_geral:'sem_acesso'}};
function defaultPermissions(role){return {...(ROLE_DEFAULTS[role]||ROLE_DEFAULTS.pendente)};}
async function loadPermissions(env,user){
  const perms=defaultPermissions(user.role);
  if(user.role==='administrador'||!ROLES.includes(user.role))return perms;
  try{
    const {results}=await env.DB.prepare('SELECT module,level FROM user_module_permissions WHERE user_id=?').bind(user.id).all();
    for(const r of results)if(perms[r.module]!==undefined&&LEVELS.includes(r.level))perms[r.module]=r.level;
  }catch(e){/* tabela ainda nao criada: vale o padrao do papel */}
  perms.usuarios='sem_acesso';
  return perms;
}
function moduleFor(parts,method){
  const p=parts[0];
  if(p==='admin'&&['valuations','comparables'].includes(parts[1]))return 'avaliacoes';
  if(p==='admin'&&parts[1]==='agents')return 'administracao_geral';
  if(p==='admin'||p==='users')return 'usuarios';
  if(p==='collection-rules'||p==='collection-events')return 'regua_cobranca';
  if(['invoices','transfers','contract-charges'].includes(p))return 'financeiro';
  if(['contracts','inspections','inspection-photos'].includes(p))return 'alugueis_contratos';
  if(['owners','tenants'].includes(p))return 'alugueis_contratos';
  if(p==='mensagens')return 'mensagens';
  if(p==='leads'||p==='owner-leads'||p==='marketplace')return 'vitrine_imoveis';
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

// Secretario: rotina operacional sim. Exclusao, financeiro, planos,
// configuracao e administracao geral so com marcacao explicita do
// administrador no modulo equivalente. Gestao de usuarios e senhas
// nunca: so o administrador geral cria, edita, redefine e desativa,
// mesmo que o papel continue secretaria com outros modulos liberados.
function secretarioBlocked(method,parts,perms){
  const p=perms||{};
  const podeExcluir=p.excluir_registros==='editar';
  const podeAdministrar=p.administracao_geral==='editar';
  const write=method!=='GET';
  if(parts[0]==='admin'&&parts[1]==='users')return true;
  if(parts[0]==='users')return true;
  if(method==='DELETE'&&parts[0]!=='photos'&&!podeExcluir)return true;
  if(['invoices','transfers','contract-charges'].includes(parts[0])&&p.financeiro!=='editar')return true;
  if(['collection-rules','collection-events'].includes(parts[0])&&p.regua_cobranca!=='editar')return true;
  if(parts[0]==='contracts'&&parts[2]==='cancel'&&!podeExcluir)return true;
  if(['plans','agents','cities','districts'].includes(parts[0])&&write&&!podeAdministrar)return true;
  if(parts[0]==='admin'){
    const operacional=(parts[1]==='client-activity'&&method==='GET')||(parts[1]==='proposals'&&parts[2]&&method==='PUT')||(['valuations','comparables'].includes(parts[1])&&(method!=='DELETE'||podeExcluir))||(parts[1]==='agents'&&podeAdministrar);
    return !operacional;
  }
  return false;
}
function roleAllowed(role,method,parts,perms){
  if(role==='administrador')return true;
  if(parts[0]==='users')return false;
  if(parts[0]==='admin'&&parts[1]==='users')return false;
  const write=method!=='GET';
  const fin=['invoices','transfers','contract-charges','collection-rules','collection-events'].includes(parts[0]);
  if(role==='financeiro'){
    if(parts[0]==='mensagens')return false;
    if(fin)return true;
    if(parts[0]==='contracts')return !write||parts[2]==='late-simulation';
    return false;
  }
  if(role==='secretaria'){
    if(secretarioBlocked(method,parts,perms))return false;
    if(parts[0]==='contracts'&&(parts[2]==='cancel'||method==='DELETE')&&!(perms&&perms.excluir_registros==='editar'))return false;
    if(['agents','plans'].includes(parts[0])&&write&&!(perms&&perms.administracao_geral==='editar'))return false;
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
  await ensureAuthColumns(env);
  const hash=await sha256(token);
  const row=await env.DB.prepare(`SELECT s.id session_id,s.expires_at,s.revoked_at,u.id,u.email,u.name,u.picture,u.role,u.agent_id,u.phone,u.disabled_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).bind(hash).first();
  if(!row)return {session_error:'session_invalid'};
  if(row.disabled_at)return {session_error:'session_revoked'};
  if(row.revoked_at)return {session_error:'session_revoked'};
  if(new Date(row.expires_at)<=new Date())return {session_error:'session_expired'};
  let expiresAt=row.expires_at;
  const diasRestantes=(new Date(row.expires_at)-Date.now())/864e5;
  if(diasRestantes<SESSION_RENEW_WHEN_DAYS_LEFT){
    expiresAt=new Date(Date.now()+SESSION_DAYS*864e5).toISOString();
    try{await env.DB.prepare('UPDATE sessions SET expires_at=? WHERE id=? AND revoked_at IS NULL').bind(expiresAt,row.session_id).run();}catch(e){expiresAt=row.expires_at;}
  }
  return {...row,expires_at:expiresAt,role:row.role==='pendente'?'cliente':row.role,token_hash:hash};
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
  let action=method;
  if(parts[0]==='properties'&&method==='POST'&&!parts[1])action='create';
  if(parts[0]==='properties'&&method==='PUT'&&parts[1])action='edit';
  try{await env.DB.prepare('INSERT INTO audit_log (user_id,role,action,resource,resource_id,status) VALUES (?,?,?,?,?,?)')
    .bind(user.id,user.role,action,parts[0]||'',parts[1]||null,status).run();}catch(e){}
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
    if(user.role==='corretor'){where="WHERE p.agent_id=? AND p.status<>'Excluído'";args=[user.agent_id];}
    else if(url.searchParams.get('agent_id')){where="WHERE p.agent_id=? AND p.status<>'Excluído'";args=[Number(url.searchParams.get('agent_id'))];}
    else{where="WHERE p.status<>'Excluído'";}
    const stmt=env.DB.prepare(`SELECT p.*,
      (SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,
      (SELECT COUNT(*) FROM property_photos ph WHERE ph.property_id=p.id) photo_count,
      a.name agent,a.creci agent_creci,
      (SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url
      FROM properties p JOIN agents a ON a.id=p.agent_id ${where} ORDER BY p.id DESC`);
    const {results}=args.length?await stmt.bind(...args).all():await stmt.all();
    await ensureMarketplace(env);
    for(const p of results){p.marketplace=await env.DB.prepare('SELECT property_id,agent_id,fb_id,status,url,updated_at FROM marketplace_listings WHERE property_id=?').bind(p.id).first().catch(()=>null);}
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


// Area do cliente: quem busca imovel. So os dados do proprio cliente,
// conferidos pelo dono em cada rota. Painel continua so para a equipe.
const CLIENT_PROP_COLS="p.id,p.title,p.type,p.subtype,p.purpose,p.price,p.city,p.district,p.uf,p.beds,p.suites,p.baths,p.parking,p.area,p.condo_fee,p.iptu,p.other_monthly,p.status,p.agent_id,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp";
async function clientProperties(env,where,args,extra){
  const {results}=await env.DB.prepare(`SELECT ${CLIENT_PROP_COLS}${extra||''} FROM properties p JOIN agents a ON a.id=p.agent_id ${where}`).bind(...args).all();
  for(const r of results){r.monthly_total=r.purpose==='Locação'?Number(r.price||0)+Number(r.condo_fee||0)+Number(r.iptu||0)+Number(r.other_monthly||0):null;try{enrichPublic(r);}catch(e){}}
  return results;
}
function alertWhere(a){
  const cond=["p.status='Disponível'","p.authorized=1"],args=[];
  const like=(col,val)=>{if(val){cond.push(`LOWER(COALESCE(p.${col},'')) LIKE LOWER(?)`);args.push('%'+val+'%');}};
  like('city',a.city);like('district',a.district);like('type',a.type);
  if(a.purpose){cond.push('p.purpose=?');args.push(a.purpose);}
  if(a.min_beds){cond.push('COALESCE(p.beds,0)>=?');args.push(Number(a.min_beds));}
  if(a.max_price){cond.push('p.price<=?');args.push(Number(a.max_price));}
  return {where:'WHERE '+cond.join(' AND '),args};
}
async function clientSummary(env,user){
  const uid=user.id;
  const favorites=await clientProperties(env,'JOIN client_favorites f ON f.property_id=p.id WHERE f.user_id=? ORDER BY f.created_at DESC,p.id DESC',[uid],',f.created_at favorited_at');
  const alerts=(await env.DB.prepare('SELECT * FROM client_alerts WHERE user_id=? AND active=1 ORDER BY id DESC').bind(uid).all()).results;
  for(const a of alerts){
    const {where,args}=alertWhere(a);
    a.matches=await clientProperties(env,where+' ORDER BY p.id DESC LIMIT 20',args);
    for(const m of a.matches)m.is_new=Number(m.id)>Number(a.baseline_property_id||0);
    a.new_count=a.matches.filter(m=>m.is_new).length;
  }
  const visits=(await env.DB.prepare(`SELECT v.*,p.title property_title,p.city,p.district,p.price,p.purpose FROM client_visits v LEFT JOIN properties p ON p.id=v.property_id WHERE v.user_id=? ORDER BY v.id DESC`).bind(uid).all()).results;
  const proposals=(await env.DB.prepare(`SELECT pr.*,p.title property_title,p.city,p.district,p.price property_price,p.purpose FROM client_proposals pr LEFT JOIN properties p ON p.id=pr.property_id WHERE pr.user_id=? ORDER BY pr.id DESC`).bind(uid).all()).results;
  for(const pr of proposals)pr.documents=(await env.DB.prepare('SELECT id,proposal_id,filename,mime,created_at FROM client_documents WHERE proposal_id=? AND user_id=? ORDER BY id DESC').bind(pr.id,uid).all()).results;
  const views=await clientProperties(env,'JOIN client_views v ON v.property_id=p.id WHERE v.user_id=? ORDER BY v.viewed_at DESC LIMIT 30',[uid],',v.viewed_at');
  const conversations=(await env.DB.prepare(`SELECT c.*,p.title property_title,p.city,p.district FROM client_conversations c LEFT JOIN properties p ON p.id=c.property_id WHERE c.user_id=? ORDER BY c.id DESC LIMIT 30`).bind(uid).all()).results;
  return {user:{id:user.id,name:user.name,email:user.email,picture:user.picture,role:'cliente',phone:user.phone||null},favorites,alerts,visits,proposals,views,conversations};
}
async function clientRoute(req,env,parts,user,url){
  const uid=user.id,method=req.method;
  const body=(method==='POST'||method==='PUT')&&!(req.headers.get('content-type')||'').includes('multipart')?await req.json().catch(()=>({})): {};
  if((!parts[1]||parts[1]==='me')&&method==='GET')return json(await clientSummary(env,user));
  if(parts[1]==='profile'&&method==='PUT'){
    const phone=String(body.phone||'').replace(/\D/g,'').slice(0,15);
    if(phone&&phone.length<10)return json({error:'Confira o telefone com DDD.',code:'phone_invalid'},400);
    await env.DB.prepare('UPDATE users SET phone=? WHERE id=?').bind(phone||null,uid).run();
    return json({ok:true,phone:phone||null});
  }
  if(parts[1]==='favorites'&&parts[2]&&(method==='POST'||method==='DELETE')){
    const pid=Number(parts[2]);
    if(method==='POST'){
      const prop=await env.DB.prepare("SELECT id FROM properties WHERE id=? AND status='Disponível' AND authorized=1").bind(pid).first();
      if(!prop)return json({error:'Imóvel não disponível para favoritar.',code:'unavailable'},404);
      await env.DB.prepare('INSERT OR IGNORE INTO client_favorites (user_id,property_id) VALUES (?,?)').bind(uid,pid).run();
    }else await env.DB.prepare('DELETE FROM client_favorites WHERE user_id=? AND property_id=?').bind(uid,pid).run();
    return json({ok:true,favorited:method==='POST',property_id:pid});
  }
  if(parts[1]==='favorites'&&method==='GET')return json({favorites:(await clientSummary(env,user)).favorites});
  if(parts[1]==='alerts'&&!parts[2]&&method==='POST'){
    const alert={city:String(body.city||'').trim().slice(0,80)||null,district:String(body.district||'').trim().slice(0,80)||null,
      purpose:['Venda','Locação'].includes(body.purpose)?body.purpose:null,type:String(body.type||'').trim().slice(0,40)||null,
      min_beds:body.min_beds?Math.max(0,Number(body.min_beds)):null,max_price:body.max_price?Number(body.max_price):null};
    if(!alert.city&&!alert.district&&!alert.purpose&&!alert.type)return json({error:'Escolha ao menos cidade, bairro, finalidade ou tipo para o alerta.',code:'alert_invalid'},400);
    const base=await env.DB.prepare('SELECT COALESCE(MAX(id),0) m FROM properties').first();
    const r=await env.DB.prepare('INSERT INTO client_alerts (user_id,city,district,purpose,type,min_beds,max_price,baseline_property_id) VALUES (?,?,?,?,?,?,?,?)')
      .bind(uid,alert.city,alert.district,alert.purpose,alert.type,alert.min_beds,alert.max_price,Number(base.m)||0).run();
    const summary=await clientSummary(env,user);
    return json({ok:true,alert:summary.alerts.find(a=>Number(a.id)===Number(r.meta.last_row_id))},201);
  }
  if(parts[1]==='alerts'&&parts[2]&&method==='DELETE'){
    await env.DB.prepare('UPDATE client_alerts SET active=0 WHERE id=? AND user_id=?').bind(Number(parts[2]),uid).run();
    return json({ok:true});
  }
  if(parts[1]==='alerts'&&method==='GET')return json({alerts:(await clientSummary(env,user)).alerts});
  if(parts[1]==='visits'&&!parts[2]&&method==='POST'){
    const pid=Number(body.property_id);
    const prop=await env.DB.prepare("SELECT id,agent_id FROM properties WHERE id=? AND status='Disponível' AND authorized=1").bind(pid).first();
    if(!prop)return json({error:'Este imóvel não está disponível para visita.',code:'unavailable'},404);
    const name=String(body.name||user.name||'').trim().slice(0,120);
    const phone=String(body.phone||user.phone||'').replace(/\D/g,'').slice(0,15);
    const when=String(body.preferred_when||'').trim().slice(0,120);
    if(name.length<2||phone.length<10)return json({error:'Informe seu nome e um telefone válido com DDD.',code:'visit_invalid'},400);
    const lead=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel,name,phone,preferred_when,origin,user_id,status) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(pid,prop.agent_id,'agendar_visita',name,phone,when||null,'area_do_cliente',uid,'solicitada').run();
    const r=await env.DB.prepare('INSERT INTO client_visits (user_id,lead_id,property_id,agent_id,name,phone,preferred_when,status) VALUES (?,?,?,?,?,?,?,?)')
      .bind(uid,lead.meta.last_row_id,pid,prop.agent_id,name,phone,when||null,'solicitada').run();
    if(phone)await env.DB.prepare('UPDATE users SET phone=? WHERE id=?').bind(phone,uid).run();
    return json({ok:true,visit_id:r.meta.last_row_id,lead_id:lead.meta.last_row_id,status:'solicitada'},201);
  }
  if(parts[1]==='visits'&&parts[2]&&method==='PUT'){
    const visit=await env.DB.prepare('SELECT * FROM client_visits WHERE id=? AND user_id=?').bind(Number(parts[2]),uid).first();
    if(!visit)return json({error:'Visita não encontrada na sua área.',code:'not_found'},404);
    const action=String(body.action||'');
    const map={confirmar:'confirmada',remarcar:'remarcada',cancelar:'cancelada'};
    if(!map[action])return json({error:'Escolha confirmar, remarcar ou cancelar.',code:'invalid_action'},400);
    const when=action==='remarcar'?String(body.preferred_when||'').trim().slice(0,120):visit.preferred_when;
    if(action==='remarcar'&&!when)return json({error:'Informe o novo dia e horário.',code:'when_required'},400);
    await env.DB.prepare('UPDATE client_visits SET status=?,preferred_when=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?').bind(map[action],when||null,visit.id,uid).run();
    if(visit.lead_id)await env.DB.prepare('UPDATE leads SET status=?,preferred_when=? WHERE id=?').bind(map[action],when||null,visit.lead_id).run().catch(()=>{});
    return json({ok:true,visit_id:visit.id,status:map[action],preferred_when:when||null});
  }
  if(parts[1]==='proposals'&&!parts[2]&&method==='POST'){
    const pid=Number(body.property_id),amount=Number(body.amount);
    const prop=await env.DB.prepare("SELECT id,agent_id FROM properties WHERE id=? AND status='Disponível' AND authorized=1").bind(pid).first();
    if(!prop)return json({error:'Este imóvel não está disponível para proposta.',code:'unavailable'},404);
    if(!(amount>0))return json({error:'Informe o valor da proposta.',code:'amount_required'},400);
    const conditions=String(body.conditions||'').trim().slice(0,2000)||null;
    const r=await env.DB.prepare('INSERT INTO client_proposals (user_id,property_id,agent_id,amount,conditions,status) VALUES (?,?,?,?,?,?)')
      .bind(uid,pid,prop.agent_id,amount,conditions,'enviada').run();
    await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel,name,phone,origin,user_id,status) VALUES (?,?,?,?,?,?,?,?)')
      .bind(pid,prop.agent_id,'proposta',user.name||null,user.phone||null,'area_do_cliente',uid,'proposta_enviada').run().catch(()=>{});
    return json({ok:true,proposal_id:r.meta.last_row_id,status:'enviada'},201);
  }
  if(parts[1]==='proposals'&&parts[2]&&parts[3]==='documents'&&method==='POST'){
    const proposal=await env.DB.prepare('SELECT id FROM client_proposals WHERE id=? AND user_id=?').bind(Number(parts[2]),uid).first();
    if(!proposal)return json({error:'Proposta não encontrada na sua área.',code:'not_found'},404);
    const form=await req.formData().catch(()=>null);
    const file=form?(form.get('document')||form.get('file')):null;
    if(!file||typeof file!=='object'||!file.size)return json({error:'Envie o documento.',code:'document_required'},400);
    if(file.size>5_000_000)return json({error:'Documento acima de 5 MB. Envie um arquivo menor.',code:'document_too_large'},400);
    const okType=/^(application\/pdf|image\/)/.test(String(file.type||''));
    if(!okType)return json({error:'Envie documento em PDF ou imagem.',code:'document_invalid'},400);
    const buf=await file.arrayBuffer();
    const r=await env.DB.prepare('INSERT INTO client_documents (user_id,proposal_id,filename,mime,data) VALUES (?,?,?,?,?)')
      .bind(uid,proposal.id,String(file.name||'documento').slice(0,160),file.type||'application/octet-stream',buf).run();
    return json({ok:true,document_id:r.meta.last_row_id,filename:file.name},201);
  }
  if(parts[1]==='documents'&&parts[2]&&method==='GET'){
    const doc=user.role==='administrador'
      ?await env.DB.prepare('SELECT * FROM client_documents WHERE id=?').bind(Number(parts[2])).first()
      :await env.DB.prepare('SELECT * FROM client_documents WHERE id=? AND user_id=?').bind(Number(parts[2]),uid).first();
    if(!doc||!doc.data)return json({error:'Documento não encontrado.',code:'not_found'},404);
    const bytes=doc.data instanceof ArrayBuffer?doc.data:new Uint8Array(doc.data);
    return new Response(bytes,{headers:{'Content-Type':doc.mime||'application/octet-stream','Content-Disposition':'attachment; filename="'+String(doc.filename||'documento').replace(/"/g,'')+'"','Cache-Control':'private, no-store',...cors}});
  }
  if(parts[1]==='views'&&method==='POST'){
    const pid=Number(body.property_id);
    if(pid)await env.DB.prepare('INSERT INTO client_views (user_id,property_id,viewed_at) VALUES (?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,property_id) DO UPDATE SET viewed_at=CURRENT_TIMESTAMP').bind(uid,pid).run();
    return json({ok:true});
  }
  if(parts[1]==='conversations'&&method==='POST'){
    const pid=Number(body.property_id);
    const prop=pid?await env.DB.prepare('SELECT agent_id FROM properties WHERE id=?').bind(pid).first():null;
    const r=await env.DB.prepare('INSERT INTO client_conversations (user_id,property_id,agent_id,channel) VALUES (?,?,?,?)').bind(uid,pid||null,prop?prop.agent_id:null,'whatsapp').run();
    return json({ok:true,conversation_id:r.meta.last_row_id},201);
  }
  return json({error:'not found'},404);
}


// Avaliacao gratuita por comparaveis. Nunca inventa comparavel nem preco.
const normTxt=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const VAL_STATUS=['novo','contatado','visita_agendada','captado','descartado'];
const PADRAO_F={simples:.92,medio:1,alto:1.08,luxo:1.16};
const ESTADO_F={precisa_reforma:.88,bom:1,reformado:1.05,novo:1.08};
function validBrPhone(raw){let d=String(raw||'').replace(/\D/g,'');if(d.startsWith('55')&&d.length>11)d=d.slice(2);if(d.length!==11||d[2]!=='9')return null;const ddd=Number(d.slice(0,2));if(ddd<11||ddd>99)return null;return '55'+d;}
function comparableScore(input,c){
 if(normTxt(c.purpose)!==normTxt(input.purpose))return 0;
 if(normTxt(c.city)!==normTxt(input.city))return 0;
 if(normTxt(c.type)!==normTxt(input.type))return 0;
 let score=40;
 if(normTxt(c.district)===normTxt(input.district))score+=25;else score+=5;
 const ratio=Math.min(c.area,input.area)/Math.max(c.area,input.area);score+=Math.round(ratio*20);
 if(c.beds!=null&&input.beds!=null)score+=Math.max(0,8-Math.abs(c.beds-input.beds)*4);
 if(c.baths!=null&&input.baths!=null)score+=Math.max(0,4-Math.abs(c.baths-input.baths)*2);
 if(c.parking!=null&&input.parking!=null)score+=Math.max(0,3-Math.abs(c.parking-input.parking)*1.5);
 return score;
}
function estimateValuation(input,comparables){
 const ranked=comparables.filter(c=>c.price>0&&c.area>0).map(c=>({...c,score:comparableScore(input,c)})).filter(c=>c.score>=55).sort((a,b)=>b.score-a.score).slice(0,12);
 if(ranked.length<3)return {status:'needs_broker_analysis',comparables_used:ranked,confidence:'insuficiente',message:'Ainda não temos comparáveis suficientes para uma faixa honesta. Adilielson Batista, corretor de imóveis, CRECI-ES 17956-F, vai analisar e retornar no seu telefone.'};
 const adj=ranked.map(c=>{let ppm=c.price/c.area;ppm*= (PADRAO_F[input.padrao]||1)/(PADRAO_F[c.padrao]||1);ppm*= (ESTADO_F[input.estado]||1)/(ESTADO_F[c.estado]||1);return {...c,adjusted_ppm:ppm};});
 const sorted=[...adj].sort((a,b)=>a.adjusted_ppm-b.adjusted_ppm);
 const q=f=>sorted[Math.min(sorted.length-1,Math.max(0,Math.floor(f*sorted.length)))].adjusted_ppm;
 const centralPpm=q(.5),lowPpm=q(.25),highPpm=q(.75);
 const avgScore=ranked.reduce((a,c)=>a+c.score,0)/ranked.length;
 const confidence=ranked.length>=8&&avgScore>=80?'alta':ranked.length>=5&&avgScore>=70?'media':'baixa';
 const spread=confidence==='alta'?.05:confidence==='media'?.09:.14;
 const round=v=>Math.round(v/100)*100;
 return {status:'estimated',comparables_used:adj,confidence,central:round(centralPpm*input.area),low:round(Math.min(lowPpm,centralPpm*(1-spread))*input.area),high:round(Math.max(highPpm,centralPpm*(1+spread))*input.area),price_per_m2:round(centralPpm)};
}
async function valuationRoute(req,env){
 const body=await req.json().catch(()=>({}));
 const name=String(body.name||'').trim(),phone=validBrPhone(body.phone);
 if(name.length<2)return json({error:'Informe seu nome para ver a avaliação.',code:'valuation_invalid'},400);
 if(!phone)return json({error:'Informe um telefone WhatsApp válido com DDD.',code:'valuation_invalid'},400);
 if(!body.consent)return json({error:'Confirme que podemos entrar em contato sobre a avaliação.',code:'valuation_invalid'},400);
 const input={purpose:body.purpose,type:String(body.type||'').trim(),city:String(body.city||'').trim(),district:String(body.district||'').trim(),area:Number(body.area),beds:body.beds===''||body.beds==null?null:Number(body.beds),baths:body.baths===''||body.baths==null?null:Number(body.baths),parking:body.parking===''||body.parking==null?null:Number(body.parking),padrao:body.padrao||'medio',estado:body.estado||'bom',furnished:body.furnished?1:0,notes:String(body.notes||'').slice(0,1000)};
 if(!['Venda','Locação'].includes(input.purpose)||!input.type||!input.city||!input.district||!(input.area>0)||input.area>100000)return json({error:'Complete finalidade, tipo, cidade, bairro e área do imóvel.',code:'valuation_invalid'},400);
 const deviceHash=await sha256(String(body.device_id||req.headers.get('User-Agent')||''));
 const byPhone=await env.DB.prepare("SELECT COUNT(*) total FROM property_valuations WHERE phone=? AND created_at>=datetime('now','-1 day')").bind(phone).first();
 const byDevice=await env.DB.prepare("SELECT COUNT(*) total FROM property_valuations WHERE device_hash=? AND created_at>=datetime('now','-1 day')").bind(deviceHash).first();
 if(Number(byPhone.total)>=3||Number(byDevice.total)>=5)return json({error:'Você já pediu avaliações hoje. Adilielson vai retornar no seu telefone.',code:'valuation_rate_limit'},429);
 let comps=[];
 try{await ensureComparableReview(env);comps=(await env.DB.prepare("SELECT id,source_company,source_url,purpose,type,city,district,area,beds,baths,parking,price,padrao,estado,collected_at,'externo' origin FROM valuation_comparables WHERE active=1 AND COALESCE(review_status,'aprovado')='aprovado'").all()).results;}catch(e){}
 try{const own=(await env.DB.prepare("SELECT id,'Imobri' source_company,'' source_url,purpose,type,city,district,area,beds,baths,parking,price,'medio' padrao,'bom' estado,created_at collected_at,'imobri' origin FROM properties WHERE status='Disponível' AND authorized=1 AND price>0 AND area>0").all()).results;comps=comps.concat(own);}catch(e){}
 const est=estimateValuation(input,comps);
 const saved=await env.DB.prepare(`INSERT INTO property_valuations (name,phone,consent,purpose,type,city,district,area,beds,baths,parking,padrao,estado,furnished,notes,estimate_low,estimate_central,estimate_high,confidence,status,comparables_json,device_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind(name,phone,1,input.purpose,input.type,input.city,input.district,input.area,input.beds,input.baths,input.parking,input.padrao,input.estado,input.furnished,input.notes,est.low||null,est.central||null,est.high||null,est.confidence,'novo',JSON.stringify(est.comparables_used.map(c=>({id:c.id,origin:c.origin,source_company:c.source_company,source_url:c.source_url,city:c.city,district:c.district,type:c.type,area:c.area,beds:c.beds,price:c.price,collected_at:c.collected_at,score:c.score}))),deviceHash).run();
 return json({ok:true,valuation_id:saved.meta.last_row_id,estimate:{status:est.status,low:est.low||null,central:est.central||null,high:est.high||null,confidence:est.confidence,comparables_count:est.comparables_used.length,message:est.message||null},disclaimer:'Estimativa gratuita inicial por comparáveis. Não é PTAM nem laudo e não garante preço de venda ou locação. A avaliação completa é com Adilielson Batista, corretor de imóveis, CRECI-ES 17956-F.'},201);
}

async function ensureComparableReview(env){
 for(const sql of ["ALTER TABLE valuation_comparables ADD COLUMN title TEXT","ALTER TABLE valuation_comparables ADD COLUMN review_status TEXT DEFAULT 'aprovado'"]){
  try{await env.DB.prepare(sql).run();}catch(e){}
 }
}
function normalizeComparableUrl(u){return String(u||'').trim().toLowerCase().replace(/[?#].*$/,'').replace(/\/$/,'');}
function parseComparableLine(line){
 const f=line.split(';').map(x=>x.trim());
 // Formato pesquisado: finalidade; tipo; título; preço; área; quartos; cidade; bairro; empresa; link
 if(f.length>=10 && ['Venda','Locação'].includes(f[0])){
  return {purpose:f[0],type:f[1],title:f[2],price:Number(String(f[3]).replace(/[^0-9.,]/g,'').replace('.','').replace(',','.')),area:Number(f[4]),beds:f[5]?Number(f[5]):null,city:f[6],district:f[7],source_company:f[8],source_url:f[9]};
 }
 // Formato curto pedido: título; preço; área; quartos; cidade; bairro; empresa; link
 if(f.length>=8){
  return {purpose:'Venda',type:'Imóvel',title:f[0],price:Number(String(f[1]).replace(/[^0-9.,]/g,'').replace('.','').replace(',','.')),area:Number(f[2]),beds:f[3]?Number(f[3]):null,city:f[4],district:f[5],source_company:f[6],source_url:f[7]};
 }
 // Formato antigo: empresa; link; finalidade; tipo; cidade; bairro; área; quartos; preço
 if(f.length>=9){return null;}
 return null;
}

async function valuationsAdminRoute(req,env,parts,user){
 if(parts[1]==='valuations'&&!parts[2]&&req.method==='GET'){
  const {results}=await env.DB.prepare('SELECT * FROM property_valuations ORDER BY id DESC LIMIT 300').all();
  return json({valuations:results});
 }
 if(parts[1]==='valuations'&&parts[2]&&req.method==='PUT'){
  const body=await req.json().catch(()=>({}));const status=String(body.status||'');
  if(status&&!VAL_STATUS.includes(status))return json({error:'Status inválido.',code:'invalid_status'},400);
  const before=await env.DB.prepare('SELECT status FROM property_valuations WHERE id=?').bind(Number(parts[2])).first();
  if(!before)return json({error:'Avaliação não encontrada.'},404);
  await env.DB.prepare('UPDATE property_valuations SET status=?,internal_notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(status||before.status,String(body.internal_notes||'').slice(0,2000),Number(parts[2])).run();
  await audit(env,user,'PUT',['valuations',parts[2]],200);
  return json({ok:true,status:status||before.status});
 }
 if(parts[1]==='comparables'){
  await ensureComparableReview(env);
  if(!parts[2]&&req.method==='GET'){const {results}=await env.DB.prepare('SELECT * FROM valuation_comparables ORDER BY active DESC,collected_at DESC,id DESC LIMIT 500').all();return json({comparables:results});}
  if(parts[2]==='import'&&req.method==='POST'){
   const body=await req.json().catch(()=>({}));const lines=String(body.text||'').split(/\n/).map(l=>l.trim()).filter(Boolean).slice(0,200);let inserted=0,skipped=0,duplicates=0;
   const existing=(await env.DB.prepare('SELECT source_url FROM valuation_comparables WHERE source_url IS NOT NULL AND source_url<>\'\'').all()).results;
   const seen=new Set(existing.map(r=>normalizeComparableUrl(r.source_url)));
   for(const line of lines){
    let c=parseComparableLine(line);
    if(!c){const f=line.split(';').map(x=>x.trim());if(f.length>=9)c={source_company:f[0],source_url:f[1],purpose:f[2],type:f[3],city:f[4],district:f[5],area:Number(f[6]),beds:f[7]?Number(f[7]):null,price:Number(f[8]),title:''};}
    if(!c||!c.source_company||!c.city||!c.district||!(c.area>0)||!(c.price>0)){skipped++;continue;}
    const key=normalizeComparableUrl(c.source_url);
    if(key&&seen.has(key)){duplicates++;continue;}
    if(key)seen.add(key);
    await env.DB.prepare('INSERT INTO valuation_comparables (source_company,source_url,purpose,type,city,district,area,beds,price,collected_at,active,title,review_status) VALUES (?,?,?,?,?,?,?,?,?,date(\'now\'),0,?,\'pendente\')').bind(c.source_company,c.source_url||'',c.purpose,c.type,c.city,c.district,c.area,c.beds,c.price,c.title||'').run();inserted++;}
   await audit(env,user,'POST',['comparables','import-review'],200);return json({ok:true,inserted,skipped,duplicates,review:'pendente'});
  }
  if(parts[2]&&parts[3]==='review'&&req.method==='PUT'){
   const body=await req.json().catch(()=>({}));const action=String(body.action||'');
   if(!['approve','discard'].includes(action))return json({error:'Ação de revisão inválida.'},400);
   const before=await env.DB.prepare('SELECT id,review_status FROM valuation_comparables WHERE id=?').bind(Number(parts[2])).first();
   if(!before)return json({error:'Comparável não encontrado.'},404);
   if(action==='approve')await env.DB.prepare("UPDATE valuation_comparables SET review_status='aprovado',active=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(Number(parts[2])).run();
   else await env.DB.prepare("UPDATE valuation_comparables SET review_status='descartado',active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(Number(parts[2])).run();
   await audit(env,user,'PUT',['comparables',parts[2],'review',action],200);
   return json({ok:true,review_status:action==='approve'?'aprovado':'descartado'});
  }
  const body=await req.json().catch(()=>({}));
  const vals=[String(body.source_company||'').trim(),String(body.source_url||'').trim(),body.purpose,String(body.type||'').trim(),String(body.city||'').trim(),String(body.district||'').trim(),Number(body.area),body.beds===''||body.beds==null?null:Number(body.beds),body.baths===''||body.baths==null?null:Number(body.baths),body.parking===''||body.parking==null?null:Number(body.parking),Number(body.price),body.padrao||'medio',body.estado||'bom',body.collected_at||new Date().toISOString().slice(0,10),body.active===0||body.active===false?0:1];
  if(!vals[0]||!['Venda','Locação'].includes(vals[2])||!vals[3]||!vals[4]||!vals[5]||!(vals[6]>0)||!(vals[10]>0))return json({error:'Complete empresa fonte, finalidade, tipo, cidade, bairro, área e preço.',code:'comparable_invalid'},400);
  if(!parts[2]&&req.method==='POST'){const r=await env.DB.prepare('INSERT INTO valuation_comparables (source_company,source_url,purpose,type,city,district,area,beds,baths,parking,price,padrao,estado,collected_at,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...vals).run();await audit(env,user,'POST',['comparables',r.meta.last_row_id],201);return json({ok:true,id:r.meta.last_row_id},201);}
  if(parts[2]&&req.method==='PUT'){await env.DB.prepare('UPDATE valuation_comparables SET source_company=?,source_url=?,purpose=?,type=?,city=?,district=?,area=?,beds=?,baths=?,parking=?,price=?,padrao=?,estado=?,collected_at=?,active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(...vals,Number(parts[2])).run();await audit(env,user,'PUT',['comparables',parts[2]],200);return json({ok:true});}
 }
 return null;
}

async function saveUserPermissions(env,id,role,permissions){
  if(role==='administrador'||!permissions||typeof permissions!=='object')return;
  for(const m of MODULES){
    if(m.key==='usuarios')continue;
    const level=permissions[m.key];
    if(!LEVELS.includes(level))continue;
    await env.DB.prepare('INSERT INTO user_module_permissions (user_id,module,level) VALUES (?,?,?) ON CONFLICT(user_id,module) DO UPDATE SET level=excluded.level').bind(id,m.key,level).run();
  }
}
async function fetchAdminUser(env,id){
  const u=await env.DB.prepare(`SELECT u.id,u.name,u.email,u.picture,u.role,u.agent_id,u.phone,u.last_login_at,u.created_at,u.disabled_at,(u.password_hash IS NOT NULL) has_password,(u.google_sub IS NOT NULL AND u.google_sub<>'') has_google,a.name agent_name,a.creci agent_creci FROM users u LEFT JOIN agents a ON a.id=u.agent_id WHERE u.id=?`).bind(id).first();
  if(!u)return null;
  const out=publicUser(u);
  out.role=out.role==='pendente'?'cliente':out.role;
  out.permissions=await loadPermissions(env,out);
  return out;
}

// Tela de usuarios: somente administrador lista, cria, libera, troca
// papel, redefine senha e desativa. Secretario nunca, nem com modulos.

// Fichas de locatario da landing adilielsoncorretor.imobri.com.br/locatario.
// Guardadas no D1 com sigilo: leitura e conexao somente do administrador.
// O PDF continua sendo gerado na Vercel e anexado aqui uma unica vez.
let tenantAppReady=false;
async function ensureTenantApplications(env){
  if(tenantAppReady)return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS tenant_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, agent_id INTEGER DEFAULT 1,
    nome TEXT NOT NULL, telefone TEXT NOT NULL, email TEXT NOT NULL,
    identidade TEXT, cpf TEXT NOT NULL, cpf_digits TEXT NOT NULL,
    profissao TEXT, estado_civil TEXT,
    tem_renda TEXT, renda_valor TEXT, renda_tipo TEXT,
    conjuge_nome TEXT, conjuge_cpf TEXT, conjuge_telefone TEXT, conjuge_profissao TEXT,
    contato_nome TEXT, contato_relacao TEXT, contato_telefone TEXT,
    rua TEXT, numero TEXT, complemento TEXT, bairro TEXT, cidade TEXT, estado TEXT, cep TEXT,
    consent INTEGER DEFAULT 1, consent_at TEXT DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'nova', tenant_id INTEGER, connected_at TEXT,
    pdf_filename TEXT, pdf_base64 TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  for(const col of ['tem_renda','renda_valor','renda_tipo']){
    try{await env.DB.prepare('ALTER TABLE tenant_applications ADD COLUMN '+col+' TEXT').run();}catch(e){}
  }
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_tenant_applications_cpf ON tenant_applications(cpf_digits)').run();
  tenantAppReady=true;
}
const taDigits=v=>String(v||'').replace(/\D/g,'');
const taText=(v,max=160)=>String(v||'').trim().replace(/\s+/g,' ').slice(0,max);
function taCpfValido(v){const c=taDigits(v);if(c.length!==11||/^(\d)\1{10}$/.test(c))return false;
  for(const t of [9,10]){let sum=0;for(let i=0;i<t;i++)sum+=Number(c[i])*(t+1-i);
  if((sum*10)%11%10!==Number(c[t]))return false;}return true;}
const TA_DDD=new Set([11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,96,97,98,99]);
function taTelValido(v){const d=taDigits(v);if(d.length!==10&&d.length!==11)return false;
  if(!TA_DDD.has(Number(d.slice(0,2))))return false;
  return d.length===11?d[2]==='9':/^[2-5]/.test(d[2]);}
function taClean(b){
  return {nome:taText(b.nome,120),telefone:taText(b.telefone,20),email:taText(b.email,120),
    identidade:taText(b.identidade,30),cpf:taText(b.cpf,20),profissao:taText(b.profissao,80),
    estado_civil:taText(b.estado_civil,40),tem_renda:taText(b.tem_renda,10),
    renda_valor:taText(b.renda_valor,30),renda_tipo:taText(b.renda_tipo,40),conjuge_nome:taText(b.conjuge_nome,120),
    conjuge_cpf:taText(b.conjuge_cpf,20),conjuge_telefone:taText(b.conjuge_telefone,20),
    conjuge_profissao:taText(b.conjuge_profissao,80),contato_nome:taText(b.contato_nome,120),
    contato_relacao:taText(b.contato_relacao,40),contato_telefone:taText(b.contato_telefone,20),
    rua:taText(b.rua,160),numero:taText(b.numero,20),complemento:taText(b.complemento,80),
    bairro:taText(b.bairro,80),cidade:taText(b.cidade,80),
    estado:taText(b.estado,2).toUpperCase(),cep:taText(b.cep,10)};
}
function taValid(d,b){
  const nomeCompleto=d.nome.split(' ').filter(x=>x.length>1).length>=2;
  if(!nomeCompleto||!taTelValido(d.telefone)||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email))return false;
  if(taDigits(d.identidade).length<5||!taCpfValido(d.cpf)||d.profissao.length<3)return false;
  if(!['Solteiro(a)','Casado(a)','União estável','Divorciado(a)','Separado(a)','Viúvo(a)'].includes(d.estado_civil))return false;
  if(!['Sim','Não'].includes(d.tem_renda))return false;
  if(!['CLT','Autônomo','Funcionário público','Aposentado ou pensionista','Empresário','Informal','Sem renda'].includes(d.renda_tipo))return false;
  if(d.tem_renda==='Sim'&&(d.renda_tipo==='Sem renda'||taDigits(d.renda_valor).length<3||Number(taDigits(d.renda_valor))<=0))return false;
  if(d.tem_renda==='Não'){d.renda_tipo='Sem renda';d.renda_valor='';}
  if(d.contato_nome.length<2||!d.contato_relacao||!taTelValido(d.contato_telefone))return false;
  if(d.rua.length<3||!d.numero||d.bairro.length<2||d.cidade.length<2||!/^[A-Z]{2}$/.test(d.estado))return false;
  if(taDigits(d.cep).length!==8||b.consent!==true)return false;
  if(['Casado(a)','União estável'].includes(d.estado_civil)){
    if(d.conjuge_nome.split(' ').filter(x=>x.length>1).length<2)return false;
    if(!taCpfValido(d.conjuge_cpf)||!taTelValido(d.conjuge_telefone)||d.conjuge_profissao.length<3)return false;
  }
  return true;
}
async function tenantApplicationPublicRoute(req,env,parts){
  await ensureTenantApplications(env);
  const body=await req.json().catch(()=>({}));
  if(parts[2]&&parts[3]==='pdf'&&req.method==='POST'){
    const id=Number(parts[2]);
    const pdf=String(body.pdf_base64||'');
    if(!id||pdf.length<100||pdf.length>400000)return json({error:'PDF inválido.'},400);
    const row=await env.DB.prepare('SELECT id,cpf_digits,pdf_base64 FROM tenant_applications WHERE id=?').bind(id).first();
    if(!row)return json({error:'Ficha não encontrada.'},404);
    if(taDigits(body.cpf)!==row.cpf_digits)return json({error:'Confira os dados da ficha.'},403);
    if(!row.pdf_base64)await env.DB.prepare('UPDATE tenant_applications SET pdf_filename=?,pdf_base64=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
      .bind(taText(body.filename,120)||'ficha-locatario.pdf',pdf,id).run();
    return json({ok:true,id,pdf_saved:true});
  }
  if(parts[2])return json({error:'not found'},404);
  const d=taClean(body);
  if(!taValid(d,body))return json({error:'Confira os dados da ficha e envie de novo.',code:'tenant_application_invalid'},400);
  const cpfDigits=taDigits(d.cpf);
  const cols=['nome','telefone','email','identidade','cpf','profissao','estado_civil','tem_renda','renda_valor','renda_tipo','conjuge_nome','conjuge_cpf','conjuge_telefone','conjuge_profissao','contato_nome','contato_relacao','contato_telefone','rua','numero','complemento','bairro','cidade','estado','cep'];
  const existing=await env.DB.prepare("SELECT id,status,tenant_id FROM tenant_applications WHERE cpf_digits=? AND status<>'conectado' ORDER BY id DESC LIMIT 1").bind(cpfDigits).first();
  if(existing){
    await env.DB.prepare(`UPDATE tenant_applications SET ${cols.map(c=>c+'=?').join(',')},consent=1,consent_at=CURRENT_TIMESTAMP,pdf_base64=NULL,pdf_filename=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .bind(...cols.map(c=>d[c]||null),existing.id).run();
    return json({ok:true,id:existing.id,updated:true,saved:true});
  }
  const r=await env.DB.prepare(`INSERT INTO tenant_applications (agent_id,${cols.join(',')},cpf_digits,consent,status) VALUES (1,${cols.map(()=>'?').join(',')},?,1,'nova')`)
    .bind(...cols.map(c=>d[c]||null),cpfDigits).run();
  return json({ok:true,id:r.meta.last_row_id,saved:true},201);
}
function taPublicRow(r){
  if(!r)return r;const out={...r};out.has_pdf=!!r.pdf_base64;delete out.pdf_base64;delete out.cpf_digits;return out;
}
async function tenantApplicationsAdminRoute(req,env,parts,user){
  if(user.role!=='administrador')return json({error:'Fichas de locatário são somente do administrador.',code:'forbidden_admin'},403);
  await ensureTenantApplications(env);
  if(!parts[2]&&req.method==='GET'){
    const {results}=await env.DB.prepare('SELECT * FROM tenant_applications ORDER BY id DESC LIMIT 300').all();
    return json({applications:results.map(taPublicRow)});
  }
  const id=Number(parts[2]);
  if(!id)return json({error:'Ficha não encontrada.'},404);
  const row=await env.DB.prepare('SELECT * FROM tenant_applications WHERE id=?').bind(id).first();
  if(!row)return json({error:'Ficha não encontrada.'},404);
  if(!parts[3]&&req.method==='GET')return json({application:taPublicRow(row)});
  if(parts[3]==='pdf'&&req.method==='GET'){
    if(!row.pdf_base64)return json({error:'Esta ficha ainda não tem PDF guardado.'},404);
    return json({ok:true,filename:row.pdf_filename||'ficha-locatario.pdf',pdf_base64:row.pdf_base64});
  }
  if(parts[3]==='connect-tenant'&&req.method==='POST'){
    if(row.tenant_id){
      const t=await env.DB.prepare('SELECT id,name,phone,email,document FROM tenants WHERE id=?').bind(row.tenant_id).first();
      if(t)return json({ok:true,already_connected:true,tenant:t,application:taPublicRow(row)});
    }
    const notes=[
      'Cadastro criado a partir da ficha de locatário nº '+row.id+'.',
      'Identidade: '+(row.identidade||'não informada')+'. Profissão: '+(row.profissao||'não informada')+'. Estado civil: '+(row.estado_civil||'não informado')+'.',
      'Renda: '+(row.tem_renda==='Sim'?((row.renda_valor||'valor não informado')+' por mês, '+(row.renda_tipo||'tipo não informado')):'sem renda')+'.',
      row.conjuge_nome?('Cônjuge: '+row.conjuge_nome+', CPF '+(row.conjuge_cpf||'')+', telefone '+(row.conjuge_telefone||'')+', profissão '+(row.conjuge_profissao||'')+'.'):'',
      'Contato próximo: '+(row.contato_nome||'')+' ('+(row.contato_relacao||'')+'), '+(row.contato_telefone||'')+'.',
      'Endereço: '+[row.rua,row.numero,row.complemento,row.bairro,row.cidade,row.estado,row.cep].filter(Boolean).join(', ')+'.'
    ].filter(Boolean).join('\n');
    let tenant=await env.DB.prepare("SELECT id,name,phone,email,document FROM tenants WHERE replace(replace(replace(document,'.',''),'-',''),' ','')=? ORDER BY id DESC LIMIT 1").bind(row.cpf_digits).first();
    if(tenant){
      await env.DB.prepare('UPDATE tenants SET name=?,phone=?,email=?,document=?,notes=? WHERE id=?')
        .bind(row.nome,row.telefone,row.email,row.cpf,notes,tenant.id).run();
    }else{
      const r=await env.DB.prepare('INSERT INTO tenants (agent_id,name,phone,email,document,notes) VALUES (?,?,?,?,?,?)')
        .bind(row.agent_id||1,row.nome,row.telefone,row.email,row.cpf,notes).run();
      tenant={id:r.meta.last_row_id,name:row.nome,phone:row.telefone,email:row.email,document:row.cpf};
    }
    await env.DB.prepare("UPDATE tenant_applications SET tenant_id=?,status='conectado',connected_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(tenant.id,id).run();
    await audit(env,user,'connect_tenant',['tenant-applications',String(id)],200);
    const updated=await env.DB.prepare('SELECT * FROM tenant_applications WHERE id=?').bind(id).first();
    return json({ok:true,tenant,application:taPublicRow(updated)});
  }
  return json({error:'not found'},404);
}

async function adminRoute(req,env,parts,user){
 if(parts[1]==='tenant-applications')return tenantApplicationsAdminRoute(req,env,parts,user);
 if(parts[1]==='users'){
   await ensureAuthColumns(env);
   if(user.role!=='administrador')return json({error:'Somente o administrador geral gerencia usuários e senhas.',code:'forbidden_admin'},403);
 }
 const valRes=await valuationsAdminRoute(req,env,parts,user);if(valRes)return valRes;
  if(parts[1]==='client-activity'&&req.method==='GET'){
    const q=async(sql)=>{try{return (await env.DB.prepare(sql).all()).results;}catch(e){return[];}};
    const [leads,visits,proposals,ownerLeads]=await Promise.all([
      q("SELECT l.*,p.title property_title,u.name client_name,u.email client_email FROM leads l LEFT JOIN properties p ON p.id=l.property_id LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 200"),
      q("SELECT v.*,p.title property_title,u.name client_name,u.email client_email FROM client_visits v LEFT JOIN properties p ON p.id=v.property_id LEFT JOIN users u ON u.id=v.user_id ORDER BY v.id DESC LIMIT 200"),
      q("SELECT pr.*,p.title property_title,u.name client_name,u.email client_email,(SELECT COUNT(*) FROM client_documents d WHERE d.proposal_id=pr.id) document_count FROM client_proposals pr LEFT JOIN properties p ON p.id=pr.property_id LEFT JOIN users u ON u.id=pr.user_id ORDER BY pr.id DESC LIMIT 200"),
      q("SELECT ol.*,a.name agent_name,a.creci agent_creci FROM owner_leads ol LEFT JOIN agents a ON a.id=ol.agent_id ORDER BY ol.id DESC LIMIT 200")]);
    await audit(env,user,'GET',['client-activity',null],200);
    return json({leads,visits,proposals,owner_leads:ownerLeads});
  }
  if(parts[1]==='proposals'&&parts[2]&&req.method==='PUT'){
    const body=await req.json().catch(()=>({}));
    const status=String(body.status||'');
    if(!['enviada','em análise','aceita','recusada','cancelada'].includes(status))return json({error:'Escolha um status válido para a proposta.',code:'invalid_status'},400);
    const r=await env.DB.prepare('UPDATE client_proposals SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(status,Number(parts[2])).run();
    await audit(env,user,'PUT',['proposals',parts[2]],200);
    return json({ok:true,status});
  }
  if(parts[1]==='users'&&!parts[2]&&req.method==='GET'){
    const {results}=await env.DB.prepare(`SELECT u.id,u.name,u.email,u.picture,u.role,u.agent_id,u.phone,u.last_login_at,u.created_at,u.disabled_at,(u.password_hash IS NOT NULL) has_password,(u.google_sub IS NOT NULL AND u.google_sub<>'') has_google,a.name agent_name,a.creci agent_creci FROM users u LEFT JOIN agents a ON a.id=u.agent_id ORDER BY CASE WHEN u.role IN ('cliente','pendente') THEN 1 ELSE 0 END,u.name,u.email`).all();
    for(let i=0;i<results.length;i++)results[i]=publicUser(results[i]);
    let overrides=[];
    try{overrides=(await env.DB.prepare('SELECT user_id,module,level FROM user_module_permissions').all()).results;}catch(e){}
    for(const u of results){
      u.permissions=defaultPermissions(u.role);
      if(u.role!=='administrador')for(const o of overrides)if(Number(o.user_id)===Number(u.id)&&u.permissions[o.module]!==undefined&&LEVELS.includes(o.level))u.permissions[o.module]=o.level;
      if(u.role!=='administrador')u.permissions.usuarios='sem_acesso';
    }
    await audit(env,user,'GET',['users',null],200);
    for(const u of results)if(u.role==='pendente')u.role='cliente';
    return json({users:results,team:results.filter(u=>ROLES.includes(u.role)),clients:results.filter(u=>u.role==='cliente'),modules:MODULES,levels:LEVELS});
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
  if(parts[1]==='users'&&!parts[2]&&req.method==='POST'){
    const body=await req.json().catch(()=>({}));
    const name=String(body.name||'').trim().slice(0,120);
    const email=normalizeEmail(body.email);
    const role=String(body.role||'secretaria')==='secretario'?'secretaria':String(body.role||'secretaria');
    const agentId=(body.agent_id===null||body.agent_id===undefined||body.agent_id==='')?null:Number(body.agent_id);
    if(name.length<2)return json({error:'Informe o nome da pessoa.',code:'name_required'},400);
    if(!validEmail(email))return json({error:'Confira o e-mail. Ele será o login da pessoa.',code:'email_invalid'},400);
    if(!validPassword(body.password))return json({error:'A senha inicial precisa ter pelo menos '+PASSWORD_MIN+' caracteres.',code:'password_weak'},400);
    if(!ALL_ROLES.includes(role))return json({error:'Escolha um papel válido.',code:'invalid_role'},400);
    if(role==='corretor'&&!agentId)return json({error:'Escolha o corretor vinculado para liberar como corretor.',code:'agent_required'},400);
    if(agentId){
      const agent=await env.DB.prepare('SELECT id FROM agents WHERE id=?').bind(agentId).first();
      if(!agent)return json({error:'Corretor vinculado não encontrado.',code:'agent_not_found'},400);
    }
    const existing=await env.DB.prepare('SELECT id FROM users WHERE lower(email)=?').bind(email).first();
    if(existing)return json({error:'Já existe uma pessoa com este e-mail. Edite o cadastro dela em vez de criar outro.',code:'email_taken'},409);
    const hashed=await hashPassword(String(body.password));
    let created;
    try{
      created=await env.DB.prepare('INSERT INTO users (name,email,role,agent_id,phone,password_hash,password_salt,password_iterations) VALUES (?,?,?,?,?,?,?,?)')
        .bind(name,email,role,agentId,String(body.phone||'').replace(/\D/g,'').slice(0,15)||null,hashed.password_hash,hashed.password_salt,hashed.password_iterations).run();
    }catch(e){
      if(/unique|constraint/i.test(String(e&&e.message||e)))return json({error:'Já existe uma pessoa com este e-mail.',code:'email_taken'},409);
      throw e;
    }
    const id=created.meta.last_row_id;
    await saveUserPermissions(env,id,role,body.permissions);
    await audit(env,user,'user_create:'+role,['users',String(id)],201);
    return json({ok:true,user:await fetchAdminUser(env,id)},201);
  }
  if(parts[1]==='users'&&parts[2]&&parts[3]==='password'&&req.method==='POST'){
    const id=Number(parts[2]);
    const body=await req.json().catch(()=>({}));
    if(!validPassword(body.password))return json({error:'A nova senha precisa ter pelo menos '+PASSWORD_MIN+' caracteres.',code:'password_weak'},400);
    const target=await env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();
    if(!target)return json({error:'Usuário não encontrado.',code:'not_found'},404);
    const hashed=await hashPassword(String(body.password));
    await env.DB.prepare('UPDATE users SET password_hash=?,password_salt=?,password_iterations=? WHERE id=?')
      .bind(hashed.password_hash,hashed.password_salt,hashed.password_iterations,id).run();
    // Senha nova encerra as sessões abertas da pessoa, menos a do
    // administrador quando ele redefine a própria senha.
    if(id===Number(user.id))
      await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL AND token_hash<>?').bind(id,user.token_hash||'').run();
    else
      await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL').bind(id).run();
    await audit(env,user,'user_password_reset',['users',String(id)],200);
    return json({ok:true,user:await fetchAdminUser(env,id)});
  }
  if(parts[1]==='users'&&parts[2]&&parts[3]==='status'&&req.method==='POST'){
    const id=Number(parts[2]);
    const body=await req.json().catch(()=>({}));
    const active=body.active===true||body.active===1||body.active==='1';
    const target=await env.DB.prepare('SELECT id,role,disabled_at FROM users WHERE id=?').bind(id).first();
    if(!target)return json({error:'Usuário não encontrado.',code:'not_found'},404);
    if(!active&&id===Number(user.id))return json({error:'Você não pode desativar o seu próprio acesso de administrador.',code:'self_deactivate'},403);
    if(!active&&target.role==='administrador'){
      const c=await env.DB.prepare("SELECT COUNT(*) total FROM users WHERE role='administrador' AND disabled_at IS NULL").first();
      if(Number(c.total)<=1)return json({error:'O sistema precisa de pelo menos um administrador ativo.',code:'last_admin'},403);
    }
    await env.DB.prepare('UPDATE users SET disabled_at=? WHERE id=?').bind(active?null:new Date().toISOString(),id).run();
    if(!active)await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL').bind(id).run();
    await audit(env,user,active?'user_activate':'user_deactivate',['users',String(id)],200);
    return json({ok:true,user:await fetchAdminUser(env,id)});
  }
  if(parts[1]==='users'&&parts[2]&&req.method==='PUT'){
    const id=Number(parts[2]);
    const body=await req.json().catch(()=>({}));
    const target=await env.DB.prepare('SELECT id,name,email,role,agent_id FROM users WHERE id=?').bind(id).first();
    if(!target)return json({error:'Usuario nao encontrado.',code:'not_found'},404);
    const roleRaw=body.role===undefined||body.role===''?(target.role||'cliente'):String(body.role);
    const role=roleRaw==='secretario'?'secretaria':roleRaw;
    const agentId=body.agent_id===undefined?target.agent_id:((body.agent_id===null||body.agent_id==='')?null:Number(body.agent_id));
    const name=body.name===undefined?target.name:String(body.name||'').trim().slice(0,120);
    const email=body.email===undefined?normalizeEmail(target.email):normalizeEmail(body.email);
    if(name.length<2)return json({error:'Informe o nome da pessoa.',code:'name_required'},400);
    if(!validEmail(email))return json({error:'Confira o e-mail da pessoa.',code:'email_invalid'},400);
    const emailTaken=await env.DB.prepare('SELECT id FROM users WHERE lower(email)=? AND id<>?').bind(email,id).first();
    if(emailTaken)return json({error:'Já existe uma pessoa com este e-mail.',code:'email_taken'},409);
    if(!ALL_ROLES.includes(role))return json({error:'Escolha um papel valido.',code:'invalid_role'},400);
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
    const papelAnterior=target.role||'cliente';
    await env.DB.prepare('UPDATE users SET name=?,email=?,role=?,agent_id=? WHERE id=?').bind(name,email,role,agentId,id).run();
    // Rebaixar papel encerra as sessoes abertas da pessoa: ela entra de
    // novo ja no lugar certo. Promover nao encerra, destrava na hora.
    if((ROLE_RANK[role]||0)<(ROLE_RANK[papelAnterior]||0))
      await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL').bind(id).run();
    // Liberar como Secretario em um clique: preset limpa ajustes antigos
    // e volta ao padrao do papel. Ajuste fino vem depois, modulo a modulo.
    if(body.preset&&role==='secretaria'&&!(body.permissions&&typeof body.permissions==='object')){
      try{await env.DB.prepare('DELETE FROM user_module_permissions WHERE user_id=?').bind(id).run();}catch(e){}
    }
    await saveUserPermissions(env,id,role,body.permissions);
    await audit(env,user,'role_change:'+papelAnterior+'->'+role,['users',String(id)],200);
    return json({ok:true,user:await fetchAdminUser(env,id)});
  }
  return json({error:'not found'},404);
}

export const __test={loadPermissions,roleAllowed,secretarioBlocked,isPublic,filterForUser,sha256,moduleFor,moduleAllowed,defaultPermissions,MODULES,parseCreci,validCreci,buildCreci,SESSION_DAYS,SESSION_RENEW_WHEN_DAYS_LEFT,ROLE_RANK,hashPassword,verifyPassword,validEmail,validPassword,normalizeEmail,publicUser,PASSWORD_MIN};
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...cors}});
// Icones PNG oficiais do PWA servidos pelo Worker: o envio ao GitHub
// aceita so texto, entao os binarios vivem em base64 aqui e chegam ao
// site pelos rewrites /assets/*.png do vercel.json, mesma origem.
const PWA_ICONS={
 'icon-192.png':{etag:'"e6836bb48d857c26"',b64:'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'},
 'icon-512.png':{etag:'"af0ea4a3b7302435"',b64:'iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAIAAAB7GkOtAAAVe0lEQVR4nO3dzW+l133Y8XOeey/fhhyONBqlgaVGVhTJliVbdtvYUipLKookbpEuCiRFkSwCKNkV6Lb5CwIkCJBtqs6yXRTpolAr24FsjSvLlhzDI9szst3ABowCNiJrRhySw7d7n+d0cSfzQnL4NuR9+30+Cy0MCnhgkedL/u45z8npd19MAMRTDfsBABgOAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEABghOecqW5cGxP/RwJDllFpV1Wm3U86lu9Vsrqech/1QIQgAMBz9db/dapXS1GvXu1d+kba2Hv6ljzz71GfS5oa/AwagPewHAGLJOberVkml1+vV11dT08wvnH7+c5/79V959J888dS//OQ//cv//dff/Nuvt2ZPNXUz7IedcAIAnLicc0qpVbV6dV16ve71pdSq5hcWn/vs8y9+4tMvv/TbD545e/OL17tbRkCDIQDASckpVVWVc+51u6mU3urVdGrhgfvP/vG//YOFufk/fukLD5y57+YXd+te3TTT7U5l9R8UAQCO2fYhT92bP/vg3PTMy//m373wzK//xhNPzc/M3vziXl23qirn3Gm1U+plq/8ACQBwPHLOdx3y/It/NTc9c3Pd79V1SaldVTnndqs13MeOTACAo+sPeaqq6vZ6pdfbe8jTq+ucc2XRHxkCABxOf0ZzY7jf69Zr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aTqtds5555Dng6tX0vWVNH865dxevK+U0jRNr66H/eCj4lCHjQ2IGEcCMFFKSum24X4r51aqUkrvL105/8aXtg952p32/efqpk4pWff3sO9h410GRPaSMg4EYEL0h/udVivlfHO4/+YPvvfOe+9+66c/efN7315dWU5VtW3I05voz3hPwgHfRuewMWNBAMbYtiFPf7i/vLry9o9/eOHiO+e//pX3r36Qrq+k6Zk0Pd0+vWjIc4z2GhA5bMyYEIAxs+eQ58sXLn3n7fe+u9zrpuWlNH86tduds+eaprHun5xdB0QOGzMWBGBsHGDIcy1VrTQ9k6qqc/Zcr65LKd2eIc/gFIeNGSsCMNIOOeQ50x/ypJSs+8PlsDFjQQBGUTHkmRQOGzPKBGCE7HpM15BnMhztsHFqbvwrcBIEYMh2vost3Tyma8gzoQ5+2DhXvfsXUzYU4mQIwHDs+y62W8d0DXkm176HjR95+Nrzn/lgbaOTctRXc3CSBGCgSinduq5y3v9dbP9wTNeQJ4K7HTa+/KOzl997oLXQTXP96SAcJwEYkP6oJ+c81W6ng72LzTHdmO44bDzbyynVvXs6Q9yt627dK6Xkkd9q2n/9eH/IyQAIwECU0mm1263W1eVrf/WV/7Wydt272NjXzQHRvaz+Oeez8wvH9UgnrdNqp5TmZ+eSiddACMCJK6WknJtU/vWf/qdv//D7q8tL3sXGAPS/8Ta2tv7kv70y3emkck8hGYymaaqqunD53TQzW/s74OTl9LsvDvsZYmiatLWZpqbbnU7wF+4zUKWk1eXx+YU6p1TS9EyamR2fZx5j/gIYkFxV1dwpQx4GLefOmfvH4Jf/29Sl8THAYAjAgJSU/EnLUHT9zsFdVMN+AACGQwAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKAEACAoAQAISgAAghIAgKD+P6YlphXnKCizAAAAAElFTkSuQmCC'},
 'icon-maskable-512.png':{etag:'"6f174c1819d389c2"',b64:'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'},
 'apple-touch-icon.png':{etag:'"b4e5020a435b7660"',b64:'iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAAO+UlEQVR4nO3d2XMUR57A8d8vq7qrW1KjAyGEJA4JCd23xDnYeFYeezATE7MRs08bse/zthH7vC/77j9kd2Md3p0B356xBoHEIYSMOIwFxphDCN1qdR2Zv32oppAwaUuiTam7f59XElQRfFWZWVXdhfDHE8DYy4iwD4BtXRwH0+I4mBbHwbQ4DqbFcTAtjoNpcRxMi+NgWhwH0+I4mBbHwbQ4DqbFcTAtjoNpcRxMi+NgWhwH0+I4mBbHwbQ4DqbFcTAtjoNpcRxMi+NgWhwH0+I4mBbHwbQ4DqbFcTAtjoNpcRxMi+NgWmbYB8BeAgGFQACQSoV4GBzHFoKIAgUieJ4nl1cAEeIFQBTW8XAc4ROIQghFpFxH2jYoFS8pPd7ZH7esD4f+KqJRFVIfHEc4EEAIgYhSKeXYyk6BGdlZvvON1s53ug6+1dpdV1n9wcjgh1+eEbGYkjKUg+Q4XitEFIiI6HmeTC6D54FlNe7e95vOg7/p7D/W1F5alPBHKlLzySQghni0HMfr4E8cRCRdVzo2SC+6raSvrWegs++3XYd69jdGzfR/hFSKiBRR1DQNEfJekuP4pSAACiEQlSLl2sq2QWBpWcWRxtaT3YcGOvoaq/cEgz0p/ZOKH4QX0jzyAo4jw55PHFLSSlK5LkQie6t2v9ncearv6Im27h3bSvyRRCSVQkQh0DSMUI/65TiOzPB3oQAgPVc6NnguFiZ6G9veaut+r/doX31ToRXzRypSSpEQQuAWbSLAcbwSgUIITO9CUykASJRt72/rPtl9eKCzr3NffTBSKpkej0Js6SSe4zg2zL98md6F2ivKccA0Kyt2vdHc8V7PkYHOvqqy8mCwpySCv5jIkiJW4TjWKz1xIEjPk8kUeC7ECtprD7zZ2vW7vqP9Dc2lheldqL+YEAIFCjMLmwhwHD9j1eVLV9opUKqgpLSroeVk75GB9t7+hiZ/qQH+LhTIQIFbfjGxThzHSwS7UKmUchzl2CBE2fYdx/t/9U73wXe7DtburAoGr5o4cu0WN8fx3OrLl7SSVK4D0VhtVc2J1q4/HDx+qKG1oqTUH5meOBBRZPfE8dM4DhCIiAKApOdJOwVSRhLb2g+0vtdz+B86eg81tMaiUX+kf/kyK3ahGZGncSAABrtQxwEnBYCJkrJjXf1vd/Sd7D3SVL03GCyVhBydOH5afsUR7EI9KenZLrSmsvpYU/s/HnrjaFN7zfYdweBVl7Rz/yTxUnkRx/PLlzK9C8XCRGttw7tdBwc6+o41dxTF4v7ILLp8+Rrkchyr7oU60raBKLat5Ehzx6/be3/Xf6xj7358dkNcKgVA2XX58jXItTjWPkTjKCcFwthZUXm4oeUPh954s7VrX8WuYPAL90LZC3IkjvQuFNBTUq4kwXXAitftqn63+9A7XQePN3eUFm3zRwaXLxEFTxw/LbvjQEQDBQFIL/30ZaQo0dfS9euO3lM9hztrG+JRyx+plFLpiYMXE+uVfXEEu1CpFLmuZ6cAoWx7RV9n/+8PHh9o6zmw6iGaYBcqBM8cG5Y1cax5iCa1olwbolb1jl1vd/Wd7Dr0RmvXzpIyfyQBSanyfBeaEVs9juf3QtP3vSTGCzsbmgfae97rOdJb35SIF/gjeReacVs0jhc/ykGqqLS8t6XzVO/Rd7r62/fuD0byLvSXs4XiWLMLtW3l2GCaO8p3vtXWfarn8Im27t3lO4PBvAt9DcKP4yUf5YhaTXvrBtp6TvYeOdzYGjxEo4hU8BDNlp84iIiAgqc9slHIcSAiSU+mUqBUtLikt77rtz2HBzr6++obI8aqj3I824WKLd+EXzAiGkIghPmRpFcXahyI5HmlRYnjfcdO9R490dbdsKsm+MPsmjhWL4f9gp8szD2am2nbU5e9gYQWhyGEXF7857d///6//GlH8ZqHaBBRiGyYOICUIiIyDSNYDn8/PfXF+KVPr146PfRld2vn5//+vlQqK/r+sdDiQETwvD0VlTuKS23XNYTIll2o/3FFAjKFYYj0eeHG/e/OjJ4/ffn8+dvXl55Og2mA6wXXZ7NUyNOK47pEZGTDeUIRESkANIQwEAHA8dzhWxOfX734vxeHrt6blEuLYBhgxYziEgOFuzgf1lcnZEr4C1IM9YPkP2v1YgLQAID55NLgxNW/XBz6YmL01r074DgQiYAVM4tL/JOKlBIEUZaXAaHHsTWlJ461i4m7Uw+Hboz/z/Dg2Zvjj6Ye+d+egFbMiBcoIlJqi3z6OYM4jufWLCaenc+ufX/n49GRT8YuDF6/mlyYBUCwLFFQKBCVUooo95oIcBygiBQpASieLSZWHHvs7u0/Xxz6+Mrw6HeTcnEeDBNiMaOoGNITTahf5Pa65G8ca65MoAEAs0uLgxNjn45dODM6/O3D+2Cnni0mSolIKfI/DJ0/8iuOly4m7kw9HJwY++D8V+e+ufZ46hFICVYMo1EjFsvVxcQ65UUcRKRIAYCxajFx9e63n1wZOXNlZOjm16mFOUAEyxKFRfmwmFinXI7DX0xg+sqEAQBJOzV659aHI2c/H780evc2LS+CYUIsbiTyazGxTjkYh/97b6xaTDxdnB+cuPrx2MhHl4fvPv4BbDvPFxPrlCNxrLnN8exx0e+npz4du3D68rnBG+NTjx8CKYjGMGoZsXieLybWKbvj8BeYAGSsus1x5e43X45f/nDk75fu3FqanQEEsOJGUQJ/gcUEIiASACi1pa/zbk52x4GIwW2O87eunbl0/pPxS5cnb0IyCaYJUStYTGT2G+bTTRAoT5BjgiAR93KvjyyOg4ieLMyNfDPxwfDg3ybGvn1wD+wURKJrbnNkdDHhN0GE5KHfRFn5SuPu+V/1Tl37dtvpz2tFoZtLiWRlHASAAET09n/829WvR8E0IBINFhMq04sJREIEIiRXkCvAVNvLUu31M/0t0021c4lCr7gI7j6MA23tW4gbl5VxBBZWkqKg0IzFPCkzfmVCICGCVEiOSZ4AU1buXO4+MNPXMr2vaqF0m1QKbAeWksIQJHPohBHI7jhMw/DPE5l6cgIBEAkQlEJlm+AJiHm1uxd6mqZb98/ur1lIFCqpwHFgcRkBAAUJQUJQDqaR7XFk6pkJBEBBAKCkIMcAKYwCt6F+pr1+tvPA09rqxQILPAm2CwvL6K88hMj6xzV+VnbH8Yqeb0SloBUTFFgJp27vXG/zdFfT05qKpBUF1wXbhfllRASBZORBE4F8jON5E/5GFCCecJoOPO1vedJWP1tRlopGwHHBcSHloEDAPGsikEdxPNuIAnkGOQIQEqWpto6p/pYnDXvmK7fbhgG2EzRBiGBgPjYRyI84EBAgvRE1aEd5sqNhpr1htmnf7I5SFwAcF5I2AqV3rXneRCAP4kAAiaSwsmK5pXauv2W6cd9cSUIS+RtRBABEEkhZ/vm0zMvxOBCJPKOiLPmnf7peV71QVEBKQcqBhWX0d635sOnYtFyPA4AkJhJOZ8P84kr64oQQebrA3Kgcj8OnFCZtBODzxMZk5Wc4N0HwGnPj8iUOtgkcB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G08iWODL1eIb/kRRyIZBqgFEqFXMn65cH3kCI5jrGwbBYnPEOkX4egKP2KjLAPbkvL8TgUIUTUD08K//X9Q41757sPzDTXzVZXrERM8iTYDkiF/pt4+HvPfyzH4/ARwOJy9OKVyoujldEiZ3/NYnv9TGfDzJ7KpeJCkgpsBzyZ/ob8XHuL3yvI4jg29F43NAgLXABwPHH9Vtn1G9v/MyprKpdbaud6mqYb9swXJ6RAsB1wPVCUfgfPL3bs2SHL4iAgUiSJTEOYhiHW/WtOBET+uQEw5vmv+Lv/oOj+veJPzu4uK0011852Nsw0181WlNkRk1wPHBekSr/RLT/PJtkRx+rXkqNAf4s1+eiHFTuFYmMbLgIgQiAAAIxKYUlFMDMfPXuh6uxIVXybU1u92N34tLVudl/VYlGcPAVOvk46WzoORaRIIaAhhP9actfzRu/c+mh0+KMrFy7fuWV7Hpjmpt8RSYTSr8QkjLgAsOIYEzfLJq6Xg+XVVS221M11N03vq1os3ZZ+eY8rkQjyZNLZcnEQACmliIQQAlGgAQBzy0vnbn79l0vnPh4buf3gPqSSYEbAikGGfpFXTToUTDqT3xdP3in589/2bN+eaq2d7Tgw07Z/tqzYMQ1wXbA9UApz+0SyVeLwJw4iMg0DRXqqmHz8YHBi7P8uDg3d/Prh4wegJEQtiFqmVUpESqmM//KunnRE1EMLFOHT2dhXj6u/Gq4uKknV1yx2Nz5trpvdvXPZipMnYcXO2WtrIcdBRJ6SUinTMPyJw5Ny7O7tM6PDn129OPzN9dTCHCCAFROFRQJRKZXx15LrqGBpYiqMSABYSkauXCu/Ml5hFDh7K5c7G2a6mqZrKpaLi6QVUfCyPuiZDf3ozf2tjAs3DoqYpikMUxiLK8mzN8Y/G7t45srwxL07kFoB0wQrZiSKAUCRUkqpsI4ymHQMQtMDAKlw8rviycmSD77YV1Ge7Gt5+mQuCpEXN9cCERFNw9joT4yYJgBEjJB/dUP78UQEwpian/2vc3/976Ev/35j/MHUQ3AdiFpgxUzL8icOqV7HSWKdgkoAQFgeIBDh1HTB6c+KIKrAkmr1nhcx5TqP52eVUmKDWyoppWEYM0sLmVpUbQ7CH0+E+OMBAFaWQRFYMRGNBhNHyIe0Ef49GkU/XnaQIcx4NLrpf9mV0nbsEPsIf0FqFCYAMNyJ41UQgXz5RTKU0ltKupv/pxEAw7xtHn4cMiuTWB/EjV6jWyPsFWn4ceS2sP9/X0lePOzDNofjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6DaXEcTIvjYFocB9PiOJgWx8G0OA6mxXEwLY6Daf0/M8AE44AkrKAAAAAASUVORK5CYII='}
};
const pwaIconCache={};
function pwaIconRoute(req,parts){
  const icon=PWA_ICONS[parts[2]];
  if(!icon||parts.length!==3)return json({error:'not found'},404);
  const headers={'Content-Type':'image/png','Cache-Control':'public, max-age=31536000, immutable',ETag:icon.etag,...cors};
  if(req.headers.get('If-None-Match')===icon.etag)return new Response(null,{status:304,headers});
  if(!pwaIconCache[parts[2]]){
    const bin=atob(icon.b64),bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    pwaIconCache[parts[2]]=bytes;
  }
  headers['Content-Length']=String(pwaIconCache[parts[2]].length);
  return new Response(req.method==='HEAD'?null:pwaIconCache[parts[2]],{headers});
}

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
  const similar=(await env.DB.prepare(`SELECT p.id,p.title,p.type,p.subtype,p.purpose,p.price,p.city,p.district,p.uf,p.beds,p.baths,p.parking,p.area,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo FROM properties p WHERE p.status='Disponível' AND p.authorized=1 AND p.id<>? AND (p.purpose=? OR p.type=? OR p.city=?) ORDER BY (p.purpose=?) DESC,(p.city=?) DESC,p.id DESC LIMIT 6`).bind(id,row.purpose,row.type,row.city,row.purpose,row.city).all()).results;
  return {property:publicPropertyRow(row),photos,similar,available};
}

// SEO e enderecos amigaveis: slug com tipo, finalidade, bairro, cidade e UF,
// numero no fim como chave estavel. Mudar o titulo nao quebra link antigo.
const SITE_ORIGIN='https://imobri.com.br';
const slugify=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const purposeSlug=p=>p==='Locação'?'para-locacao':'a-venda';
const purposeSearchSlug=p=>p==='Locação'?'para-alugar':'a-venda';
const typePluralSlug=t=>{const base=slugify(t||'imovel');const map={'sala-comercial':'salas-comerciais','casa':'casas','apartamento':'apartamentos','kitnet':'kitnets','terreno':'terrenos','lote':'lotes','galpao':'galpoes','loja':'lojas','cobertura':'coberturas','sobrado':'sobrados','chacara':'chacaras','sitio':'sitios','fazenda':'fazendas','predio':'predios','condominio':'condominios'};return map[base]||(base.endsWith('s')?base:base+'s');};
function propertySlug(p){
  const parts=[slugify(p.type||'imovel'),purposeSlug(p.purpose),slugify(p.district),slugify(p.city),slugify(p.uf)].filter(Boolean);
  return parts.join('-')+'-'+p.id;
}
const propertyPath=p=>'/imoveis/'+propertySlug(p);
const placeSlug=(city,uf)=>[slugify(city),slugify(uf)].filter(Boolean).join('-');
const cityPath=p=>'/imoveis-em-'+placeSlug(p.city,p.uf);
const districtPath=p=>'/imoveis-em-'+[slugify(p.district),placeSlug(p.city,p.uf)].filter(Boolean).join('-');
function searchPath({purpose,type,city,uf,district}={}){
  const place=district?[slugify(district),placeSlug(city,uf)].filter(Boolean).join('-'):placeSlug(city,uf);
  const head=type?typePluralSlug(type):'imoveis';
  return '/'+head+(purpose?'-'+purposeSearchSlug(purpose):'')+'-em-'+place;
}
function enrichPublic(r){
  if(!r||!r.id)return r;
  r.slug=propertySlug(r);r.path=propertyPath(r);r.url=SITE_ORIGIN+r.path;
  if(r.city)r.city_path=cityPath(r);
  if(r.city&&r.district)r.district_path=districtPath(r);
  return r;
}
function seoTitle(p){
  const place=[p.district,p.city?(p.city+(p.uf?' / '+p.uf:'')):null].filter(Boolean).join(', ');
  return [p.title,place,'Imobri'].filter(Boolean).join(' · ');
}
function seoDescription(p){
  const rent=p.purpose==='Locação';
  const bits=[(p.type||'Imóvel')+(rent?' para alugar':' à venda')+(p.district?' no bairro '+p.district:'')+(p.city?', '+p.city+(p.uf?' / '+p.uf:''):''),
    moneyBR(p.price)+(rent?' por mês':''),
    p.beds?p.beds+(p.beds==1?' quarto':' quartos'):'',p.suites?p.suites+(p.suites==1?' suíte':' suítes'):'',p.baths?p.baths+(p.baths==1?' banheiro':' banheiros'):'',
    p.parking?p.parking+(p.parking==1?' vaga':' vagas'):'',p.area?p.area+' m²':'',
    rent&&p.monthly_total?'custo mensal total '+moneyBR(p.monthly_total):'',
    'Fale direto com o corretor responsável, identificado com CRECI.'].filter(Boolean);
  return bits.join(' · ').slice(0,300);
}
function shareSummary(p){
  const price=moneyBR(p.price)+(p.purpose==='Locação'?'/mês':'');
  const place=[p.district,p.city].filter(Boolean).join(', ');
  const specs=[p.beds?p.beds+(p.beds==1?' quarto':' quartos'):'',p.baths?p.baths+(p.baths==1?' banheiro':' banheiros'):'',p.area?p.area+' m²':''].filter(Boolean).join(' · ');
  return {title:p.title+' · '+price,description:[place,specs,p.purpose==='Locação'&&p.monthly_total?'Custo mensal total '+moneyBR(p.monthly_total):'',String(p.description||'').slice(0,140)].filter(Boolean).join(' · '),
    seo_title:seoTitle(p),seo_description:seoDescription(p),slug:propertySlug(p),path:propertyPath(p),url:SITE_ORIGIN+propertyPath(p)};
}
function structuredData(p,photos,apiOrigin){
  const url=SITE_ORIGIN+propertyPath(p);
  const images=(photos||[]).map(ph=>apiOrigin+ph.url);
  const address={'@type':'PostalAddress',addressLocality:p.city||undefined,addressRegion:p.uf||undefined,addressCountry:'BR'};
  if(p.district)address.addressNeighborhood=p.district;
  if(Number(p.show_address)&&p.address)address.streetAddress=[p.address,p.address_number].filter(Boolean).join(', ');
  if(Number(p.show_address)&&p.zip)address.postalCode=String(p.zip);
  const listing={'@context':'https://schema.org','@type':'RealEstateListing',name:p.title,description:seoDescription(p),url,
    image:images.length?images:undefined,
    offers:{'@type':'Offer',price:Number(p.price||0),priceCurrency:'BRL',availability:'https://schema.org/InStock',url},
    address,
    numberOfBedrooms:p.beds?Number(p.beds):undefined,
    numberOfBathroomsTotal:p.baths?Number(p.baths):undefined,
    floorSize:p.area?{'@type':'QuantitativeValue',value:Number(p.area),unitCode:'MTK'}:undefined,
    amenityFeature:String(p.features||'').split(',').map(x=>x.trim()).filter(Boolean).map(name=>({'@type':'LocationFeatureSpecification',name}))};
  if(p.agent)listing.broker={'@type':'RealEstateAgent',name:p.agent,...(p.agent_creci?{identifier:p.agent_creci}:{})};
  if(!listing.amenityFeature.length)delete listing.amenityFeature;
  const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
    {'@type':'ListItem',position:1,name:'Imobri Portal de Imóveis',item:SITE_ORIGIN+'/'},
    p.city?{'@type':'ListItem',position:2,name:'Imóveis em '+p.city,item:SITE_ORIGIN+cityPath(p)}:null,
    p.city&&p.district?{'@type':'ListItem',position:3,name:p.district,item:SITE_ORIGIN+districtPath(p)}:null,
    {'@type':'ListItem',position:p.city&&p.district?4:3,name:p.title,item:url}].filter(Boolean)};
  return [listing,crumbs];
}
const jsonLdScript=data=>'<script type="application/ld+json">'+JSON.stringify(data).replace(/</g,'\\u003c')+'<\/script>';
function seoHead({title,description,canonical,image,robots,jsonld}){
  return '<meta name="description" content="'+escHtml(description)+'">'
    +(robots?'<meta name="robots" content="'+escHtml(robots)+'">':'')
    +'<link rel="canonical" href="'+escHtml(canonical)+'">'
    +'<meta property="og:type" content="website"><meta property="og:site_name" content="Imobri Portal de Imóveis">'
    +'<meta property="og:title" content="'+escHtml(title)+'">'
    +'<meta property="og:description" content="'+escHtml(description)+'">'
    +(image?'<meta property="og:image" content="'+escHtml(image)+'">':'')
    +'<meta property="og:url" content="'+escHtml(canonical)+'">'
    +'<meta name="twitter:card" content="summary_large_image">'
    +'<meta name="twitter:title" content="'+escHtml(title)+'">'
    +'<meta name="twitter:description" content="'+escHtml(description)+'">'
    +(image?'<meta name="twitter:image" content="'+escHtml(image)+'">':'')
    +(jsonld?jsonLdScript(jsonld):'');
}
async function fetchTemplate(path){
  try{
    const r=await fetch(SITE_ORIGIN+path,{headers:{'User-Agent':'ImobriSEO/1.0'},cf:{cacheTtl:300,cacheEverything:true}});
    if(r.ok)return await r.text();
  }catch(e){}
  return null;
}
function injectSeo(template,seo,contentHtml){
  let html=template;
  html=html.replace(/<title>[\s\S]*?<\/title>/,'<title>'+escHtml(seo.title)+'</title>');
  html=html.replace(/<meta name="description"[^>]*>/g,'');
  html=html.replace(/<meta name="robots"[^>]*>/g,'');
  html=html.replace(/<meta property="og:[^"]*"[^>]*>/g,'');
  html=html.replace(/<meta name="twitter:[^"]*"[^>]*>/g,'');
  html=html.replace(/<link rel="canonical"[^>]*>/g,'');
  html=html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'');
  html=html.replace('</head>',seoHead(seo)+'</head>');
  if(contentHtml&&seo.contentTarget==='imovel'){
    html=html.replace(/<div id="content">[\s\S]*?<\/div>\s*<\/main>/,'<div id="content">'+contentHtml+'</div></main>');
  }else if(contentHtml){
    html=html.replace('</main>',contentHtml+'</main>');
  }
  if(seo.h1)html=html.replace(/(<h1[^>]*id="heroTitle"[^>]*>)[\s\S]*?(<\/h1>)/,'$1'+escHtml(seo.h1)+'$2');
  return html;
}
const htmlResponse=(html,status=200)=>new Response(html,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=300',...cors}});
function minimalSeoPage(seo,bodyHtml){
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<title>'+escHtml(seo.title)+'</title>'+seoHead(seo)+'</head><body><main>'+bodyHtml+'</main></body></html>';
}
async function availableList(env){
  const {results}=await env.DB.prepare(`SELECT p.*,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp,(SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url FROM properties p JOIN agents a ON a.id=p.agent_id WHERE p.status='Disponível' AND p.authorized=1 ORDER BY p.id DESC`).all();
  return results.map(r=>enrichPublic(publicPropertyRow(r)));
}
function similarLinksHtml(similar){
  if(!similar||!similar.length)return '';
  return '<section class="cardBox"><h2>Imóveis parecidos</h2><ul>'
    +similar.map(s=>{enrichPublic(s);return '<li><a href="'+escHtml(s.path)+'">'+escHtml(s.title)+'</a> · '+escHtml([s.district,s.city].filter(Boolean).join(', '))+' · '+moneyBR(s.price)+(s.purpose==='Locação'?'/mês':'')+'</li>';}).join('')
    +'</ul></section>';
}
function propertyPrerender(p,photos,similar,apiOrigin){
  const rent=p.purpose==='Locação';
  const imgs=(photos||[]).map((ph,i)=>'<img src="'+escHtml(apiOrigin+ph.url)+'" alt="Foto '+(i+1)+' de '+escHtml(p.title)+'" '+(i===0?'fetchpriority="high"':'loading="lazy"')+' decoding="async">').join('');
  const specs=[p.beds?p.beds+(p.beds==1?' quarto':' quartos'):'',p.suites?p.suites+(p.suites==1?' suíte':' suítes'):'',p.baths?p.baths+(p.baths==1?' banheiro':' banheiros'):'',p.parking?p.parking+(p.parking==1?' vaga':' vagas'):'',p.area?p.area+' m² úteis':'',p.area_total?p.area_total+' m² totais':''].filter(Boolean);
  return '<article><section class="cardBox"><p class="kicker2">'+escHtml(p.type||'Imóvel')+' · '+escHtml(p.purpose)+'</p>'
    +'<h1>'+escHtml(p.title)+'</h1>'
    +'<p class="place">'+escHtml([p.district,p.city+(p.uf?' / '+p.uf:'')].filter(Boolean).join(', '))+'</p>'
    +imgs
    +'<p><strong>'+moneyBR(p.price)+(rent?'/mês':'')+'</strong>'+(rent&&p.monthly_total?' · Valor total previsto '+moneyBR(p.monthly_total)+'/mês':'')+'</p>'
    +(specs.length?'<p>'+specs.map(escHtml).join(' · ')+'</p>':'')
    +(p.description?'<h2>Sobre o imóvel</h2><p class="desc">'+escHtml(p.description)+'</p>':'')
    +'<p>Corretor responsável: '+escHtml(p.agent||'')+' · '+escHtml(p.agent_creci||'CRECI ainda não informado')+'</p>'
    +'<p>'+(p.city?'<a href="'+escHtml(cityPath(p))+'">Imóveis em '+escHtml(p.city)+'</a> ':'')
    +(p.city&&p.district?'<a href="'+escHtml(districtPath(p))+'">Imóveis no bairro '+escHtml(p.district)+'</a>':'')+'</p>'
    +'</section>'+similarLinksHtml(similar)+'</article>';
}
async function seoPropertyRoute(env,slugOrId,url){
  const m=String(slugOrId||'').match(/(\d+)$/);
  const id=m?Number(m[1]):0;
  if(!id)return htmlResponse(minimalSeoPage({title:'Imóvel não encontrado · Imobri',description:'Veja imóveis disponíveis no Imobri.',canonical:SITE_ORIGIN+'/',robots:'noindex,follow'},'<h1>Imóvel não encontrado</h1><p><a href="/">Ver imóveis disponíveis</a></p>'),404);
  const data=await fetchPublicProperty(env,id);
  if(!data)return htmlResponse(minimalSeoPage({title:'Imóvel não encontrado · Imobri',description:'Veja imóveis disponíveis no Imobri.',canonical:SITE_ORIGIN+'/',robots:'noindex,follow'},'<h1>Imóvel não encontrado</h1><p><a href="/">Ver imóveis disponíveis</a></p>'),404);
  const p=enrichPublic(data.property);
  if(String(slugOrId)!==p.slug)return new Response(null,{status:301,headers:{Location:SITE_ORIGIN+p.path,'Cache-Control':'public, max-age=300'}});
  const image=p.cover_photo?url.origin+p.cover_photo:SITE_ORIGIN+'/assets/imobri_app_verde.svg';
  const template=await fetchTemplate('/imovel.html');
  if(!data.available){
    const seo={title:p.title+' · Imóvel indisponível · Imobri',description:'Este imóvel não está mais disponível. Veja opções parecidas no Imobri.',canonical:SITE_ORIGIN+p.path,image,robots:'noindex,follow',contentTarget:'imovel'};
    const body='<section class="cardBox stateBox"><h1>Este imóvel não está mais disponível</h1><p>Ele pode ter sido alugado, vendido ou retirado da vitrine. Veja opções parecidas ou volte para a busca.</p><p><a href="/">Ver imóveis disponíveis</a></p></section>'+similarLinksHtml(data.similar);
    return htmlResponse(template?injectSeo(template,seo,body):minimalSeoPage(seo,body));
  }
  const seo={title:seoTitle(p),description:seoDescription(p),canonical:SITE_ORIGIN+p.path,image,jsonld:structuredData(p,data.photos,url.origin),contentTarget:'imovel'};
  const body=propertyPrerender(p,data.photos,data.similar,url.origin);
  return htmlResponse(template?injectSeo(template,seo,body):minimalSeoPage(seo,body));
}
function resolveListSegment(segment,rows){
  const seg=slugify(segment);
  let purpose=null,typeSlug=null,place=null;
  let m=seg.match(/^(.+?)-(para-alugar|a-venda)-em-(.+)$/);
  if(m){typeSlug=m[1]==='imoveis'?null:m[1];purpose=m[2]==='para-alugar'?'Locação':'Venda';place=m[3];}
  else if((m=seg.match(/^imoveis-em-(.+)$/))){place=m[1];}
  else if((m=seg.match(/^(.+?)-em-(.+)$/))){typeSlug=m[1];place=m[2];}
  else return null;
  const cities=[...new Map(rows.filter(r=>r.city).map(r=>[placeSlug(r.city,r.uf),{city:r.city,uf:r.uf}])).values()];
  let cityInfo=cities.find(c=>placeSlug(c.city,c.uf)===place),district=null;
  if(!cityInfo){
    for(const r of rows){
      if(r.city&&r.district&&[slugify(r.district),placeSlug(r.city,r.uf)].join('-')===place){cityInfo={city:r.city,uf:r.uf};district=r.district;break;}
    }
  }
  if(!cityInfo)return null;
  let type=null;
  if(typeSlug){
    const found=rows.find(r=>typePluralSlug(r.type)===typeSlug);
    if(!found)return null;
    type=found.type;
  }
  const filtered=rows.filter(r=>(!purpose||r.purpose===purpose)&&(!type||r.type===type)&&placeSlug(r.city,r.uf)===placeSlug(cityInfo.city,cityInfo.uf)&&(!district||slugify(r.district)===slugify(district)));
  return {purpose,type,city:cityInfo.city,uf:cityInfo.uf,district,rows:filtered,path:'/'+seg};
}
function listSeo(info){
  const place=info.district?('bairro '+info.district+', '+info.city+(info.uf?' / '+info.uf:'')):(info.city+(info.uf?' / '+info.uf:''));
  const what=info.type?typePluralSlug(info.type).replace(/-/g,' '):'imóveis';
  const whatTitle=what.charAt(0).toUpperCase()+what.slice(1);
  const action=info.purpose==='Locação'?' para alugar':info.purpose==='Venda'?' à venda':' para comprar e alugar';
  const h1=whatTitle+action+' em '+place;
  return {h1,title:h1+' · Imobri',
    description:'Veja '+what+action+' em '+place+', com fotos, valores e contato direto com o corretor responsável pelo anúncio, identificado com CRECI.',
    support:'Nesta página você encontra '+what+action+' em '+place+' anunciados no Imobri. Cada anúncio mostra fotos, valor, características e o corretor responsável com CRECI, para você falar direto com quem conhece o imóvel e agendar uma visita sem intermediário escondido.'};
}
async function seoListRoute(env,segment,url){
  const rows=await availableList(env);
  const info=resolveListSegment(segment,rows);
  if(!info||!info.rows.length){
    const seo={title:'Imóveis · Imobri',description:'Veja imóveis disponíveis no Imobri.',canonical:SITE_ORIGIN+'/',robots:'noindex,follow'};
    return htmlResponse(minimalSeoPage(seo,'<h1>Nenhum imóvel encontrado nesta busca</h1><p><a href="/">Ver imóveis disponíveis</a></p>'),404);
  }
  const meta=listSeo(info);
  const canonical=SITE_ORIGIN+searchPath(info);
  if('/'+slugify(segment)!==searchPath(info))return new Response(null,{status:301,headers:{Location:canonical}});
  const seo={title:meta.title,description:meta.description,canonical,h1:meta.h1,image:SITE_ORIGIN+'/assets/imobri_app_verde.svg',
    jsonld:{'@context':'https://schema.org','@type':'ItemList',name:meta.h1,itemListElement:info.rows.map((r,i)=>({'@type':'ListItem',position:i+1,url:SITE_ORIGIN+r.path,name:r.title}))}};
  const links=info.rows.map(r=>'<li><a href="'+escHtml(r.path)+'">'+escHtml(r.title)+'</a> · '+escHtml([r.district,r.city].filter(Boolean).join(', '))+' · '+moneyBR(r.price)+(r.purpose==='Locação'?'/mês':'')+'</li>').join('');
  const cityRows=rows.filter(r=>placeSlug(r.city,r.uf)===placeSlug(info.city,info.uf));
  const districts=[...new Map(cityRows.filter(r=>r.district).map(r=>[slugify(r.district),r])).values()];
  const typeCombos=[...new Map(cityRows.filter(r=>r.type).map(r=>[r.purpose+'|'+r.type,r])).values()];
  const purposes=[...new Set(cityRows.map(r=>r.purpose))];
  const explore='<nav aria-label="Explore imóveis"><p><a href="'+escHtml(cityPath({city:info.city,uf:info.uf}))+'">Imóveis em '+escHtml(info.city)+'</a>'
    +purposes.map(purpose=>' · <a href="'+escHtml(searchPath({purpose,city:info.city,uf:info.uf}))+'">'+(purpose==='Locação'?'Imóveis para alugar':'Imóveis à venda')+' em '+escHtml(info.city)+'</a>').join('')+'</p>'
    +(typeCombos.length?'<p>Buscas com imóveis: '+typeCombos.map(r=>'<a href="'+escHtml(searchPath({purpose:r.purpose,type:r.type,city:r.city,uf:r.uf}))+'">'+escHtml(typePluralSlug(r.type).replace(/-/g,' '))+(r.purpose==='Locação'?' para alugar':' à venda')+' em '+escHtml(r.city)+'</a>').join(' · ')+'</p>':'')
    +(districts.length?'<p>Bairros com imóveis: '+districts.map(r=>'<a href="'+escHtml(districtPath(r))+'">'+escHtml(r.district)+'</a>').join(' · ')+'</p>':'')+'</nav>';
  const body='<section class="wrap" id="seoServidor"><h2>'+escHtml(meta.h1)+'</h2><p>'+escHtml(meta.support)+'</p><ul>'+links+'</ul>'+explore+'</section>';
  const template=await fetchTemplate('/portal.html');
  return htmlResponse(template?injectSeo(template,seo,body):minimalSeoPage(seo,body));
}
async function sitemapRoute(env){
  const rows=await availableList(env);
  const urls=new Map();
  const dateOf=r=>String(r.updated_at||r.confirmed_at||r.created_at||'').slice(0,10)||null;
  const add=(path,priority,lastmod)=>{if(!path)return;const cur=urls.get(path);if(!cur)urls.set(path,{path,priority,lastmod:lastmod||null});else if(lastmod&&(!cur.lastmod||lastmod>cur.lastmod))cur.lastmod=lastmod;};
  const newest=rows.map(dateOf).filter(Boolean).sort().pop()||null;
  add('/','1.0',newest);
  add('/anuncie-gratis','0.9',newest);
  add('/avaliar','0.9',newest);
  for(const r of rows){
    const d=dateOf(r);
    if(r.city){
      add(cityPath(r),'0.9',d);
      add(searchPath({purpose:r.purpose,city:r.city,uf:r.uf}),'0.8',d);
      if(r.type){
        add(searchPath({type:r.type,city:r.city,uf:r.uf}),'0.7',d);
        add(searchPath({purpose:r.purpose,type:r.type,city:r.city,uf:r.uf}),'0.7',d);
      }
      if(r.district){
        add(districtPath(r),'0.8',d);
        add(searchPath({purpose:r.purpose,city:r.city,uf:r.uf,district:r.district}),'0.7',d);
        if(r.type)add(searchPath({purpose:r.purpose,type:r.type,city:r.city,uf:r.uf,district:r.district}),'0.6',d);
      }
    }
    add(r.path,'0.9',d);
  }
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    +[...urls.values()].map(u=>'<url><loc>'+escHtml(SITE_ORIGIN+u.path)+'</loc>'+(u.lastmod?'<lastmod>'+escHtml(u.lastmod)+'</lastmod>':'')+'<priority>'+u.priority+'</priority></url>').join('\n')
    +'\n</urlset>\n';
  return new Response(xml,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=3600',...cors}});
}
function robotsRoute(){
  const body=['User-agent: *','Allow: /','Allow: /imoveis/','Allow: /imoveis-em-','Allow: /anuncie-gratis','Allow: /avaliar',
    'Disallow: /painel','Disallow: /painel.html',
    'Disallow: /login','Disallow: /login.html','Disallow: /cadastro','Disallow: /cadastro.html',
    'Disallow: /meus-imoveis','Disallow: /meus-imoveis.html','Disallow: /perfil','Disallow: /perfil.html',
    'Disallow: /usuarios','Disallow: /usuarios.html','Disallow: /cliente','Disallow: /cliente.html',
    'Disallow: /alugueis','Disallow: /alugueis.html','Disallow: /avaliacoes','Disallow: /avaliacoes.html','',
    'Sitemap: '+SITE_ORIGIN+'/sitemap.xml',''].join('\n');
  return new Response(body,{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=3600',...cors}});
}
async function publicSeoRoute(req,env,parts,url){
  if(parts[1]==='sitemap.xml')return sitemapRoute(env);
  if(parts[1]==='robots.txt')return robotsRoute();
  if(parts[1]==='seo'&&parts[2]==='imovel'&&parts[3])return seoPropertyRoute(env,decodeURIComponent(parts[3]),url);
  if(parts[1]==='seo'&&parts[2]==='lista'&&parts[3])return seoListRoute(env,decodeURIComponent(parts[3]),url);
  return json({error:'not found'},404);
}


// Landing de proprietarios: captura publica com consentimento, origem e campanha.
// O lead detalhado fica em owner_leads e um registro resumido entra em leads,
// para aparecer na gestao que ja existe. Leitura somente da equipe liberada.
const OWNER_LEAD_TYPES=['Casa','Apartamento','Kitnet','Terreno','Lote','Sala comercial','Loja','Galpão','Chácara','Sítio','Outro'];
function normalizeWhatsapp(value){
  let d=String(value||'').replace(/\D/g,'');
  if(d.startsWith('55')&&(d.length===12||d.length===13))d=d.slice(2);
  if(d.length!==10&&d.length!==11)return null;
  const ddd=Number(d.slice(0,2));
  if(ddd<11||ddd>99)return null;
  if(d.length===11&&d[2]!=='9')return null;
  if(/^(\d)\1+$/.test(d))return null;
  return '55'+d;
}
function cleanCampaign(value){
  const allowed=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid','fbclid','ttclid','msclkid'];
  const out={};
  if(value&&typeof value==='object')for(const k of allowed){
    const v=String(value[k]||'').trim().slice(0,240);
    if(v)out[k]=v;
  }
  return out;
}
async function ownerLeadRoute(req,env){
  const body=await req.json().catch(()=>({}));
  // Campo invisivel preenchido indica robo. Resposta neutra, sem gravar nada.
  if(String(body.website||'').trim())return json({ok:true,ignored:true},201);
  const elapsed=Number(body.elapsed_ms||0);
  if(elapsed>0&&elapsed<1200)return json({error:'Envio rápido demais. Confira os dados e tente de novo.',code:'too_fast'},429);
  const name=String(body.name||'').trim().slice(0,120);
  const phone=normalizeWhatsapp(body.phone);
  const city=String(body.city||'').trim().slice(0,80);
  const district=String(body.district||'').trim().slice(0,80);
  const propertyType=String(body.property_type||'').trim().slice(0,60);
  const purpose=String(body.purpose||'').trim();
  const desiredPrice=body.desired_price===null||body.desired_price===undefined||body.desired_price===''?null:Number(body.desired_price);
  if(name.length<2)return json({error:'Informe seu nome para continuarmos.',code:'owner_lead_invalid'},400);
  if(!phone)return json({error:'Confira o WhatsApp com DDD. Ele precisa ter um número válido para receber o contato.',code:'whatsapp_invalid'},400);
  if(!city||!district)return json({error:'Informe a cidade e o bairro do imóvel.',code:'owner_lead_invalid'},400);
  if(!OWNER_LEAD_TYPES.includes(propertyType))return json({error:'Escolha o tipo do imóvel.',code:'owner_lead_invalid'},400);
  if(!['Venda','Locação'].includes(purpose))return json({error:'Escolha se você quer vender ou alugar.',code:'owner_lead_invalid'},400);
  if(desiredPrice!==null&&(!isFinite(desiredPrice)||desiredPrice<=0||desiredPrice>999999999))return json({error:'Confira o preço pretendido ou deixe o campo vazio.',code:'owner_lead_invalid'},400);
  if(body.consent!==true)return json({error:'Confirme a autorização de contato para enviar o cadastro.',code:'consent_required'},400);
  const campaign=cleanCampaign(body.campaign);
  const origin=String(body.origin||'anuncie_gratis').trim().slice(0,60)||'anuncie_gratis';
  const landingPath=String(body.landing_path||'/anuncie-gratis').trim().slice(0,160);
  const referrer=String(body.referrer||'').trim().slice(0,500)||null;
  const preferredContact=['Manhã','Tarde','Noite','Sábado'].includes(String(body.preferred_contact||'').trim())?String(body.preferred_contact).trim():null;
  let agent=null;
  try{agent=await env.DB.prepare("SELECT id,name,creci,whatsapp FROM agents WHERE verified=1 AND whatsapp IS NOT NULL AND whatsapp<>'' ORDER BY id LIMIT 1").first();}catch(e){}
  if(!agent)try{agent=await env.DB.prepare("SELECT id,name,creci,whatsapp FROM agents WHERE whatsapp IS NOT NULL AND whatsapp<>'' ORDER BY id LIMIT 1").first();}catch(e){}
  const publicAgent=agent?{name:agent.name,creci:agent.creci||null,whatsapp:normalizeWhatsapp(agent.whatsapp)||String(agent.whatsapp).replace(/\D/g,'')}:null;
  // Mesmo WhatsApp nas ultimas 24 horas nao duplica o lead.
  let existing=null;
  try{existing=await env.DB.prepare("SELECT id,lead_id FROM owner_leads WHERE phone=? AND created_at>=datetime('now','-1 day') ORDER BY id DESC LIMIT 1").bind(phone).first();}catch(e){}
  if(existing)return json({ok:true,duplicate:true,owner_lead_id:existing.id,lead_id:existing.lead_id||null,agent:publicAgent},200);
  let leadId=null;
  try{
    const lead=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel,name,phone,preferred_when,origin,user_id,status) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(null,agent?agent.id:null,'proprietario_anuncie_gratis',name,phone,(preferredContact?'Contato: '+preferredContact+' · ':'')+propertyType+' · '+district+', '+city+' · '+purpose,origin,null,'novo').run();
    leadId=lead.meta.last_row_id;
  }catch(e){/* owner_leads continua sendo a fonte detalhada */}
  const saved=await env.DB.prepare(`INSERT INTO owner_leads
    (lead_id,agent_id,name,phone,city,district,property_type,purpose,desired_price,preferred_contact,consent,consent_at,origin,landing_path,referrer,campaign_params,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,1,CURRENT_TIMESTAMP,?,?,?,?,?)`)
    .bind(leadId,agent?agent.id:null,name,phone,city,district,propertyType,purpose,desiredPrice,preferredContact,origin,landingPath,referrer,JSON.stringify(campaign),'novo').run();
  return json({ok:true,owner_lead_id:saved.meta.last_row_id,lead_id:leadId,agent:publicAgent},201);
}
async function ownerLeadsList(env,user){
  const base=`SELECT ol.*,a.name agent_name,a.creci agent_creci FROM owner_leads ol LEFT JOIN agents a ON a.id=ol.agent_id`;
  const rows=user.role==='corretor'
    ? (await env.DB.prepare(base+' WHERE ol.agent_id=? ORDER BY ol.id DESC LIMIT 200').bind(user.agent_id).all()).results
    : (await env.DB.prepare(base+' ORDER BY ol.id DESC LIMIT 200').all()).results;
  for(const r of rows){try{r.campaign=JSON.parse(r.campaign_params||'{}');}catch(e){r.campaign={};}delete r.campaign_params;}
  return json({owner_leads:rows});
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
    const clienteRaw=await sessionUser(req,env).catch(()=>null);const cliente=clienteRaw&&!clienteRaw.session_error?clienteRaw:null;
    try{
      const r=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel,name,phone,preferred_when,origin,user_id,status) VALUES (?,?,?,?,?,?,?,?,?)').bind(id,data.property.agent_id,'agendar_visita',name,phone,when||null,String(body.origin||'pagina_do_imovel').slice(0,60),cliente?cliente.id:null,'solicitada').run();
      leadId=r.meta.last_row_id;
      if(cliente)await env.DB.prepare('INSERT INTO client_visits (user_id,lead_id,property_id,agent_id,name,phone,preferred_when,status) VALUES (?,?,?,?,?,?,?,?)').bind(cliente.id,leadId,id,data.property.agent_id,name,phone,when||null,'solicitada').run();
    }catch(e){
      const r=await env.DB.prepare('INSERT INTO leads (property_id,agent_id,channel) VALUES (?,?,?)').bind(id,data.property.agent_id,'agendar_visita').run();
      leadId=r.meta.last_row_id;
    }
    return json({ok:true,lead_id:leadId,agent_whatsapp:data.property.agent_whatsapp||null},201);
  }
  if(!data)return json({error:'Imóvel não encontrado.',code:'not_found',similar:[]},404);
  if(parts[3]==='share'&&req.method==='GET'){
    const p=enrichPublic(data.property);
    return new Response(null,{status:301,headers:{Location:SITE_ORIGIN+p.path,'Cache-Control':'public, max-age=300'}});
  }
  data.similar.forEach(enrichPublic);
  if(!data.available){const p=enrichPublic(data.property);return json({error:'Este imóvel não está mais disponível.',code:'unavailable',similar:data.similar,property:{id:p.id,title:p.title,slug:p.slug,path:p.path,url:p.url}},404);}
  enrichPublic(data.property);
  return json({property:data.property,photos:data.photos,similar:data.similar,share:shareSummary(data.property)});
}


// CRUD de anuncios: clonar, pausar, reativar, publicar, vendido,
// alugado, excluir com desfazer. Clone nasce Rascunho, fora da vitrine,
// sem visitas, propostas, favoritos nem historico do original.
const PROPERTY_STATUSES=['Rascunho','Disponível','Pausado','Vendido','Alugado'];
async function ensureCrudColumns(env){
  for(const sql of [
    'ALTER TABLE properties ADD COLUMN deleted_at TEXT',
    'ALTER TABLE properties ADD COLUMN prev_status TEXT',
    'ALTER TABLE properties ADD COLUMN cloned_from_id INTEGER']){
    try{await env.DB.prepare(sql).run();}catch(e){/* coluna ja existe */}
  }
}
async function auditCrud(env,user,action,propertyId){
  try{await env.DB.prepare('INSERT INTO audit_log (user_id,role,action,resource,resource_id,status) VALUES (?,?,?,?,?,?)')
    .bind(user.id,user.role,action,'properties',propertyId,200).run();}catch(e){}
}
function propertyPublishable(p){
  const faltando=[];
  if(!String(p.title||'').trim())faltando.push('título do anúncio');
  if(!['Venda','Locação'].includes(p.purpose))faltando.push('finalidade, venda ou locação');
  if(!String(p.type||'').trim())faltando.push('tipo de imóvel');
  if(!(Number(p.price)>0))faltando.push('preço maior que zero');
  if(!String(p.city||'').trim())faltando.push('cidade');
  if(!String(p.district||'').trim())faltando.push('bairro');
  if(!Number(p.authorized))faltando.push('confirmação da autorização escrita do proprietário, na edição do anúncio');
  if(p.purpose==='Locação'&&!String(p.guarantees||'').trim())faltando.push('garantia aceita na locação');
  return faltando;
}
async function propertyCrudRoute(req,env,parts,user){
  const id=Number(parts[1]);
  if(!id)return json({error:'Imóvel não encontrado.',code:'not_found'},404);
  await ensureCrudColumns(env);
  const original=await env.DB.prepare('SELECT * FROM properties WHERE id=?').bind(id).first();
  if(!original)return json({error:'Imóvel não encontrado.',code:'not_found'},404);
  // Dono e papel conferidos aqui tambem, nao so na entrada.
  if(user.role==='corretor'&&Number(original.agent_id)!==Number(user.agent_id))
    return json({error:'Este anúncio pertence a outro corretor.',code:'forbidden_owner'},403);
  if(!['administrador','corretor','secretaria'].includes(user.role))
    return json({error:'Seu papel não gerencia anúncios.',code:'forbidden'},403);

  if(parts[2]==='clone'&&req.method==='POST'){
    if(original.status==='Excluído')return json({error:'Anúncio excluído não pode ser clonado. Desfaça a exclusão primeiro.',code:'deleted'},400);
    const cols=TABLES.properties.filter(c=>c!=='tenant_id');
    const values={};
    for(const c of cols)values[c]=original[c]===undefined?null:original[c];
    values.title=(String(original.title||'Imóvel').trim()+' (cópia)').slice(0,90);
    values.status='Rascunho';
    values.authorized=0;
    values.confirmed_at=null;
    const allCols=[...cols,'cloned_from_id'];
    const r=await env.DB.prepare(`INSERT INTO properties (${allCols.join(',')}) VALUES (${allCols.map(()=>'?').join(',')})`)
      .bind(...cols.map(c=>values[c]),id).run();
    const newId=r.meta.last_row_id;
    await env.DB.prepare(`INSERT INTO property_photos (property_id,url,sort,is_cover,mime,filename,data)
      SELECT ?, '', sort, is_cover, mime, filename, data FROM property_photos WHERE property_id=? ORDER BY sort,id`)
      .bind(newId,id).run();
    await env.DB.prepare(`UPDATE property_photos SET url='/photos/'||id WHERE property_id=? AND (url='' OR url IS NULL)`).bind(newId).run();
    const photos=await env.DB.prepare('SELECT COUNT(*) total FROM property_photos WHERE property_id=?').bind(newId).first();
    await auditCrud(env,user,'clone_from_'+id,newId);
    return json({ok:true,id:newId,cloned_from_id:id,status:'Rascunho',photo_count:Number(photos.total||0),
      edit_url:'cadastro.html?id='+newId,
      message:'Anúncio clonado como rascunho, fora da vitrine. Ajuste preço, fotos e detalhes e confirme a autorização antes de publicar.'},201);
  }

  if(parts[2]==='status'&&req.method==='POST'){
    const body=await req.json().catch(()=>({}));
    const status=String(body.status||'').trim();
    if(!PROPERTY_STATUSES.includes(status))
      return json({error:'Status inválido. Use Rascunho, Disponível, Pausado, Vendido ou Alugado.',code:'status_invalid'},400);
    if(original.status==='Excluído')
      return json({error:'Anúncio excluído. Desfaça a exclusão antes de mudar o status.',code:'deleted'},400);
    if(status==='Vendido'&&original.purpose!=='Venda')
      return json({error:'Só anúncio de venda pode ser marcado como vendido. Para locação, use Alugado.',code:'status_mismatch'},400);
    if(status==='Alugado'&&original.purpose!=='Locação')
      return json({error:'Só anúncio de locação pode ser marcado como alugado. Para venda, use Vendido.',code:'status_mismatch'},400);
    if(status==='Disponível'){
      const faltando=propertyPublishable(original);
      if(faltando.length)
        return json({error:'Complete antes de publicar: '+faltando.join(', ')+'.',code:'property_invalid',fields:faltando},400);
    }
    await env.DB.prepare('UPDATE properties SET status=? WHERE id=?').bind(status,id).run();
    await auditCrud(env,user,'status:'+status,id);
    return json({ok:true,id,status,previous_status:original.status});
  }

  if(!parts[2]&&req.method==='DELETE'){
    if(user.role==='secretaria'&&!(user.permissions&&user.permissions.excluir_registros==='editar'))
      return json({error:'Secretário não exclui anúncio. Pause o anúncio ou peça ao administrador ou corretor dono.',code:'forbidden_secretario'},403);
    if(original.status==='Excluído')return json({ok:true,id,status:'Excluído',already_deleted:true});
    await env.DB.prepare("UPDATE properties SET prev_status=status,status='Excluído',deleted_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
    await auditCrud(env,user,'delete',id);
    return json({ok:true,id,status:'Excluído',previous_status:original.status,undo_url:'/properties/'+id+'/restore',
      message:'Anúncio excluído e fora da vitrine. Dá para desfazer.'});
  }

  if(parts[2]==='restore'&&req.method==='POST'){
    if(user.role==='secretaria'&&!(user.permissions&&user.permissions.excluir_registros==='editar'))
      return json({error:'Secretário não restaura anúncio excluído. Peça ao administrador ou corretor dono.',code:'forbidden_secretario'},403);
    if(original.status!=='Excluído')
      return json({error:'Este anúncio não está excluído.',code:'not_deleted'},400);
    const back=PROPERTY_STATUSES.includes(original.prev_status)?original.prev_status:'Pausado';
    await env.DB.prepare('UPDATE properties SET status=?,prev_status=NULL,deleted_at=NULL WHERE id=?').bind(back,id).run();
    await auditCrud(env,user,'restore',id);
    return json({ok:true,id,status:back});
  }
  return null;
}

async function handle(req,env){

 if(req.method==='OPTIONS') return new Response(null,{headers:cors});
 const url=new URL(req.url), parts=url.pathname.split('/').filter(Boolean);
 if(parts[0]==='health') return json({ok:true,service:'imovia-api'});
 if(parts[0]==='public'&&parts[1]==='icons')return pwaIconRoute(req,parts);
 if(['contracts','invoices','transfers','contract-charges','collection-rules','collection-events','inspections','inspection-photos'].includes(parts[0])){const r=await p1Route(req.clone(),env,parts,url); if(r) return r; const r2=await rentalsRoute(req,env,parts,url); if(r2) return r2;}
 if(parts[0]==='public'&&(parts[1]==='seo'||parts[1]==='sitemap.xml'||parts[1]==='robots.txt'))return publicSeoRoute(req,env,parts,url);
 if(parts[0]==='public'&&parts[1]==='owner-leads'&&req.method==='POST')return ownerLeadRoute(req,env);
 if(parts[0]==='public'&&parts[1]==='valuation'&&req.method==='POST')return valuationRoute(req,env);
 if(parts[0]==='public'&&parts[1]==='tenant-applications'&&req.method==='POST')return tenantApplicationPublicRoute(req,env,parts);
 if(parts[0]==='public'&&parts[1]==='properties'&&parts[2])return publicPropertyRoute(req,env,parts,url);
 if(parts[0]==='public'&&parts[1]==='properties'){
   const {results}=await env.DB.prepare(`SELECT p.*,(SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,a.name agent,a.creci agent_creci,a.whatsapp agent_whatsapp,p.agent_id,(SELECT '/agents/'||a.id||'/photo?v='||COALESCE(strftime('%s',ap.updated_at),'0') FROM agent_photos ap WHERE ap.agent_id=a.id) agent_photo_url FROM properties p JOIN agents a ON a.id=p.agent_id WHERE p.status='Disponível' AND p.authorized=1 ORDER BY p.id DESC`).all();
   for(const r of results){publicPropertyRow(r);enrichPublic(r);}
   return json(results);
 }


 // Pareamento do atalho do iPhone: o atalho guarda dados separado do
 // Safari, entao o login do Google termina fora dele. O atalho cria um
 // par com segredo proprio, a pessoa entra com Google fora, e o atalho
 // busca a sessao pronta provando o segredo. Uso unico, 5 minutos.
 async function ensurePairTable(env){await env.DB.prepare(`CREATE TABLE IF NOT EXISTS login_pairs (id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, user_id INTEGER, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();}
 if(parts[0]==='auth'&&parts[1]==='pair'&&parts[2]==='start'&&req.method==='POST'){
   await ensurePairTable(env);
   const pairId=newToken();const pairSecret=newToken();
   const expires=new Date(Date.now()+5*60*1000).toISOString();
   await env.DB.prepare('INSERT INTO login_pairs (id,secret_hash,expires_at) VALUES (?,?,?)').bind(pairId,await sha256(pairSecret),expires).run();
   return json({ok:true,pair_id:pairId,pair_secret:pairSecret,expires_at:expires});
 }
 if(parts[0]==='auth'&&parts[1]==='pair'&&parts[2]==='poll'&&req.method==='POST'){
   await ensurePairTable(env);
   const {pair_id,pair_secret}=await req.json().catch(()=>({}));
   if(!pair_id||!pair_secret)return json({error:'pair required'},400);
   const row=await env.DB.prepare('SELECT * FROM login_pairs WHERE id=?').bind(pair_id).first();
   if(!row||row.secret_hash!==await sha256(pair_secret))return json({error:'pair invalid',code:'pair_invalid'},401);
   if(row.used_at||new Date(row.expires_at)<=new Date())return json({error:'pair expired',code:'pair_expired'},410);
   if(!row.user_id)return json({ok:true,pending:true},202);
   await ensureAuthColumns(env);
   const user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,(password_hash IS NOT NULL) has_password FROM users WHERE id=?').bind(row.user_id).first();
   if(!user||user.disabled_at)return json({error:'pair invalid',code:'pair_invalid'},401);
   await env.DB.prepare('UPDATE login_pairs SET used_at=CURRENT_TIMESTAMP WHERE id=? AND used_at IS NULL').bind(pair_id).run();
   return json(await issueSession(env,user));
 }
 if(parts[0]==='auth'&&parts[1]==='password'&&req.method==='POST'){
   await ensureAuthColumns(env);
   const body=await req.json().catch(()=>({}));
   const email=normalizeEmail(body.email);
   const password=String(body.password||'');
   if(!validEmail(email)||!password)return json({error:'E-mail ou senha incorretos. Confira e tente de novo.',code:'invalid_credentials'},401);
   const user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,password_hash,password_salt,password_iterations FROM users WHERE lower(email)=?').bind(email).first();
   if(!user||!user.password_hash){
     await pbkdf2(password,new Uint8Array(16),PASSWORD_ITERATIONS);
     return json({error:'E-mail ou senha incorretos. Confira e tente de novo.',code:'invalid_credentials'},401);
   }
   if(!(await verifyPassword(password,user)))
     return json({error:'E-mail ou senha incorretos. Confira e tente de novo.',code:'invalid_credentials'},401);
   if(user.disabled_at)
     return json({error:'Seu acesso foi desativado pelo administrador. Fale com ele para reativar.',code:'user_disabled'},403);
   await env.DB.prepare('UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?').bind(user.id).run().catch(()=>{});
   if(body.pair_id){try{await ensurePairTable(env);await env.DB.prepare('UPDATE login_pairs SET user_id=? WHERE id=? AND used_at IS NULL AND expires_at>?').bind(user.id,body.pair_id,new Date().toISOString()).run();}catch(e){}}
   return json(await issueSession(env,user));
 }
 if(parts[0]==='auth'&&parts[1]==='google'&&req.method==='POST'){
   const {credential,pair_id}=await req.json().catch(()=>({}));
   if(!credential) return json({error:'credential required'},400);
   const r=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential));
   if(!r.ok) return json({error:'invalid token'},401);
   const p=await r.json();
   if(p.aud!=='813195938308-5s37v5mplhd2cr8f1lpqf1rvkr6ot4to.apps.googleusercontent.com') return json({error:'wrong audience'},401);
   if(!(p.email_verified===true||p.email_verified==='true'))return json({error:'E-mail do Google ainda não verificado.',code:'email_unverified'},401);
   await ensureAuthColumns(env);
   const email=normalizeEmail(p.email);
   // Mesmo e-mail verificado do cadastro por senha: vincula o Google a
   // mesma pessoa, mantendo papel, permissoes e senha. Sem duplicar.
   let user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,(password_hash IS NOT NULL) has_password FROM users WHERE google_sub=?').bind(p.sub).first();
   if(!user)user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,(password_hash IS NOT NULL) has_password FROM users WHERE lower(email)=?').bind(email).first();
   if(user){
     if(user.disabled_at)return json({error:'Seu acesso foi desativado pelo administrador. Fale com ele para reativar.',code:'user_disabled'},403);
     await env.DB.prepare('UPDATE users SET google_sub=?,email=?,name=COALESCE(name,?),picture=COALESCE(?,picture),last_login_at=CURRENT_TIMESTAMP WHERE id=?')
       .bind(p.sub,email,p.name||null,p.picture||null,user.id).run();
     user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,(password_hash IS NOT NULL) has_password FROM users WHERE id=?').bind(user.id).first();
   }else{
     await env.DB.prepare(`INSERT INTO users (google_sub,email,name,picture,role,last_login_at) VALUES (?,?,?,?,'cliente',CURRENT_TIMESTAMP)`).bind(p.sub,email,p.name||null,p.picture||null).run();
     user=await env.DB.prepare('SELECT id,email,name,picture,role,agent_id,phone,disabled_at,google_sub,(password_hash IS NOT NULL) has_password FROM users WHERE google_sub=?').bind(p.sub).first();
   }
   if(pair_id){try{await ensurePairTable(env);await env.DB.prepare('UPDATE login_pairs SET user_id=? WHERE id=? AND used_at IS NULL AND expires_at>?').bind(user.id,pair_id,new Date().toISOString()).run();}catch(e){}}
   return json(await issueSession(env,user));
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

// Caixa de mensagens e leads unificada: site Imobri e Facebook
// Marketplace na mesma lista, sempre com o imovel ou o assunto na frente.
// Administrador e Secretario veem e respondem todas as conversas, de
// todos os imoveis cadastrados, sem filtro por corretor dono. Corretor
// ve as dos proprios imoveis. Cliente, pendente e financeiro nao entram.
// Resposta do Facebook fica pendente_envio para a ponte Muse enviar ao
// Messenger e confirmar aqui. Nada confirma visita, preco ou negociacao
// automaticamente: quem escreve e a pessoa da equipe.
const MENSAGEM_STAGES=['novo','em_atendimento','visita_solicitada','encerrado'];
let mensagensReady=false;
async function ensureMensagens(env){
  await ensureMarketplace(env);
  if(mensagensReady)return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL, source_key TEXT NOT NULL UNIQUE, kind TEXT,
    property_id INTEGER, agent_id INTEGER,
    client_name TEXT, client_phone TEXT, client_email TEXT,
    fb_id TEXT, fb_url TEXT,
    stage TEXT NOT NULL DEFAULT 'novo', detail_json TEXT,
    last_message_at TEXT, last_message_preview TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL, direction TEXT NOT NULL,
    body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'recebida',
    author_user_id INTEGER, author_name TEXT,
    external_id TEXT UNIQUE, read_at TEXT, sent_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
  for(const sql of [
    'CREATE INDEX IF NOT EXISTS idx_conversations_property ON conversations(property_id)',
    'CREATE INDEX IF NOT EXISTS idx_conversations_stage ON conversations(stage,last_message_at)',
    'CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at,id)',
    'CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status)']){
    try{await env.DB.prepare(sql).run();}catch(e){}
  }
  mensagensReady=true;
}
function stageFromStatus(status){
  const s=String(status||'').toLowerCase();
  if(['solicitada','confirmada','remarcada','visita_agendada','visita_solicitada'].includes(s))return 'visita_solicitada';
  if(['cancelada','cancelado','descartado','descartada','encerrado','encerrada','recusada'].includes(s))return 'encerrado';
  if(['contatado','contatada','proposta_enviada','em_atendimento','captado','aceita','em análise','em analise'].includes(s))return 'em_atendimento';
  return 'novo';
}
async function upsertConversation(env,data,messages){
  await env.DB.prepare(`INSERT OR IGNORE INTO conversations
    (source,source_key,kind,property_id,agent_id,client_name,client_phone,client_email,fb_id,fb_url,stage,detail_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(data.source,data.source_key,data.kind||null,data.property_id||null,data.agent_id||null,
      data.client_name||null,data.client_phone||null,data.client_email||null,
      data.fb_id||null,data.fb_url||null,data.stage||'novo',
      data.detail?JSON.stringify(data.detail):null).run();
  const conv=await env.DB.prepare('SELECT id FROM conversations WHERE source_key=?').bind(data.source_key).first();
  if(!conv)return null;
  await env.DB.prepare(`UPDATE conversations SET
    property_id=COALESCE(property_id,?),agent_id=COALESCE(agent_id,?),
    client_name=COALESCE(NULLIF(client_name,''),?),client_phone=COALESCE(NULLIF(client_phone,''),?),
    client_email=COALESCE(NULLIF(client_email,''),?),fb_id=COALESCE(NULLIF(fb_id,''),?),
    fb_url=COALESCE(NULLIF(fb_url,''),?),detail_json=COALESCE(?,detail_json),
    updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .bind(data.property_id||null,data.agent_id||null,data.client_name||null,data.client_phone||null,
      data.client_email||null,data.fb_id||null,data.fb_url||null,
      data.detail?JSON.stringify(data.detail):null,conv.id).run();
  for(const m of messages||[]){
    await env.DB.prepare(`INSERT OR IGNORE INTO messages
      (conversation_id,direction,body,status,author_user_id,author_name,external_id,created_at)
      VALUES (?,?,?,?,?,?,?,COALESCE(?,CURRENT_TIMESTAMP))`)
      .bind(conv.id,m.direction||'entrada',String(m.body||'').slice(0,4000),m.status||'recebida',
        m.author_user_id||null,m.author_name||null,m.external_id||null,m.created_at||null).run();
  }
  await env.DB.prepare(`UPDATE conversations SET
    last_message_at=(SELECT MAX(created_at) FROM messages WHERE conversation_id=?),
    last_message_preview=(SELECT body FROM messages WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 1),
    updated_at=CURRENT_TIMESTAMP WHERE id=?`).bind(conv.id,conv.id,conv.id).run();
  return conv.id;
}
const normKey=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
async function syncMensagens(env){
  await ensureMensagens(env);
  const rows=async(sql)=>{try{return (await env.DB.prepare(sql).all()).results;}catch(e){return[];}};
  // Avaliacoes: pedido repetido da mesma pessoa, mesmo imovel e mesmo
  // dia entra na mesma conversa, com cada registro real citado.
  const valuations=await rows('SELECT * FROM property_valuations ORDER BY id ASC LIMIT 500');
  const valGroups=new Map();
  for(const v of valuations){
    const key='valuation:'+[v.phone,String(v.created_at||'').slice(0,10),normKey(v.purpose),normKey(v.type),
      normKey(v.city),normKey(v.district),v.area||'',v.beds??'',v.baths??'',v.parking??''].join(':');
    if(!valGroups.has(key))valGroups.set(key,[]);
    valGroups.get(key).push(v);
  }
  for(const [key,group] of valGroups){
    const v=group[group.length-1];
    const faixa=(v.estimate_low&&v.estimate_high)?(' Faixa estimada inicial: '+moneyBR(v.estimate_low)+' a '+moneyBR(v.estimate_high)+'.'):' Ainda sem faixa suficiente, aguarda analise do corretor.';
    await upsertConversation(env,{
      source:'site',source_key:key,kind:'avaliacao',agent_id:null,
      client_name:v.name,client_phone:v.phone,stage:stageFromStatus(v.status),
      detail:{kind:'avaliacao',records:group.map(x=>x.id),purpose:v.purpose,type:v.type,city:v.city,district:v.district,
        area:v.area,beds:v.beds,baths:v.baths,parking:v.parking,padrao:v.padrao,estado:v.estado,
        furnished:v.furnished,notes:v.notes||null,estimate_low:v.estimate_low,estimate_central:v.estimate_central,
        estimate_high:v.estimate_high,confidence:v.confidence,status:v.status}
    },group.map((x,i)=>({
      external_id:'valuation:'+x.id,created_at:x.created_at,
      body:(i===0?'Pediu avaliacao gratuita pelo site.':'Pedido repetido registrado no site, registro #'+x.id+', agrupado nesta conversa para nao duplicar o atendimento.')
        +' Imovel avaliado: '+(x.type||'Imovel')+' para '+String(x.purpose||'').toLowerCase()+' em '+(x.district||'')+', '+(x.city||'')
        +(x.area?' · '+x.area+' m2':'')+(x.beds!=null?' · '+x.beds+' quartos':'')+'.'+faixa
        +(x.notes?' Observacoes: '+x.notes:'')
    })));
  }
  // Proprietarios do anuncie gratis.
  const ownerLeads=await rows('SELECT * FROM owner_leads ORDER BY id ASC LIMIT 500');
  const ownerLeadIds=new Set(ownerLeads.map(o=>Number(o.lead_id)).filter(Boolean));
  for(const o of ownerLeads){
    await upsertConversation(env,{
      source:'site',source_key:'owner_lead:'+o.id,kind:'proprietario',agent_id:o.agent_id||null,
      client_name:o.name,client_phone:o.phone,stage:stageFromStatus(o.status),
      detail:{kind:'proprietario',records:[o.id],purpose:o.purpose,type:o.property_type,city:o.city,district:o.district,
        desired_price:o.desired_price,preferred_contact:o.preferred_contact,origin:o.origin,status:o.status}
    },[{external_id:'owner_lead:'+o.id,created_at:o.created_at,
      body:'Quer anunciar imovel pelo site, pagina anuncie gratis. Imovel do cliente: '+(o.property_type||'Imovel')
        +' para '+String(o.purpose||'').toLowerCase()+' em '+(o.district||'')+', '+(o.city||'')
        +(o.desired_price?' · preco pretendido '+moneyBR(o.desired_price):' · preco nao informado')
        +(o.preferred_contact?' · melhor contato: '+o.preferred_contact:'')+'.'}]);
  }
  // Leads da ficha: visita, contato e proposta. O registro resumido do
  // proprietario e do Marketplace nao duplica a conversa detalhada.
  const leads=await rows('SELECT l.*,u.name user_name,u.email user_email,u.phone user_phone FROM leads l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id ASC LIMIT 500');
  const leadIds=new Set(leads.map(l=>Number(l.id)));
  for(const l of leads){
    if(ownerLeadIds.has(Number(l.id)))continue;
    if(l.channel==='facebook_marketplace')continue;
    const visita=l.channel==='agendar_visita';
    const proposta=l.channel==='proposta';
    await upsertConversation(env,{
      source:'site',source_key:'lead:'+l.id,kind:visita?'visita':(proposta?'proposta':'contato'),
      property_id:l.property_id||null,agent_id:l.agent_id||null,
      client_name:l.name||l.user_name||null,client_phone:l.phone||l.user_phone||null,
      client_email:l.user_email||null,stage:stageFromStatus(l.status),
      detail:{kind:visita?'visita':(proposta?'proposta':'contato'),records:[l.id],channel:l.channel,
        origin:l.origin||null,preferred_when:l.preferred_when||null,status:l.status||null}
    },[{external_id:'lead:'+l.id,created_at:l.created_at||null,
      body:(visita?'Solicitou visita pelo site.':(proposta?'Enviou proposta pelo site.':'Lead de contato pelo site.'))
        +(l.preferred_when?' Preferencia informada: '+l.preferred_when+'.':'')
        +(l.origin?' Origem: '+l.origin+'.':'')}]);
  }
  // Visitas da area do cliente sem lead vinculado.
  const visits=await rows('SELECT v.*,u.name user_name,u.email user_email FROM client_visits v LEFT JOIN users u ON u.id=v.user_id ORDER BY v.id ASC LIMIT 500');
  for(const v of visits){
    if(v.lead_id&&leadIds.has(Number(v.lead_id)))continue;
    await upsertConversation(env,{
      source:'site',source_key:'visit:'+v.id,kind:'visita',property_id:v.property_id||null,agent_id:v.agent_id||null,
      client_name:v.name||v.user_name||null,client_phone:v.phone||null,client_email:v.user_email||null,
      stage:stageFromStatus(v.status),
      detail:{kind:'visita',records:[v.id],preferred_when:v.preferred_when||null,status:v.status||null}
    },[{external_id:'visit:'+v.id,created_at:v.created_at||null,
      body:'Solicitou visita pela area do cliente.'+(v.preferred_when?' Preferencia informada: '+v.preferred_when+'.':'')}]);
  }
  // Contato aberto pelo WhatsApp a partir da ficha.
  const clientConvs=await rows('SELECT c.*,u.name user_name,u.email user_email,u.phone user_phone FROM client_conversations c LEFT JOIN users u ON u.id=c.user_id ORDER BY c.id ASC LIMIT 500');
  for(const c of clientConvs){
    await upsertConversation(env,{
      source:'site',source_key:'client_conversation:'+c.id,kind:'contato',property_id:c.property_id||null,
      agent_id:c.agent_id||null,client_name:c.user_name||null,client_phone:c.user_phone||null,
      client_email:c.user_email||null,stage:'novo',
      detail:{kind:'contato',records:[c.id],channel:c.channel||'whatsapp'}
    },[{external_id:'client_conversation:'+c.id,created_at:c.created_at||null,
      body:'Abriu contato pelo WhatsApp a partir do imovel no site.'}]);
  }
  // Facebook Marketplace: mesma conversa por thread quando a ponte
  // informa a thread, senao uma conversa por mensagem registrada.
  const fbLeads=await rows('SELECT ml.*,lst.fb_id listing_fb_id,lst.url listing_url FROM marketplace_leads ml LEFT JOIN marketplace_listings lst ON lst.property_id=ml.property_id ORDER BY ml.id ASC LIMIT 500');
  const fbGroups=new Map();
  for(const m of fbLeads){
    const key=m.fb_thread_id?('fb_thread:'+m.fb_thread_id):('marketplace_lead:'+m.id);
    if(!fbGroups.has(key))fbGroups.set(key,[]);
    fbGroups.get(key).push(m);
  }
  for(const [key,group] of fbGroups){
    const m=group[group.length-1];
    await upsertConversation(env,{
      source:'facebook',source_key:key,kind:'marketplace',property_id:m.property_id||null,
      agent_id:m.agent_id||null,client_name:m.name||null,client_phone:m.phone||null,
      fb_id:m.listing_fb_id||null,fb_url:m.listing_url||null,stage:'novo',
      detail:{kind:'marketplace',records:group.map(x=>x.id),fb_thread_id:m.fb_thread_id||null}
    },group.map(x=>({external_id:'marketplace_lead:'+x.id,created_at:x.created_at,
      body:String(x.message||'Mensagem do Facebook Marketplace sem texto registrado.')})));
  }
}
function mensagensScope(user){
  // Secretario e administrador: todos os imoveis, sem filtro.
  if(user.role==='administrador'||user.role==='secretaria')return {where:'',args:[]};
  return {where:'WHERE (c.agent_id=? OR p.agent_id=?)',args:[user.agent_id,user.agent_id]};
}
async function fetchConversations(env,user){
  const scope=mensagensScope(user);
  const stmt=env.DB.prepare(`SELECT c.*,
    p.title property_title,p.price property_price,p.purpose property_purpose,p.type property_type,
    p.city property_city,p.district property_district,p.uf property_uf,p.status property_status,
    p.agent_id property_agent_id,p.beds property_beds,p.baths property_baths,p.area property_area,
    (SELECT url FROM property_photos ph WHERE ph.property_id=p.id ORDER BY ph.is_cover DESC,ph.sort,ph.id LIMIT 1) cover_photo,
    a.name agent_name,a.creci agent_creci,
    lst.fb_id listing_fb_id,lst.url listing_url,lst.status listing_status,
    (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.direction='entrada' AND m.read_at IS NULL) unread_count,
    (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.status='pendente_envio') pending_count
    FROM conversations c
    LEFT JOIN properties p ON p.id=c.property_id
    LEFT JOIN agents a ON a.id=COALESCE(c.agent_id,p.agent_id)
    LEFT JOIN marketplace_listings lst ON lst.property_id=c.property_id
    ${scope.where}
    ORDER BY COALESCE(c.last_message_at,c.created_at) DESC,c.id DESC LIMIT 300`);
  const {results}=scope.args.length?await stmt.bind(...scope.args).all():await stmt.all();
  return results.map(presentConversation);
}
function presentConversation(c){
  let detail={};
  try{detail=JSON.parse(c.detail_json||'{}');}catch(e){}
  const property=c.property_id?{
    id:c.property_id,title:c.property_title||('Imovel #'+c.property_id),price:c.property_price,
    purpose:c.property_purpose,type:c.property_type,city:c.property_city,district:c.property_district,
    uf:c.property_uf,status:c.property_status,beds:c.property_beds,baths:c.property_baths,area:c.property_area,
    cover_photo:c.cover_photo||null,
    url:c.property_title?SITE_ORIGIN+propertyPath({id:c.property_id,type:c.property_type,purpose:c.property_purpose,district:c.property_district,city:c.property_city,uf:c.property_uf}):null,
    path:c.property_title?propertyPath({id:c.property_id,type:c.property_type,purpose:c.property_purpose,district:c.property_district,city:c.property_city,uf:c.property_uf}):null
  }:null;
  const fbId=c.fb_id||c.listing_fb_id||null;
  const fbUrl=c.fb_url||c.listing_url||(fbId?'https://www.facebook.com/marketplace/item/'+fbId+'/':null);
  const subject=property?null:{
    title:detail.type?((detail.type)+' para '+String(detail.purpose||'').toLowerCase()):'Imovel do cliente',
    price:detail.desired_price||detail.estimate_central||null,
    estimate_low:detail.estimate_low||null,estimate_high:detail.estimate_high||null,
    city:detail.city||null,district:detail.district||null,type:detail.type||null,purpose:detail.purpose||null,
    area:detail.area||null,beds:detail.beds??null,baths:detail.baths??null,parking:detail.parking??null,
    cover_photo:null,url:null
  };
  return {
    id:c.id,source:c.source,source_key:c.source_key,kind:c.kind,stage:c.stage,
    client:{name:c.client_name||'Cliente sem nome registrado',phone:c.client_phone||null,email:c.client_email||null},
    agent_id:c.agent_id||c.property_agent_id||null,agent_name:c.agent_name||null,agent_creci:c.agent_creci||null,
    property,subject,detail,fb_id:fbId,fb_url:fbUrl,listing_status:c.listing_status||null,
    unread_count:Number(c.unread_count||0),pending_count:Number(c.pending_count||0),
    last_message_at:c.last_message_at||c.created_at,last_message_preview:c.last_message_preview||'',
    created_at:c.created_at,updated_at:c.updated_at
  };
}
function canAccessConversation(user,conv){
  if(user.role==='administrador'||user.role==='secretaria')return true;
  if(user.role==='corretor')return Number(conv.agent_id)===Number(user.agent_id);
  return false;
}
async function mensagensRoute(req,env,parts,user,url){
  if(!['administrador','corretor','secretaria'].includes(user.role))
    return json({error:'Mensagens e leads sao da equipe liberada. Cliente e financeiro nao acessam.',code:'forbidden'},403);
  await syncMensagens(env);
  if(req.method==='GET'&&!parts[1]){
    let list=await fetchConversations(env,user);
    const source=url.searchParams.get('source'),stage=url.searchParams.get('stage'),q=normKey(url.searchParams.get('q')||'');
    if(source)list=list.filter(c=>c.source===source);
    if(stage)list=list.filter(c=>c.stage===stage);
    if(q)list=list.filter(c=>normKey([c.client.name,c.client.phone,c.property&&c.property.title,c.subject&&c.subject.title,c.last_message_preview].join(' ')).includes(q));
    const unread=list.reduce((s,c)=>s+c.unread_count,0);
    const pending=list.reduce((s,c)=>s+c.pending_count,0);
    return json({conversations:list,badge:{unread,pending,total:unread+pending},
      scope:user.role==='corretor'?'proprios_imoveis':'todos_os_imoveis'});
  }
  if(req.method==='GET'&&parts[1]==='badge'){
    const list=await fetchConversations(env,user);
    const unread=list.reduce((s,c)=>s+c.unread_count,0);
    const pending=list.reduce((s,c)=>s+c.pending_count,0);
    return json({unread,pending,total:unread+pending});
  }
  if(req.method==='GET'&&parts[1]==='pendentes'){
    const scope=mensagensScope(user);
    const stmt=env.DB.prepare(`SELECT m.*,c.source,c.client_name,c.client_phone,c.property_id,c.fb_id,c.fb_url,
      p.title property_title,lst.fb_id listing_fb_id,lst.url listing_url
      FROM messages m JOIN conversations c ON c.id=m.conversation_id
      LEFT JOIN properties p ON p.id=c.property_id
      LEFT JOIN marketplace_listings lst ON lst.property_id=c.property_id
      WHERE m.status='pendente_envio' ${scope.where?'AND (c.agent_id=? OR p.agent_id=?)':''}
      ORDER BY m.id ASC LIMIT 200`);
    const {results}=scope.args.length?await stmt.bind(...scope.args).all():await stmt.all();
    return json({pending:results.map(m=>({...m,fb_id:m.fb_id||m.listing_fb_id||null,
      fb_url:m.fb_url||m.listing_url||((m.fb_id||m.listing_fb_id)?'https://www.facebook.com/marketplace/item/'+(m.fb_id||m.listing_fb_id)+'/':null)}))});
  }
  if(req.method==='POST'&&parts[1]==='facebook'){
    const body=await req.json().catch(()=>({}));
    const pid=Number(body.property_id);
    const message=String(body.message||'').trim().slice(0,2000);
    if(!pid||!message)return json({error:'Informe o imovel e o texto da mensagem do Marketplace.',code:'facebook_lead_invalid'},400);
    const prop=await env.DB.prepare('SELECT id,agent_id FROM properties WHERE id=?').bind(pid).first();
    if(!prop)return json({error:'Imovel nao encontrado.',code:'not_found'},404);
    if(user.role==='corretor'&&Number(prop.agent_id)!==Number(user.agent_id))
      return json({error:'Este imovel pertence a outro corretor.',code:'forbidden_owner'},403);
    if(body.external_id){
      const dup=await env.DB.prepare('SELECT id FROM marketplace_leads WHERE external_id=?').bind(String(body.external_id)).first().catch(()=>null);
      if(dup)return json({ok:true,duplicate:true,lead_id:dup.id});
    }
    const r=await env.DB.prepare('INSERT INTO marketplace_leads(property_id,agent_id,name,message,fb_thread_id,external_id,phone) VALUES (?,?,?,?,?,?,?)')
      .bind(pid,prop.agent_id,String(body.name||'').slice(0,120),message,
        body.fb_thread_id?String(body.fb_thread_id).slice(0,160):null,
        body.external_id?String(body.external_id).slice(0,200):null,
        String(body.phone||'').replace(/\D/g,'').slice(0,15)||null).run();
    await syncMensagens(env);
    const key=body.fb_thread_id?('fb_thread:'+body.fb_thread_id):('marketplace_lead:'+r.meta.last_row_id);
    const conv=await env.DB.prepare('SELECT id FROM conversations WHERE source_key=?').bind(key).first();
    return json({ok:true,lead_id:r.meta.last_row_id,conversation_id:conv?conv.id:null},201);
  }
  if(req.method==='POST'&&parts[1]==='mensagem'&&parts[2]&&parts[3]==='confirmar-envio'){
    if(user.role==='secretaria'&&!(user.permissions&&user.permissions.administracao_geral==='editar'))
      return json({error:'Envio ao Messenger e confirmado pela ponte do administrador ou corretor dono.',code:'forbidden'},403);
    const msg=await env.DB.prepare('SELECT m.*,c.agent_id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=?').bind(Number(parts[2])).first();
    if(!msg)return json({error:'Mensagem nao encontrada.',code:'not_found'},404);
    if(user.role==='corretor'&&Number(msg.agent_id)!==Number(user.agent_id))
      return json({error:'Esta conversa pertence a outro corretor.',code:'forbidden_owner'},403);
    await env.DB.prepare("UPDATE messages SET status='enviada',sent_at=CURRENT_TIMESTAMP WHERE id=? AND status='pendente_envio'").bind(msg.id).run();
    return json({ok:true,message_id:msg.id,status:'enviada'});
  }
  const id=Number(parts[1]);
  if(!id)return json({error:'Conversa nao encontrada.',code:'not_found'},404);
  const all=await fetchConversations(env,user);
  const conv=all.find(c=>Number(c.id)===id);
  if(!conv||!canAccessConversation(user,conv))
    return json({error:'Conversa nao encontrada ou fora do seu acesso.',code:'not_found'},404);
  if(req.method==='GET'&&!parts[2]){
    const {results}=await env.DB.prepare('SELECT id,conversation_id,direction,body,status,author_user_id,author_name,read_at,sent_at,created_at FROM messages WHERE conversation_id=? ORDER BY created_at ASC,id ASC LIMIT 500').bind(id).all();
    return json({conversation:conv,messages:results});
  }
  if(req.method==='POST'&&parts[2]==='read'){
    await env.DB.prepare("UPDATE messages SET read_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND direction='entrada' AND read_at IS NULL").bind(id).run();
    return json({ok:true,conversation_id:id,unread_count:0});
  }
  if(req.method==='POST'&&parts[2]==='reply'){
    const body=await req.json().catch(()=>({}));
    const text=String(body.body||body.message||'').trim().slice(0,2000);
    if(!text)return json({error:'Escreva a resposta antes de registrar.',code:'message_required'},400);
    const status=conv.source==='facebook'?'pendente_envio':'registrada';
    const r=await env.DB.prepare('INSERT INTO messages(conversation_id,direction,body,status,author_user_id,author_name,read_at) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)')
      .bind(id,'saida',text,status,user.id,user.name||user.email).run();
    await env.DB.prepare(`UPDATE conversations SET
      stage=CASE WHEN stage='novo' THEN 'em_atendimento' ELSE stage END,
      last_message_at=CURRENT_TIMESTAMP,last_message_preview=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
      .bind(text.slice(0,300),id).run();
    const phone=String(conv.client.phone||'').replace(/\D/g,'');
    const phoneIntl=phone?(phone.startsWith('55')?phone:'55'+phone):null;
    return json({ok:true,message:{id:r.meta.last_row_id,conversation_id:id,direction:'saida',body:text,status,
      author_name:user.name||user.email,created_at:new Date().toISOString()},
      contact:{whatsapp_url:phoneIntl?('https://wa.me/'+phoneIntl+'?text='+encodeURIComponent(text)):null,
        tel_url:phone?('tel:+'+phoneIntl):null},
      note:conv.source==='facebook'
        ?'Resposta registrada como pendente de envio. A ponte Muse envia ao Messenger e confirma aqui, nao e tempo real oficial do Facebook.'
        :'Resposta registrada na conversa. Para falar com o cliente agora, use WhatsApp ou telefone quando houver.'},201);
  }
  if((req.method==='PUT'||req.method==='POST')&&parts[2]==='stage'){
    const body=await req.json().catch(()=>({}));
    if(!MENSAGEM_STAGES.includes(body.stage))return json({error:'Escolha novo, em atendimento, visita solicitada ou encerrado.',code:'stage_invalid'},400);
    await env.DB.prepare('UPDATE conversations SET stage=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(body.stage,id).run();
    return json({ok:true,conversation_id:id,stage:body.stage});
  }
  if(req.method==='DELETE'&&!parts[2]){
    if(user.role==='secretaria'&&!(user.permissions&&user.permissions.excluir_registros==='editar'))
      return json({error:'Secretário não exclui conversa. Encerre a conversa ou peça ao administrador.',code:'forbidden_secretario'},403);
    await env.DB.prepare('DELETE FROM messages WHERE conversation_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM conversations WHERE id=?').bind(id).run();
    return json({ok:true,deleted:id});
  }
  return json({error:'not found'},404);
}

// Facebook Marketplace: fila aprovada pelo dono. Site nao chama conector;
// Muse executa na conta conectada com cartao por anuncio e confirma aqui.
// Anuncios reais ja publicados no Facebook Marketplace em 26/12/2026.
// Seed idempotente: so completa o que falta, nunca sobrescreve id, link
// ou estado ja gravados, e so vincula imovel que existe no portal.
const MARKETPLACE_SEED=[
 {property_id:4,fb_id:'1866074877772204',status:'ativo'},
 {property_id:3,fb_id:'1221126840501747',status:'ativo'},
 {property_id:2,fb_id:'1002602619311889',status:'ativo'},
 {property_id:5,fb_id:'1736777321496780',status:'em_revisao'}
];
let marketplaceReady=false;
async function ensureMarketplace(env){
 if(marketplaceReady)return;
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS marketplace_listings(property_id INTEGER PRIMARY KEY,agent_id INTEGER,fb_id TEXT,status TEXT DEFAULT 'nao_publicado',url TEXT,payload_hash TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS marketplace_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,property_id INTEGER,agent_id INTEGER,action TEXT,status TEXT DEFAULT 'pendente',payload TEXT,requested_by INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT)`).run();
 await env.DB.prepare(`CREATE TABLE IF NOT EXISTS marketplace_leads(id INTEGER PRIMARY KEY AUTOINCREMENT,property_id INTEGER,agent_id INTEGER,name TEXT,message TEXT,channel TEXT DEFAULT 'facebook_marketplace',created_at TEXT DEFAULT CURRENT_TIMESTAMP)`).run();
 for(const sql of [
   'ALTER TABLE marketplace_leads ADD COLUMN fb_thread_id TEXT',
   'ALTER TABLE marketplace_leads ADD COLUMN external_id TEXT',
   'ALTER TABLE marketplace_leads ADD COLUMN phone TEXT']){
   try{await env.DB.prepare(sql).run();}catch(e){/* coluna ja existe */}
 }
 try{await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_leads_external ON marketplace_leads(external_id)').run();}catch(e){}
 for(const seed of MARKETPLACE_SEED){
   try{
     await env.DB.prepare(`INSERT INTO marketplace_listings(property_id,agent_id,fb_id,status,url,updated_at)
       SELECT p.id,p.agent_id,?,?,?,CURRENT_TIMESTAMP FROM properties p WHERE p.id=?
       ON CONFLICT(property_id) DO UPDATE SET
         agent_id=COALESCE(marketplace_listings.agent_id,excluded.agent_id),
         fb_id=COALESCE(NULLIF(marketplace_listings.fb_id,''),excluded.fb_id),
         url=COALESCE(NULLIF(marketplace_listings.url,''),excluded.url),
         status=CASE WHEN marketplace_listings.status IS NULL OR marketplace_listings.status IN ('nao_publicado','rascunho','')
           THEN excluded.status ELSE marketplace_listings.status END,
         updated_at=CURRENT_TIMESTAMP`)
       .bind(seed.fb_id,seed.status,'https://www.facebook.com/marketplace/item/'+seed.fb_id+'/',seed.property_id).run();
   }catch(e){/* imovel ainda nao existe neste banco */}
 }
 marketplaceReady=true;
}
async function marketplaceRoute(req,env,parts,user){
 await ensureMarketplace(env);
 if(!['administrador','corretor','secretaria'].includes(user.role))return json({error:'Cliente nao acessa Marketplace do painel.',code:'forbidden'},403);
 if(req.method==='GET'&&!parts[1]){
  const q=user.role==='corretor'?'WHERE agent_id=?':'';
  const st=env.DB.prepare(`SELECT * FROM marketplace_queue ${q} ORDER BY id DESC LIMIT 100`);
  const queue=(user.role==='corretor'?await st.bind(user.agent_id).all():await st.all()).results;
  const listings=(await env.DB.prepare('SELECT * FROM marketplace_listings').all()).results;
  return json({queue,listings});
 }
 const pid=Number(parts[1]); if(!pid)return json({error:'Imovel nao encontrado.'},404);
 const prop=await env.DB.prepare('SELECT * FROM properties WHERE id=?').bind(pid).first();
 if(!prop)return json({error:'Imovel nao encontrado.'},404);
 if(user.role==='corretor'&&Number(prop.agent_id)!==Number(user.agent_id))return json({error:'Este anuncio pertence a outro corretor.',code:'forbidden_owner'},403);
 const body=await req.json().catch(()=>({}));
 if(parts[2]==='queue'&&req.method==='POST'){
  const action=['publicar','atualizar','remover','marcar_vendido','marcar_alugado'].includes(body.action)?body.action:'publicar';
  const pend=await env.DB.prepare("SELECT id FROM marketplace_queue WHERE property_id=? AND status='pendente'").bind(pid).first();
  if(pend)return json({ok:true,duplicado:true,queue_id:pend.id});
  const r=await env.DB.prepare('INSERT INTO marketplace_queue(property_id,agent_id,action,payload,requested_by) VALUES (?,?,?,?,?)')
   .bind(pid,prop.agent_id,action,JSON.stringify(body.package||{}).slice(0,20000),user.id).run();
  await env.DB.prepare("INSERT INTO marketplace_listings(property_id,agent_id,status) VALUES (?,?, 'rascunho') ON CONFLICT(property_id) DO NOTHING").bind(pid,prop.agent_id).run();
  return json({ok:true,queue_id:r.meta.last_row_id,status:'pendente'});
 }
 if(parts[2]==='confirm'&&req.method==='POST'){
  // So dono ou administrador confirma publicacao executada e aprovada.
  if(user.role==='secretaria'&&!(user.permissions&&user.permissions.administracao_geral==='editar'))return json({error:'Secretario prepara. Corretor dono aprova e confirma.',code:'forbidden'},403);
  const status=['rascunho','em_revisao','ativo','vendido','alugado','removido','pausado','erro'].includes(body.status)?body.status:'em_revisao';
  await env.DB.prepare(`INSERT INTO marketplace_listings(property_id,agent_id,fb_id,status,url,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP)
   ON CONFLICT(property_id) DO UPDATE SET fb_id=excluded.fb_id,status=excluded.status,url=excluded.url,updated_at=CURRENT_TIMESTAMP`)
   .bind(pid,prop.agent_id,body.fb_id||null,status,body.url||null).run();
  await env.DB.prepare("UPDATE marketplace_queue SET status='concluida',updated_at=CURRENT_TIMESTAMP WHERE property_id=? AND status='pendente'").bind(pid).run();
  return json({ok:true,status});
 }
 if(parts[2]==='lead'&&req.method==='POST'){
  // Mensagem do Marketplace vira conversa na caixa unificada, ligada ao
  // imovel, sem negociar pelo portal e sem duplicar pela ponte.
  if(body.external_id){
    const dup=await env.DB.prepare('SELECT id FROM marketplace_leads WHERE external_id=?').bind(String(body.external_id)).first().catch(()=>null);
    if(dup)return json({ok:true,duplicate:true,lead_id:dup.id});
  }
  const r=await env.DB.prepare('INSERT INTO marketplace_leads(property_id,agent_id,name,message,fb_thread_id,external_id,phone) VALUES (?,?,?,?,?,?,?)')
   .bind(pid,prop.agent_id,String(body.name||'').slice(0,120),String(body.message||'').slice(0,2000),
     body.fb_thread_id?String(body.fb_thread_id).slice(0,160):null,
     body.external_id?String(body.external_id).slice(0,200):null,
     String(body.phone||'').replace(/\D/g,'').slice(0,15)||null).run();
  await syncMensagens(env);
  const key=body.fb_thread_id?('fb_thread:'+body.fb_thread_id):('marketplace_lead:'+r.meta.last_row_id);
  const conv=await env.DB.prepare('SELECT id FROM conversations WHERE source_key=?').bind(key).first();
  return json({ok:true,lead_id:r.meta.last_row_id,conversation_id:conv?conv.id:null},201);
 }
 return json({error:'not found'},404);
}

export default { async fetch(req,env){
 const url=new URL(req.url), parts=url.pathname.split('/').filter(Boolean);
 if(isPublic(req.method,parts))return handle(req,env);
 let user;
 try{user=await sessionUser(req,env);}catch(e){return json({error:'Nao consegui conferir a sessao agora. Tente de novo.',code:'session_check_unavailable'},503);}
 if(!user||user.session_error)return json({error:'Sessao invalida ou expirada. Entre novamente.',code:(user&&user.session_error)||'session_invalid'},401);
 if(parts[0]==='auth'&&parts[1]==='me'&&req.method==='GET'){const agent=user.agent_id?await env.DB.prepare('SELECT name,creci FROM agents WHERE id=?').bind(user.agent_id).first().catch(()=>null):null;return json({ok:true,expires_at:user.expires_at,user:{id:user.id,email:user.email,name:user.name,picture:user.picture,role:user.role,agent_id:user.agent_id,agent_name:agent?agent.name:null,creci:agent?agent.creci:null,phone:user.phone||null,permissions:await loadPermissions(env,user)}});}
 if(parts[0]==='auth'&&parts[1]==='logout'&&req.method==='POST'){
   await env.DB.prepare('UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=?').bind(user.token_hash).run();
   await audit(env,user,req.method,parts,200);return json({ok:true});
 }
 user.permissions=await loadPermissions(env,user);
 if(CLIENT_ROLES.includes(user.role)){
   if(parts[0]==='client')return clientRoute(req,env,parts,user,url);
   return json({error:'Sua área é a área do cliente. O painel é só para a equipe liberada pelo administrador.',code:'client_role'},403);
 }
 if(parts[0]==='client'&&user.role!=='administrador')return json({error:'Área do cliente é para quem busca imóvel.',code:'forbidden'},403);
 if(parts[0]==='client')return clientRoute(req,env,parts,user,url);
 if(!ROLES.includes(user.role))return json({error:'Acesso aguardando liberacao do administrador.',code:'pending_role'},403);
 if(parts[0]==='contracts'&&(parts[2]==='cancel'||req.method==='DELETE')&&!['administrador','corretor'].includes(user.role)&&!(user.role==='secretaria'&&user.permissions.excluir_registros==='editar'))
   return json({error:'Seu papel nao permite cancelar ou excluir contrato.',code:'forbidden'},403);
 if(user.role==='secretaria'&&secretarioBlocked(req.method,parts,user.permissions))
   return json({error:'Secretário não exclui registros nem acessa financeiro, configurações ou usuários, salvo permissão marcada pelo administrador. Usuários e senhas são só do administrador geral.',code:'forbidden_secretario'},403);
 if(parts[0]==='admin'&&parts[1]==='tenant-applications'&&user.role!=='administrador')return json({error:'Fichas de locatário são somente do administrador.',code:'forbidden_admin'},403);
 if((parts[0]==='admin'||parts[0]==='users')&&user.role!=='administrador'&&!(user.role==='secretaria'&&!secretarioBlocked(req.method,parts,user.permissions)))
   return json({error:'Somente o administrador gerencia usuarios e papeis.',code:'forbidden_admin'},403);
 const operacionalSecretario=user.role==='secretaria'&&parts[0]==='admin'&&((parts[1]==='client-activity'&&req.method==='GET'&&user.permissions.vitrine_imoveis!=='sem_acesso')||(parts[1]==='proposals'&&parts[2]&&req.method==='PUT'&&user.permissions.vitrine_imoveis==='editar')||(['valuations','comparables'].includes(parts[1])&&user.permissions.avaliacoes!=='sem_acesso'&&(req.method==='GET'||user.permissions.avaliacoes==='editar'||(req.method==='DELETE'&&user.permissions.excluir_registros==='editar'))));
 if(!operacionalSecretario&&!moduleAllowed(user.permissions,req.method,parts))return json({error:'Voce nao tem acesso a este modulo ou a esta acao.',code:'forbidden_module'},403);
 if(parts[0]==='owner-leads'&&req.method==='GET'&&!parts[1]){const res=await ownerLeadsList(env,user);await audit(env,user,req.method,parts,200);return res;}
 if(parts[0]==='mensagens'){const r=await mensagensRoute(req,env,parts,user,url);if(req.method!=='GET')await audit(env,user,req.method,parts,r.status);return r;}
 if(parts[0]==='marketplace'){const r=await marketplaceRoute(req,env,parts,user);if(req.method!=='GET')await audit(env,user,req.method,parts,r.status);return r;}
 if(parts[0]==='admin')return adminRoute(req,env,parts,user);
 if(parts[0]==='me'){
   const res=await meRoute(req,env,parts,user,url);
   if(req.method!=='GET')await audit(env,user,req.method,parts,res.status);
   return res;
 }
 if(parts[0]==='agents'&&req.method!=='GET'&&user.role!=='administrador'&&!(user.role==='secretaria'&&user.permissions.administracao_geral==='editar'))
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
 if(parts[0]==='properties'&&parts[1]&&(parts[2]==='clone'||parts[2]==='status'||parts[2]==='restore'||(!parts[2]&&req.method==='DELETE'))){
   const resCrud=await propertyCrudRoute(req,env,parts,user);
   if(resCrud)return resCrud;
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
