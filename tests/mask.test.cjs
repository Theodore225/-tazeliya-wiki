const {test,before}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {DatabaseSync}=require('node:sqlite');const {maskApi}=require('../lib/mask/server.ts'),rules=require('../lib/mask/rules.ts');
function setup(){const sqlite=new DatabaseSync(':memory:');for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync('drizzle/'+file,'utf8'));const db={prepare(sql){let args=[];const op={bind(...v){args=v;return op},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return{results:sqlite.prepare(sql).all(...args)}},async run(){const r=sqlite.prepare(sql).run(...args);return{meta:{changes:Number(r.changes)}}}};return op},async batch(statements){sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};return{sqlite,env:{DB:db,MASK_ADMIN_PASSWORD:'a-strong-test-password',MASK_ADMIN_SECRET:'0123456789abcdef0123456789abcdef'}}}
let admin;
function request(path,data,headers={}){return new Request('https://example.test/api/mask/'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json',origin:'https://example.test'}:{}),...headers},body:data?JSON.stringify(data):undefined})}
before(async()=>{const{sqlite,env}=setup();try{const response=await maskApi(request('auth/login',{password:env.MASK_ADMIN_PASSWORD}),env);admin={cookie:response.headers.get('set-cookie').split(';')[0]};}finally{sqlite.close()}});
test('reviewers see group IDs only; approved anonymous messaging, archives, close/reopen and revocation enforce permissions',async()=>{
 const {sqlite,env}=setup();try{
 let r=await maskApi(request('apply',{groupId:'群成员225',alias:'星雾旅人'}),env);assert.equal(r.status,201);const cookie=r.headers.get('set-cookie');assert(cookie.includes('HttpOnly')&&cookie.includes('Secure'));const session={cookie:cookie.split(';')[0]};
 assert.equal((await maskApi(request('rooms',undefined,session),env)).status,403);assert.equal((await maskApi(request('admin/members'),env)).status,403);
 r=await maskApi(request('admin/members',undefined,admin),env);const review=await r.json();assert.equal(review.members[0].groupId,'群成员225');assert(!JSON.stringify(review).includes('星雾旅人'));assert(!JSON.stringify(review).includes('token'));
 const id=review.members[0].id;await maskApi(request('admin/review',{id,status:'approved'},admin),env);await maskApi(request('admin/rooms',{title:'第一幕',description:'测试记录'},admin),env);
 const rooms=await(await maskApi(request('rooms',undefined,session),env)).json(),room=rooms.rooms[0].id;
 await maskApi(request('room-alias?room='+room,{alias:'星雾旅人'},session),env);
 r=await maskApi(request('messages?room='+room,{body:'第一句故事<script>alert(1)</script>'},session),env);assert.equal(r.status,201);
 assert.equal((await maskApi(request('messages?room='+room,{body:'太快'},session),env)).status,409);
 const messages=await(await maskApi(request('messages?room='+room,undefined,session),env)).json();assert.equal(messages.messages[0].alias,'星雾旅人');assert(!JSON.stringify(messages).includes('群成员225'));assert(!JSON.stringify(messages).includes('member_id'));
 const log=await(await maskApi(request('admin/export',{room},admin),env)).text();assert(log.includes('星雾旅人')&&log.includes('第一句故事'));assert(!log.includes('群成员225'));
 await maskApi(request('admin/rooms',{id:room,status:'closed'},admin),env);sqlite.exec('UPDATE mask_messages SET created_at=0');assert.equal((await maskApi(request('messages?room='+room,{body:'关闭后不可发言'},session),env)).status,409);assert.equal((await maskApi(request('messages?room='+room,undefined,session),env)).status,200);
 await maskApi(request('admin/rooms',{id:room,status:'open'},admin),env);assert.equal((await maskApi(request('messages?room='+room,{body:'第二幕'},session),env)).status,201);
 await maskApi(request('admin/review',{id,status:'revoked'},admin),env);assert.equal((await maskApi(request('messages?room='+room,undefined,session),env)).status,403);assert.equal(sqlite.prepare('SELECT count(*) AS n FROM mask_messages').get().n,2);
 }finally{sqlite.close()}
});
test('forged origins, duplicate identities and aliases, invalid input and unapproved admin access are rejected',async()=>{const{sqlite,env}=setup();try{
 assert.equal((await maskApi(request('apply',{groupId:'a',alias:'x'},{origin:'https://attacker.test'}),env)).status,403);
 assert.equal((await maskApi(request('apply',{groupId:'a',alias:'系统'}),env)).status,400);
 assert.equal((await maskApi(request('apply',{groupId:'a',alias:'旅人A'}),env)).status,201);
 assert.equal((await maskApi(request('apply',{groupId:'a',alias:'旅人B'}),env)).status,409);
 assert.equal((await maskApi(request('apply',{groupId:'b',alias:'旅人A'}),env)).status,409);
 assert.equal((await maskApi(request('admin/rooms',{title:'fake'},{cookie:'mask_admin_session=9999999999.'+'0'.repeat(64)}),env)).status,403);
 assert.equal((await maskApi(request('auth/login',{password:'wrong-password'}),env)).status,401);
 const login=await maskApi(request('auth/login',{password:env.MASK_ADMIN_PASSWORD}),env);assert.equal(login.status,200);assert(login.headers.get('set-cookie').includes('HttpOnly'));
 const logout=await maskApi(request('auth/logout',{},admin),env);assert.equal(logout.status,200);assert(logout.headers.get('set-cookie').includes('Max-Age=0'));
 }finally{sqlite.close()}});
test('random aliases are usable and review projection never includes private alias or token fields',()=>{for(let i=0;i<500;i++){const alias=rules.randomAlias();assert(rules.aliasName(alias));assert([...alias].length>=2&&[...alias].length<=5,'random aliases must be 2–5 characters');assert(!/\p{Number}/u.test(alias),'random aliases must not contain any numeric characters');}assert.deepEqual(Object.keys(rules.reviewProjection({id:'1',group_id:'g',alias:'hidden',token_hash:'hidden'})).sort(),['id','groupId','status','createdAt','reviewedAt'].sort());});
test('default masks can change, while every theme locks its own alias and ignores message-supplied aliases',async()=>{
 const {sqlite,env}=setup();try{
 const application=await maskApi(request('apply',{groupId:'测试成员',alias:'薄荷'}),env),session={cookie:application.headers.get('set-cookie').split(';')[0]};
 const id=(await(await maskApi(request('admin/members',undefined,admin),env)).json()).members[0].id;
 await maskApi(request('admin/review',{id,status:'approved'},admin),env);
 for(const title of ['主题甲','主题乙'])await maskApi(request('admin/rooms',{title},admin),env);
 const rooms=(await(await maskApi(request('rooms',undefined,session),env)).json()).rooms,a=rooms[0].id,b=rooms[1].id;
 assert.equal((await maskApi(request('messages?room='+a,{body:'未确认不可发送'},session),env)).status,403);
 const claims=await Promise.all(['海獭','白鹿'].map(alias=>maskApi(request('room-alias?room='+a,{alias},session),env)));
 assert.deepEqual(claims.map(r=>r.status).sort(),[201,409]);
 const fixed=(await(await maskApi(request('messages?room='+a,undefined,session),env)).json()).alias;
 assert(fixed==='海獭'||fixed==='白鹿');
 assert.equal((await maskApi(request('alias',{alias:'月下李白'},session),env)).status,200);
 assert.equal((await(await maskApi(request('self',undefined,session),env)).json()).member.alias,'月下李白');
 assert.equal((await maskApi(request('room-alias?room='+a,{alias:'换个名字'},session),env)).status,409);
 assert.equal((await maskApi(request('room-alias?room='+b,{alias:'银杏狐狸'},session),env)).status,201);
 assert.equal((await maskApi(request('messages?room='+a,{body:'第一条',alias:'冒名'},session),env)).status,201);
 sqlite.exec('UPDATE mask_messages SET created_at=0');
 assert.equal((await maskApi(request('messages?room='+b,{body:'另一主题'},session),env)).status,201);
 assert.equal((await(await maskApi(request('messages?room='+a,undefined,session),env)).json()).messages[0].alias,fixed);
 assert.equal((await(await maskApi(request('messages?room='+b,undefined,session),env)).json()).messages[0].alias,'银杏狐狸');
 const other=await maskApi(request('apply',{groupId:'另一成员',alias:'茉莉'}),env),otherSession={cookie:other.headers.get('set-cookie').split(';')[0]};
 const otherId=sqlite.prepare("SELECT id FROM mask_members WHERE group_id='另一成员'").get().id;
 await maskApi(request('admin/review',{id:otherId,status:'approved'},admin),env);
 assert.equal((await maskApi(request('room-alias?room='+a,{alias:fixed},otherSession),env)).status,409);
 }finally{sqlite.close()}
});
test('deleting a theme hides and blocks it for members, preserves logs, and restores it closed',async()=>{
 const {sqlite,env}=setup();try{
 const application=await maskApi(request('apply',{groupId:'删除测试成员',alias:'栀子'}),env),session={cookie:application.headers.get('set-cookie').split(';')[0]};
 const id=(await(await maskApi(request('admin/members',undefined,admin),env)).json()).members[0].id;
 await maskApi(request('admin/review',{id,status:'approved'},admin),env);
 await maskApi(request('admin/rooms',{title:'可删除主题'},admin),env);
 const room=(await(await maskApi(request('rooms',undefined,session),env)).json()).rooms[0].id;
 await maskApi(request('room-alias?room='+room,{alias:'雪松'},session),env);
 await maskApi(request('messages?room='+room,{body:'保留记录'},session),env);
 assert.equal((await maskApi(request('admin/rooms',{id:room,action:'delete'},session),env)).status,403);
 assert.equal((await maskApi(request('admin/rooms',{id:room,action:'delete'},admin),env)).status,200);
 assert.equal((await(await maskApi(request('rooms',undefined,session),env)).json()).rooms.length,0);
 assert.equal((await maskApi(request('messages?room='+room,undefined,session),env)).status,404);assert.equal((await maskApi(request('admin/export',{room},admin),env)).status,404);
 assert.equal((await maskApi(request('messages?room='+room,{body:'不应出现'},session),env)).status,404);
 const deleted=(await(await maskApi(request('admin/rooms',undefined,admin),env)).json()).rooms[0];assert(deleted.deleted_at);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM mask_messages').get().n,1);
 await maskApi(request('admin/rooms',{id:room,action:'restore'},admin),env);
 const restored=await(await maskApi(request('messages?room='+room,undefined,session),env)).json();assert.equal(restored.status,'closed');assert.equal(restored.alias,'雪松');assert.equal(restored.messages[0].body,'保留记录');
 sqlite.exec('UPDATE mask_messages SET created_at=0');assert.equal((await maskApi(request('messages?room='+room,{body:'关闭状态'},session),env)).status,409);
 await maskApi(request('admin/rooms',{id:room,status:'open'},admin),env);
 assert.equal((await maskApi(request('messages?room='+room,{body:'恢复后发言'},session),env)).status,201);
 }finally{sqlite.close()}
});
test('migration binds existing conversations to the original mask without changing old messages',()=>{
 const sqlite=new DatabaseSync(':memory:');try{
 sqlite.exec(fs.readFileSync('drizzle/0000_real_surge.sql','utf8'));
 sqlite.exec("INSERT INTO mask_members(id,group_id,alias,token_hash,status,created_at) VALUES('member','group','旧假面','hash','approved',1); INSERT INTO mask_rooms(id,title,description,status,created_at) VALUES('room','旧主题','','open',1); INSERT INTO mask_messages(room_id,member_id,alias,body,created_at) VALUES('room','member','旧假面','原文',2)");
 sqlite.exec(fs.readFileSync('drizzle/0001_wandering_drax.sql','utf8'));
 assert.equal(sqlite.prepare('SELECT alias FROM mask_room_identities').get().alias,'旧假面');assert.equal(sqlite.prepare('SELECT body FROM mask_messages').get().body,'原文');
 }finally{sqlite.close()}
});
async function memberFixture(env,groupId,alias){const response=await maskApi(request('apply',{groupId,alias}),env),session={cookie:response.headers.get('set-cookie').split(';')[0]};const members=(await(await maskApi(request('admin/members',undefined,admin),env)).json()).members;await maskApi(request('admin/review',{id:members.find(m=>m.groupId===groupId).id,status:'approved'},admin),env);return session;}
test('reply references and mentions use topic masks only and survive pagination and export',async()=>{
 const{sqlite,env}=setup();try{
 const a=await memberFixture(env,'群A','栀子'),b=await memberFixture(env,'群B','白鹿');
 await maskApi(request('admin/rooms',{title:'引用主题'},admin),env);await maskApi(request('admin/rooms',{title:'另一个主题'},admin),env);
 const rooms=(await(await maskApi(request('rooms',undefined,a),env)).json()).rooms,room=rooms[0].id,other=rooms[1].id;
 for(const [session,alias] of [[a,'薄荷狐狸'],[b,'月下李白']])assert.equal((await maskApi(request('room-alias?room='+room,{alias},session),env)).status,201);
 await maskApi(request('room-alias?room='+other,{alias:'另一假面'},a),env);
 await maskApi(request('messages?room='+room,{body:'原始消息'},a),env);
 const first=(await(await maskApi(request('messages?room='+room,undefined,b),env)).json()).messages[0];
 assert.equal((await maskApi(request('messages?room='+room,{body:'@薄荷狐狸 收到。 @群A @不存在',replyTo:first.id,reply_alias:'伪造'},b),env)).status,201);
 const rows=(await(await maskApi(request('messages?room='+room+'&after='+first.id,undefined,a),env)).json()).messages;
 assert.equal(rows[0].reply_id,first.id);assert.equal(rows[0].reply_alias,'薄荷狐狸');assert.equal(rows[0].reply_body,'原始消息');assert.deepEqual(rows[0].mentions,['薄荷狐狸']);
 assert.equal((await maskApi(request('messages?room='+other,{body:'跨主题引用',replyTo:first.id},a),env)).status,400);
 assert.equal((await maskApi(request('messages?room='+other,{body:'无效编号',replyTo:'1'},a),env)).status,400);
 const aliases=await(await maskApi(request('participants?room='+room,undefined,a),env)).json();assert.deepEqual(aliases.aliases.sort(),['月下李白','薄荷狐狸'].sort());assert(!JSON.stringify(aliases).includes('群A'));
 const log=await(await maskApi(request('admin/export',{room,includeTime:false},admin),env)).text();assert(log.includes('[引用 #'+first.id+'] 薄荷狐狸：原始消息'));
 }finally{sqlite.close()}
});
test('hidden themes disappear and reject member reads, exports, mentions and posts without losing data',async()=>{
 const{sqlite,env}=setup();try{
 const session=await memberFixture(env,'隐藏测试成员','银杏');await maskApi(request('admin/rooms',{title:'可隐藏主题'},admin),env);
 const room=(await(await maskApi(request('rooms',undefined,session),env)).json()).rooms[0].id;
 await maskApi(request('room-alias?room='+room,{alias:'雪鸮'},session),env);await maskApi(request('messages?room='+room,{body:'保留的原文'},session),env);
 assert.equal((await maskApi(request('admin/rooms',{id:room,action:'visibility',hidden:true},session),env)).status,403);
 assert.equal((await maskApi(request('admin/rooms',{id:room,action:'visibility',hidden:true},admin),env)).status,200);
 assert.equal((await(await maskApi(request('rooms',undefined,session),env)).json()).rooms.length,0);
 for(const path of ['messages?room='+room,'participants?room='+room])assert.equal((await maskApi(request(path,undefined,session),env)).status,404);
 assert.equal((await maskApi(request('room-alias?room='+room,{alias:'雪鸮'},session),env)).status,404);
 assert.equal((await maskApi(request('messages?room='+room,{body:'不该出现'},session),env)).status,404);
 assert.equal((await(await maskApi(request('admin/rooms',undefined,admin),env)).json()).rooms[0].hidden,1);
 assert((await(await maskApi(request('admin/export',{room},admin),env)).text()).includes('保留的原文'));
 await maskApi(request('admin/rooms',{id:room,action:'visibility',hidden:false},admin),env);
 const visible=await(await maskApi(request('messages?room='+room,undefined,session),env)).json();assert.equal(visible.messages[0].body,'保留的原文');assert.equal(visible.status,'open');
 }finally{sqlite.close()}
});
test('mentions match exact topic names including punctuation, without prefix collisions',()=>{
 const{extractMentions}=require('../lib/mask/message.ts');
 assert.deepEqual(extractMentions('@李白猫 @李白，收到 @薄荷 狐狸 好的',['李白','李白猫','薄荷 狐狸']),['李白','李白猫','薄荷 狐狸']);
 assert.deepEqual(extractMentions('@李白猫',['李白']),[]);
});
test('log export is admin-only, blocks legacy URLs, and independently controls time and real group IDs',async()=>{
 const{sqlite,env}=setup();try{
 const a=await memberFixture(env,'PRIVATE-GROUP-A','雪松'),b=await memberFixture(env,'PRIVATE-GROUP-B','海獭');
 await maskApi(request('admin/rooms',{title:'导出权限测试'},admin),env);const room=(await(await maskApi(request('rooms',undefined,a),env)).json()).rooms[0].id;
 await maskApi(request('room-alias?room='+room,{alias:'月桂白鹿'},a),env);await maskApi(request('room-alias?room='+room,{alias:'听雨李白'},b),env);
 await maskApi(request('messages?room='+room,{body:'原话'},a),env);const first=(await(await maskApi(request('messages?room='+room,undefined,b),env)).json()).messages[0];
 await maskApi(request('messages?room='+room,{body:'回复',replyTo:first.id},b),env);
 for(const headers of [{},a,b]){assert.equal((await maskApi(request('admin/export',{room,includeRealId:true},headers),env)).status,403);assert.equal((await maskApi(request('messages?room='+room+'&export=1&includeRealId=1',undefined,headers),env)).status,403);}
 assert.equal((await maskApi(request('messages?room='+room+'&export=1',undefined,admin),env)).status,403);
 const stamp=/\[\d{4}-\d\d-\d\dT/;
 for(const includeTime of [false,true])for(const includeRealId of [false,true]){
  const response=await maskApi(request('admin/export',{room,includeTime,includeRealId},admin),env);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const log=await response.text();
  assert.equal(stamp.test(log),includeTime);assert.equal(log.includes('PRIVATE-GROUP-A'),includeRealId);assert.equal(log.includes('PRIVATE-GROUP-B'),includeRealId);assert(log.includes('月桂白鹿')&&log.includes('听雨李白')&&log.includes('原话')&&log.includes('回复'));
  if(includeRealId)assert(log.includes('[引用 #'+first.id+'] '+(includeTime?'[':'月桂白鹿（群内ID：PRIVATE-GROUP-A）')));
 }
 const normal=await(await maskApi(request('messages?room='+room,undefined,a),env)).json();assert(!JSON.stringify(normal).includes('PRIVATE-GROUP'));const review=await(await maskApi(request('admin/members',undefined,admin),env)).json();assert(!JSON.stringify(review).includes('月桂白鹿'));
 assert.equal((await maskApi(request('admin/export',{room,includeTime:'no'},admin),env)).status,400);
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM mask_audit WHERE action LIKE 'export-log:%'").get().n,4);
 }finally{sqlite.close()}
});
