(() => {
const cities=[{id:'m',name:'Macaé',uf:'RJ'},{id:'r',name:'Rio das Ostras',uf:'RJ'}];
const districts=[['c','Cavaleiros','m'],['g','Glória','m'],['ce','Centro','r'],['co','Costazul','r']].map(([id,name,cityId])=>({id,name,cityId}));
const person=(name,i)=>({id:String(i+1),name,phone:'',email:''});
const owners=['Ana Martins','Luís Azevedo','Clara Mendes'].map(person);
const tenants=['Marina Costa','Rafael Lima','Camila Rocha'].map(person);
const example=(id,name,type,district,owner,status,purpose,price,img,tenant='',dueDay='')=>({id,name,type,address:'Rua das Palmeiras, '+id+'0',districtId:district,cityId:districts.find(d=>d.id===district).cityId,ownerId:owner,tenantId:tenant,status,purpose,price,dueDay,start:tenant?'2025-01-01':'',end:tenant?'2030-12-31':'',driveFolder:'',driveFile:'',img});
window.demoSeed={cities,districts,owners,tenants,properties:[
example('1','Apartamento Atlântico','Apartamento','c','1','Locado','Locação',2450,'apartamento','1',5),
example('2','Casa Jardim das Acácias','Casa','g','2','Disponível','Venda',680000,'casa'),
example('3','Sala Comercial Horizonte','Sala comercial','ce','3','Locado','Locação',1800,'sala','2',10),
example('4','Casa Vila do Sol','Casa','co','1','Locado','Locação',3200,'residencia','3',15)
]};
})();
