import {extractMentions} from './message';
import {field,aliasName,randomAlias,reviewProjection} from './rules';
type Env={DB?:D1Database;MASK_ADMIN_PASSWORD?:string;MASK_ADMIN_SECRET?:string};
type Member={id:string;group_id:string;alias:string;status:string;created_at:number};
const json=(v:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const bytes=(value:string)=>new TextEncoder().encode(value);
const hex=(value:ArrayBuffer)=>Array.from(new Uint8Array(value)).map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex=(value:string)=>new Uint8Array(value.match(/../g)?.map(x=>Number.parseInt(x,16))??[]);
async function hmac(secret:string,value:string){const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,bytes(value)));}
async function hmacMatches(secret:string,value:string,signature:string){if(!/^[a-f0-9]{64}$/.test(signature))return false;const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);return crypto.subtle.verify('HMAC',key,unhex(signature),bytes(value));}
async function adminSession(req:Request,env:Env){
 const value=req.headers.get('cookie')?.match(/(?:^|;\s*)mask_admin_session=(\d{10})\.([a-f0-9]{64})(?:;|$)/);
 if(!value||!env.MASK_ADMIN_SECRET||Number(value[1])*1000<Date.now())return false;
 return hmacMatches(env.MASK_ADMIN_SECRET,value[1],value[2]);
}
export async function maskApi(req:Request,env:Env){
 const db=env.DB;if(!db)return json({error:'假面暂未连接存储，请稍后再试'},503);
 const url=new URL(req.url),path=url.pathname.slice('/api/mask'.length).split('/').filter(Boolean),method=req.method;
 const read=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args);
 const admin=await adminSession(req,env),owner=admin,signed=admin;
 const raw=req.headers.get('cookie')?.match(/(?:^|;\s*)mask_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 const member=raw?await read('SELECT id,group_id,alias,status,created_at FROM mask_members WHERE token_hash=?',await hash(raw)).first<Member>():null;
 const approved=member?.status==='approved';
 const audit=(action:string,target:string)=>read('INSERT INTO mask_audit(id,actor,action,target,created_at) VALUES(?,?,?,?,?)',crypto.randomUUID(),'site-admin',action,target,Date.now());
 try{
  if(!['GET','POST'].includes(method))return json({error:'不支持此操作'},405);
  if(method==='POST'){
   if(req.headers.get('origin')!==url.origin)return json({error:'请求来源不匹配'},403);
   if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'仅接受JSON请求'},415);
   if(Number(req.headers.get('content-length')||0)>12000)return json({error:'请求过大'},413);
  }
  if(path[0]==='messages'&&method==='GET'&&url.searchParams.has('export'))return json({error:'Log仅限管理员在后台导出'},403);
  if(path[0]==='auth'&&path[1]==='login'&&method==='POST'){
   if(!env.MASK_ADMIN_PASSWORD||env.MASK_ADMIN_PASSWORD.length<12||!env.MASK_ADMIN_SECRET||env.MASK_ADMIN_SECRET.length<32)return json({error:'管理员登录尚未完成安全配置'},503);
   const data=await req.json() as Record<string,unknown>,password=typeof data.password==='string'?data.password:'';
   const signature=await hmac(env.MASK_ADMIN_SECRET,env.MASK_ADMIN_PASSWORD);
   if(!await hmacMatches(env.MASK_ADMIN_SECRET,password,signature))return json({error:'管理员口令不正确'},401);
   const expires=Math.floor(Date.now()/1000)+43200,token=`${expires}.${await hmac(env.MASK_ADMIN_SECRET,String(expires))}`;
   return json({ok:true},200,{'Set-Cookie':`mask_admin_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/mask; Max-Age=43200`});
  }
  if(path[0]==='auth'&&path[1]==='logout'&&method==='POST')return json({ok:true},200,{'Set-Cookie':'mask_admin_session=; HttpOnly; Secure; SameSite=Strict; Path=/api/mask; Max-Age=0'});
  if(path[0]==='self'&&method==='GET')return json({admin,owner,signed,member:member?{alias:member.alias,status:member.status}:null},200,{'X-Mask-Backend':'cloudflare-d1'});
  if(path[0]==='apply'&&method==='POST'){
   if(member&&['pending','approved'].includes(member.status))return json({error:'本机已有申请'},409);
   const body=await req.text();if(body.length>4000)return json({error:'申请过长'},413);const data=JSON.parse(body);
   const group=field(data.groupId,80,'群内ID'),alias=data.random?randomAlias():aliasName(data.alias);
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
   const result=await read("INSERT INTO mask_members(id,group_id,alias,token_hash,status,created_at) SELECT ?,?,?,?,'pending',? WHERE NOT EXISTS(SELECT 1 FROM mask_members WHERE group_id=? AND status IN ('pending','approved'))",crypto.randomUUID(),group,alias,await hash(token),Date.now(),group).run();
   if(!result.meta.changes)return json({error:'该群内ID已有申请，请联系管理员处理或使用原设备进入'},409);
   return json({ok:true,alias},201,{'Set-Cookie':`mask_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/mask; Max-Age=2592000`});
  }
  if(path[0]==='alias'&&method==='POST'){
   if(!member||!['pending','approved'].includes(member.status))return json({error:'请先申请群内身份'},403);
   const data=await req.json() as Record<string,unknown>,alias=data.random?randomAlias():aliasName(data.alias);
   await read('UPDATE mask_members SET alias=? WHERE id=?',alias,member.id).run();
   return json({ok:true,alias});
  }
  if(path[0]==='admin'){
   if(!admin)return json({error:'需要管理员登录'},403);
   if(path[1]==='export'&&method==='POST'){
    const data=await req.json() as Record<string,unknown>,room=field(data.room,80,'主题编号');
    const includeTime=data.includeTime??true,includeRealId=data.includeRealId??false;
    if(typeof includeTime!=='boolean'||typeof includeRealId!=='boolean')return json({error:'导出选项无效'},400);
    const topic=await read('SELECT title,status FROM mask_rooms WHERE id=? AND deleted_at IS NULL',room).first<{title:string;status:string}>();
    if(!topic)return json({error:'主题不存在'},404);
    const lines=[`假面 · ${topic.title}`,`状态：${topic.status==='open'?'开放':'关闭'}`,`身份：${includeRealId?'匿名ID + 群内ID':'仅匿名ID'}`,`时间：${includeTime?'显示（ISO 8601 / UTC）':'不显示'}`, ''];
    const columns='m.id,m.alias,m.body,m.created_at,r.id AS reply_id,r.alias AS reply_alias,substr(r.body,1,240) AS reply_body,r.created_at AS reply_created_at'+(includeRealId?',p.group_id AS group_id,rp.group_id AS reply_group_id':'');
    const from=' FROM mask_messages m LEFT JOIN mask_messages r ON r.id=m.reply_to AND r.room_id=m.room_id'+(includeRealId?' LEFT JOIN mask_members p ON p.id=m.member_id LEFT JOIN mask_members rp ON rp.id=r.member_id':'');
    const name=(alias:unknown,group:unknown)=>String(alias??'')+(includeRealId?`（群内ID：${group??'未找到'}）`:'');
    const time=(n:unknown)=>includeTime?`[${new Date(Number(n)).toISOString()}] `:'';
    let cursor=0;
    for(;;){
     const rows=(await read('SELECT '+columns+from+' WHERE m.room_id=? AND m.id>? ORDER BY m.id LIMIT 500',room,cursor).all<Record<string,unknown>>()).results;
     if(!rows.length)break;
     for(const m of rows){lines.push(time(m.created_at)+name(m.alias,m.group_id));if(m.reply_id)lines.push(`[引用 #${m.reply_id}] ${time(m.reply_created_at)}${name(m.reply_alias,m.reply_group_id)}：${m.reply_body}`);lines.push(String(m.body),'');}
     cursor=Number(rows.at(-1)!.id);
    }
    await audit(`export-log:${includeTime?'time':'no-time'}:${includeRealId?'group-id':'anonymous'}`,room).run();
    return new Response(lines.join('\n'),{headers:{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent('假面-'+topic.title+'.txt')}`}});
   }
   if(path[1]==='members'&&method==='GET'){const rows=await read('SELECT id,group_id,status,created_at,reviewed_at FROM mask_members ORDER BY created_at DESC LIMIT 300').all();return json({members:rows.results.map(reviewProjection)});}
   if(path[1]==='review'&&method==='POST'){const data=await req.json() as Record<string,unknown>,id=field(data.id,80,'申请编号');if(!['approved','rejected','revoked'].includes(String(data.status)))return json({error:'审核状态无效'},400);await db.batch([read('UPDATE mask_members SET status=?,reviewed_at=? WHERE id=?',data.status,Date.now(),id),audit('review:'+data.status,id)]);return json({ok:true});}
   if(path[1]==='admins'){
    return json({error:'管理员已改用站点口令登录'},410);
   }
   if(path[1]==='rooms'){
    if(method==='GET')return json({rooms:(await read('SELECT id,title,description,status,created_at,deleted_at,hidden FROM mask_rooms ORDER BY created_at DESC').all()).results});
    const data=await req.json() as Record<string,unknown>;
    if(data.id){
     const id=field(data.id,80,'主题编号');
     if(data.action==='visibility'){if(typeof data.hidden!=='boolean')throw Error('显示状态无效');await db.batch([read('UPDATE mask_rooms SET hidden=? WHERE id=? AND deleted_at IS NULL',data.hidden?1:0,id),audit(data.hidden?'hide-room':'show-room',id)]);}
     else if(data.action==='delete')await db.batch([read('UPDATE mask_rooms SET deleted_at=? WHERE id=? AND deleted_at IS NULL',Date.now(),id),audit('delete-room',id)]);
     else if(data.action==='restore')await db.batch([read("UPDATE mask_rooms SET deleted_at=NULL,status='closed' WHERE id=? AND deleted_at IS NOT NULL",id),audit('restore-room',id)]);
     else{if(!['open','closed'].includes(String(data.status)))throw Error('主题状态无效');await db.batch([read('UPDATE mask_rooms SET status=? WHERE id=? AND deleted_at IS NULL',data.status,id),audit('room:'+data.status,id)]);}
    }else{const id=crypto.randomUUID();await db.batch([read("INSERT INTO mask_rooms(id,title,description,status,created_at) VALUES(?,?,?,'open',?)",id,field(data.title,80,'主题名称'),typeof data.description==='string'?data.description.trim().slice(0,1000):'',Date.now()),audit('create-room',id)]);}
    return json({ok:true});
   }
   return json({error:'未知后台操作'},404);
  }
  if(!approved&&!admin)return json({error:'请先提交群内ID并通过审核'},403);
  if(path[0]==='rooms'&&method==='GET')return json({rooms:(await read('SELECT id,title,description,status,created_at FROM mask_rooms WHERE deleted_at IS NULL AND hidden=0 ORDER BY created_at DESC').all()).results});
  if(path[0]==='room-alias'&&method==='POST'){
   if(!approved)return json({error:'请先通过成员审核'},403);
   const room=field(url.searchParams.get('room'),80,'主题编号');
   if(!await read('SELECT id FROM mask_rooms WHERE id=? AND deleted_at IS NULL AND hidden=0',room).first())return json({error:'主题不存在'},404);
   const data=await req.json() as Record<string,unknown>,alias=data.random?randomAlias():aliasName(data.alias);
   const existing=await read('SELECT alias FROM mask_room_identities WHERE room_id=? AND member_id=?',room,member!.id).first<{alias:string}>();
   if(existing)return existing.alias===alias?json({ok:true,alias}):json({error:'本主题已固定假面，不能更换；其他主题可另选'},409);
   const result=await read("INSERT INTO mask_room_identities(room_id,member_id,alias,created_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM mask_rooms WHERE id=? AND status='open' AND deleted_at IS NULL AND hidden=0) AND EXISTS(SELECT 1 FROM mask_members WHERE id=? AND status='approved') ON CONFLICT(room_id,member_id) DO NOTHING",room,member!.id,alias,Date.now(),room,member!.id).run();
   if(!result.meta.changes)return json({error:'主题已关闭、删除或假面已确认，请刷新后重试'},409);
   return json({ok:true,alias},201);
  }
  if(path[0]==='participants'&&method==='GET'){
   const room=field(url.searchParams.get('room'),80,'主题编号');
   if(!await read('SELECT id FROM mask_rooms WHERE id=? AND deleted_at IS NULL AND hidden=0',room).first())return json({error:'主题不存在'},404);
   return json({aliases:(await read('SELECT alias FROM mask_room_identities WHERE room_id=? ORDER BY alias',room).all<{alias:string}>()).results.map(x=>x.alias)});
  }
  if(path[0]==='messages'){
   const room=field(url.searchParams.get('room'),80,'主题编号');const exists=await read('SELECT status,title,hidden FROM mask_rooms WHERE id=? AND deleted_at IS NULL',room).first<{status:string;title:string;hidden:number}>();if(!exists||(exists.hidden&&!admin))return json({error:'主题不存在'},404);
   const columns='m.id,m.alias,m.body,m.created_at,m.mentions,r.id AS reply_id,r.alias AS reply_alias,substr(r.body,1,240) AS reply_body,r.created_at AS reply_created_at';
   const from=' FROM mask_messages m LEFT JOIN mask_messages r ON r.id=m.reply_to AND r.room_id=m.room_id';
   if(method==='GET'){
    const after=Math.max(0,Number(url.searchParams.get('after'))||0),before=Math.max(0,Number(url.searchParams.get('before'))||0);
    const rows=after?(await read('SELECT '+columns+from+' WHERE m.room_id=? AND m.id>? ORDER BY m.id LIMIT 100',room,after).all()).results:(await read('SELECT '+columns+from+' WHERE m.room_id=? AND m.id<? ORDER BY m.id DESC LIMIT 100',room,before||Number.MAX_SAFE_INTEGER).all()).results.reverse();
    const identity=member?await read('SELECT alias FROM mask_room_identities WHERE room_id=? AND member_id=?',room,member.id).first<{alias:string}>():null;
    return json({messages:rows.map(m=>({...m,mentions:JSON.parse(String(m.mentions||'[]'))})),status:exists.status,alias:identity?.alias??null});
   }
   if(!approved)return json({error:'管理员发言也需申请匿名身份'},403);
   const identity=await read('SELECT alias FROM mask_room_identities WHERE room_id=? AND member_id=?',room,member!.id).first<{alias:string}>();
   if(!identity)return json({error:'请先确认本主题的假面'},403);
   const data=await req.json() as Record<string,unknown>;const body=typeof data.body==='string'?data.body.trim():'';if(!body||body.length>2000)throw Error('每条消息需为1—2000字');const now=Date.now();
   const replyTo=data.replyTo==null?null:data.replyTo;
   if(replyTo!==null&&(!Number.isSafeInteger(replyTo)||Number(replyTo)<=0))return json({error:'引用消息编号无效'},400);
   if(replyTo!==null&&!await read('SELECT id FROM mask_messages WHERE room_id=? AND id=?',room,replyTo).first())return json({error:'只能引用本主题现有消息'},400);
   const aliases=(await read('SELECT alias FROM mask_room_identities WHERE room_id=?',room).all<{alias:string}>()).results.map(x=>x.alias);
   const mentions=JSON.stringify(extractMentions(body,aliases));
   const result=await read("INSERT INTO mask_messages(room_id,member_id,alias,body,created_at,reply_to,mentions) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM mask_rooms WHERE id=? AND status='open' AND deleted_at IS NULL AND hidden=0) AND EXISTS(SELECT 1 FROM mask_members WHERE id=? AND status='approved') AND NOT EXISTS(SELECT 1 FROM mask_messages WHERE member_id=? AND created_at>?)",room,member!.id,identity.alias,body,now,replyTo,mentions,room,member!.id,member!.id,now-1200).run();
   if(!result.meta.changes)return json({error:'主题已关闭、身份被撤销或发送过快，请稍后重试'},409);return json({ok:true},201);
  }
  return json({error:'未知操作'},404);
 }catch(error){const message=String((error as Error).message||'');if(message.includes('UNIQUE constraint'))return json({error:'匿名ID已被使用，请换一个或随机生成'},409);if(error instanceof SyntaxError)return json({error:'请求格式不正确'},400);if(/不能为空|需为|请换|格式|状态无效/.test(message))return json({error:message},400);console.error('mask request failed',path[0]);return json({error:'操作未完成，请稍后重试'},500);}
}
