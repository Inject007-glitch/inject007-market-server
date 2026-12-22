const http=require('http'),fs=require('fs'),crypto=require('crypto'),path=require('path');
const PORT=process.env.PORT||10000, ADMIN_USER=process.env.ADMIN_USER||'admin', ADMIN_PASS=process.env.ADMIN_PASS||'2411';
const DB=path.join(__dirname,'data.json');
let db={users:[],products:[],orders:[],sessions:{},adminSessions:{},settings:{commission:5,catCommission:{},maintenance:false,maintenanceMsg:''}};
try{db=Object.assign(db,JSON.parse(fs.readFileSync(DB)))}catch(e){}
if(!db.products.length){const seed=[['سماعات بلوتوث','إلكترونيات',499,799,'🎧','متجر الإلكترونيات'],['ساعة ذكية','إلكترونيات',899,1299,'⌚','Tech Store'],['حذاء رياضي','ملابس',650,950,'👟','متجر الرياضة'],['عطر فاخر','جمال',350,500,'🌸','متجر الجمال'],['حقيبة جلد','ملابس',750,1100,'👜','متجر الأناقة'],['ماكينة قهوة','منزل',1200,1800,'☕','متجر المنزل'],['هاتف ذكي','إلكترونيات',4999,6499,'📱','متجر الموبايلات'],['تلفزيون 55 بوصة','إلكترونيات',14999,19999,'📺','متجر الأجهزة']];
 db.products=seed.map((s,i)=>({id:'p'+(i+1),name:s[0],cat:s[1],price:s[2],originalPrice:s[3],emoji:s[4],storeName:s[5],desc:'عرض خاص من '+s[5],seller:'admin',sellerName:s[5],stock:20,approved:true,created:Date.now()}));save();}
function save(){try{fs.writeFileSync(DB,JSON.stringify(db))}catch(e){}}
function hash(p,s){return crypto.scryptSync(p,s,32).toString('hex')}
function tok(){return crypto.randomBytes(24).toString('hex')}
function send(res,c,o){res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))}
function body(req){return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch(e){r({})}})})}
function auth(req){const t=(req.headers.authorization||'').replace('Bearer ','');const u=db.sessions[t];return db.users.find(x=>x.username===u&&x.enabled!==false)}
function adminAuth(req){const t=(req.headers.authorization||'').replace('Bearer ','');return db.adminSessions[t]}
function pub(u){return{username:u.username,name:u.name,email:u.email,phone:u.phone,role:u.role,commission:u.commission??null,enabled:u.enabled!==false}}
function commissionFor(p){const s=db.users.find(x=>x.username===p.seller);if(s&&s.commission!=null)return s.commission;if(db.settings.catCommission[p.cat]!=null)return db.settings.catCommission[p.cat];return db.settings.commission}
function enrich(p){const orig=p.originalPrice||p.price,pct=commissionFor(p),comm=Math.round(p.price*pct/100);
 return {...p,storeName:p.storeName||p.sellerName||'متجر',originalPrice:orig,discountPct:orig>p.price?Math.round((orig-p.price)*100/orig):0,commissionPct:pct,commissionAmount:comm,finalPrice:p.price+comm}}
const srv=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://x'),p=url.pathname;
 if(p==='/health')return send(res,200,{ok:true});
 if(p==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<h2>صائد العروض — سيرفر السوق شغال</h2>')}
 const b=req.method==='POST'||req.method==='PUT'?await body(req):{};
 if(p==='/api/register'){const name=(b.name||'').trim(),email=(b.email||'').trim().toLowerCase(),phone=(b.phone||'').trim(),pass=b.password||'',role=b.role==='seller'?'seller':'buyer';
  if(!name||pass.length<4)return send(res,400,{ok:false,message:'اكتب الاسم وكلمة سر 4 حروف على الأقل'});
  if(!email&&!phone)return send(res,400,{ok:false,message:'اكتب الجيميل أو رقم التلفون'});
  if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return send(res,400,{ok:false,message:'صيغة الجيميل غلط'});
  if(phone&&!/^\+?[0-9]{8,15}$/.test(phone))return send(res,400,{ok:false,message:'صيغة الرقم غلط'});
  if(db.users.some(u=>(email&&u.email===email)||(phone&&u.phone===phone)))return send(res,409,{ok:false,message:'الحساب موجود قبل كده'});
  const username='u'+Date.now().toString(36),salt=crypto.randomBytes(8).toString('hex');
  const u={username,name,email,phone,role,salt,pass:hash(pass,salt),enabled:true,commission:null,created:Date.now()};db.users.push(u);
  const t=tok();db.sessions[t]=username;save();return send(res,200,{ok:true,token:t,user:pub(u)});}
 if(p==='/api/login'){const id=(b.id||b.username||'').trim().toLowerCase(),u=db.users.find(x=>x.username===id||x.email===id||x.phone===id);
  if(!u||hash(b.password||'',u.salt)!==u.pass)return send(res,401,{ok:false,message:'بيانات الدخول غلط'});
  if(u.enabled===false)return send(res,403,{ok:false,message:'حسابك موقوف، كلم الإدارة'});
  const t=tok();db.sessions[t]=u.username;save();return send(res,200,{ok:true,token:t,user:pub(u)});}
 if(p==='/api/admin/login'){if(b.username!==ADMIN_USER||b.password!==ADMIN_PASS)return send(res,401,{ok:false,message:'بيانات الأدمن غلط'});
  const t=tok();db.adminSessions[t]=true;save();return send(res,200,{ok:true,token:t});}
 if(p.startsWith('/api/admin/')){if(!adminAuth(req))return send(res,401,{ok:false,message:'جلسة الإدارة انتهت، ادخل تاني'});
  if(p==='/api/admin/overview'){const sales=db.orders.reduce((s,o)=>s+o.total,0),comm=db.orders.reduce((s,o)=>s+o.commission,0);
   return send(res,200,{ok:true,users:db.users.map(pub),products:db.products,orders:db.orders,settings:db.settings,stats:{users:db.users.length,sellers:db.users.filter(u=>u.role==='seller').length,products:db.products.length,orders:db.orders.length,sales,commission:comm}});}
  if(p==='/api/admin/commission'){if(b.global!=null)db.settings.commission=+b.global;
   if(b.category)db.settings.catCommission[b.category]=+b.percent;
   if(b.username){const u=db.users.find(x=>x.username===b.username);if(u)u.commission=b.percent==null?null:+b.percent;}
   save();return send(res,200,{ok:true,settings:db.settings});}
  if(p==='/api/admin/user/toggle'){const u=db.users.find(x=>x.username===b.username);if(u){u.enabled=b.enabled;if(!b.enabled)Object.keys(db.sessions).forEach(t=>{if(db.sessions[t]===u.username)delete db.sessions[t]});}save();return send(res,200,{ok:true});}
  if(p==='/api/admin/product'){const pr=db.products.find(x=>x.id===b.id);if(pr){if(b.delete)db.products=db.products.filter(x=>x.id!==b.id);else pr.approved=b.approved;}save();return send(res,200,{ok:true});}
  if(p==='/api/admin/order/status'){const o=db.orders.find(x=>x.id===b.id);if(o)o.status=b.status;save();return send(res,200,{ok:true});}
  if(p==='/api/admin/settings'){db.settings.maintenance=!!b.maintenance;db.settings.maintenanceMsg=b.message||'';save();return send(res,200,{ok:true});}
  return send(res,404,{ok:false});}
 const u=auth(req);
 if(p==='/api/products'&&req.method==='GET'){const q=(url.searchParams.get('q')||'').toLowerCase(),cat=url.searchParams.get('cat')||'';
  let list=db.products.filter(x=>x.approved!==false);if(cat&&cat!=='الكل')list=list.filter(x=>x.cat===cat);
  if(q)list=list.filter(x=>(x.name+x.desc+(x.storeName||'')+(x.sellerName||'')).toLowerCase().includes(q));
  list=list.map(enrich).sort((a,b)=>b.discountPct-a.discountPct);
  return send(res,200,{ok:true,products:list,deals:list.filter(x=>x.discountPct>0),commissionPct:db.settings.commission,categories:['الكل',...new Set(db.products.map(x=>x.cat))],maintenance:db.settings.maintenance,maintenanceMsg:db.settings.maintenanceMsg});}
 if(!u)return send(res,401,{ok:false,message:'سجل دخول الأول'});
 if(db.settings.maintenance)return send(res,503,{ok:false,message:db.settings.maintenanceMsg||'السوق في صيانة'});
 if(p==='/api/me')return send(res,200,{ok:true,user:pub(u)});
 if(p==='/api/products'&&req.method==='POST'){if(u.role!=='seller')return send(res,403,{ok:false,message:'حساب البائع بس يقدر يضيف منتجات'});
  const pr={id:'p'+Date.now().toString(36),name:b.name,cat:b.cat||'عام',price:+b.price||0,originalPrice:+b.originalPrice||+b.price||0,storeName:(b.storeName||u.name).trim(),emoji:b.emoji||'🛍️',desc:b.desc||'',seller:u.username,sellerName:u.name,stock:+b.stock||10,approved:true,created:Date.now()};
  if(!pr.name||pr.price<=0)return send(res,400,{ok:false,message:'اكتب اسم المنتج وسعره'});
  db.products.unshift(pr);save();return send(res,200,{ok:true,product:enrich(pr)});}
 if(p==='/api/my/products')return send(res,200,{ok:true,products:db.products.filter(x=>x.seller===u.username).map(enrich)});
 if(p==='/api/product/delete'){db.products=db.products.filter(x=>!(x.id===b.id&&x.seller===u.username));save();return send(res,200,{ok:true});}
 if(p==='/api/orders'&&req.method==='POST'){const items=[];let total=0,commission=0;
  for(const it of(b.items||[])){const pr=db.products.find(x=>x.id===it.productId);if(!pr)continue;const qty=Math.max(1,+it.qty||1);
   const pct=commissionFor(pr),line=pr.price*qty,comm=Math.round(line*pct/100);
   items.push({productId:pr.id,name:pr.name,price:pr.price,originalPrice:pr.originalPrice||pr.price,storeName:pr.storeName||pr.sellerName,qty,seller:pr.seller,sellerName:pr.sellerName,commissionPct:pct,commission:comm,finalPrice:pr.price+Math.round(pr.price*pct/100),sellerEarning:line});total+=line+comm;commission+=comm;}
  if(!items.length)return send(res,400,{ok:false,message:'السلة فاضية'});
  if(!b.address||!b.phone)return send(res,400,{ok:false,message:'اكتب العنوان ورقم التلفون'});
  const o={id:'o'+Date.now().toString(36),buyer:u.username,buyerName:u.name,items,total,commission,sellerEarning:total-commission,subtotal:total-commission,payment:'الدفع عند الاستلام',address:b.address,phone:b.phone,status:'جديد',created:Date.now()};
  db.orders.unshift(o);save();return send(res,200,{ok:true,order:o});}
 if(p==='/api/my/orders')return send(res,200,{ok:true,orders:db.orders.filter(o=>o.buyer===u.username)});
 if(p==='/api/seller/orders')return send(res,200,{ok:true,orders:db.orders.filter(o=>o.items.some(i=>i.seller===u.username))});
 if(p==='/api/seller/earnings'){let sales=0,comm=0,earn=0,count=0;db.orders.forEach(o=>o.items.filter(i=>i.seller===u.username).forEach(i=>{sales+=i.price*i.qty;comm+=i.commission;earn+=i.sellerEarning;count++}));
  return send(res,200,{ok:true,sales,commission:comm,earnings:earn,items:count,commissionPct:u.commission??db.settings.commission});}
 if(p==='/api/order/status'){const o=db.orders.find(x=>x.id===b.id);if(o&&(o.items.some(i=>i.seller===u.username)))o.status=b.status;save();return send(res,200,{ok:true});}
 send(res,404,{ok:false,message:'مش موجود'});});
srv.listen(PORT,()=>console.log('Market007 server on '+PORT));
