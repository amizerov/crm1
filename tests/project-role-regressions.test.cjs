const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks) {
 const loadedModule = {exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{
  module:loadedModule,exports:loadedModule.exports,require:id=>{if(id in mocks)return mocks[id];throw Error('Unexpected dependency '+id)},console:{error(){},log(){}}
 });
 return loadedModule.exports;
}
for(const actor of ['owner','admin','member','partner','outsider'])test(`R1: description action enforces manage for ${actor}`,async()=>{
 let writes=0;
 const api=load('src/app/tasks/views/project/actions/setDescription.ts',{
  '@/lib/projectPermissions':{projectMutationQuery:async(projectId,sql,params)=>{
   assert.equal(projectId,42);assert.match(sql,/WHERE id=@permissionProjectId/);assert.doesNotMatch(sql,/User_Company/);assert.equal(params.description,'fixture');
   if(!['owner','admin'].includes(actor))throw Error('forbidden');
   writes++;return [];
  }},'next/cache':{revalidatePath(){}}
 });
 assert.equal((await api.updateProjectDescription(42,'fixture')).success,['owner','admin'].includes(actor));
 assert.equal(writes,['owner','admin'].includes(actor)?1:0);
});
test('R2: site administrator remains id=1 and other actors stop before DB',async()=>{
 const api=load('src/app/admin/users/accessActions.ts',{
  '@/app/(auth)/actions/login':{getCurrentUser:async()=>({id:2})},
  '@/db/connect':{query:()=>assert.fail('DB must not be accessed')},'next/cache':{}
 });
 assert.ok((await api.setAdminUserMembership(17,'company',9,false)).error);
});
for(const kind of ['company','project'])test(`R2: ${kind} removal validates protected roles in transaction before mutations`,async()=>{
 let called=false;
 const api=load('src/app/admin/users/accessActions.ts',{
  '@/app/(auth)/actions/login':{getCurrentUser:async()=>({id:1})},
  '@/db/connect':{query:async(sql,params)=>{
   called=true;assert.equal(params.actorId,1);assert.equal(params.userId,17);assert.equal(params.kind,kind);
   const check=sql.indexOf("IF @allowed=0 AND @ownerId<>@actorId");
   assert.ok(check>sql.indexOf('BEGIN TRANSACTION'));
   assert.ok(check<sql.indexOf('INSERT INTO dbo.Employee'));
   assert.ok(check<sql.indexOf('DELETE pe'));
   assert.match(sql,/pe.projectRole='admin'/);assert.match(sql,/@kind='company' OR p.id=@id/);
   assert.match(sql,/Project_Employee pe WITH\(UPDLOCK,HOLDLOCK\)/);
   assert.match(sql,/IF XACT_STATE\(\) <> 0 ROLLBACK TRANSACTION/);
   throw Error('protected admin');
  }},'next/cache':{}
 });
 assert.ok((await api.setAdminUserMembership(17,kind,kind==='company'?9:42,false)).error);assert.ok(called);
});
for(const count of [0,99])test(`R3: count is scoped to the authorized project (count ${count})`,async()=>{
 let checked=false,deleted=false;
 const api=load('src/app/projects/actions/statusActions.ts',{
  '@/lib/projectPermissions':{requireProjectPermission:async(id,permission)=>{assert.equal(id,42);assert.equal(permission,'manage')},projectMutationQuery:async(id,sql,params)=>{
   deleted=true;assert.equal(id,42);assert.equal(params.projectId,42);assert.match(sql,/id = @id AND projectId = @projectId/);return [];
  }},'@/lib/requireApprovedUser':{},'@/app/(auth)/actions/login':{},'next/cache':{revalidatePath(){}},
  '@/app/tasks/views/project/projectAccess':{},'@/app/tasks/taskDependencySql':{},
  '@/db/connect':{query:async(sql,params)=>{
   checked=true;assert.match(sql,/JOIN StatusTask s ON s.id=t.statusId/);assert.match(sql,/s.projectId = @projectId/);assert.equal(params.projectId,42);assert.equal(params.id,777);return [{count}];
  }}
 });
 assert.equal((await api.deleteProjectStatus(777,42)).success,count===0);assert.ok(checked);assert.equal(deleted,count===0);
});
test('R4: malformed members and identifiers fail without touching SQL',async()=>{
 const api=load('src/app/projects/edit/[id]/actions.ts',{
  '@/lib/requireApprovedUser':{requireApprovedUser:async()=>17},'@/lib/projectPermissions':{},'next/cache':{},
  '@/db/connect':{query:()=>assert.fail('DB must not be accessed')}
 });
 for(const body of [null,{},[null],[undefined],[1],['admin'],[{}],[{employeeId:1,projectRole:'owner'}],[{employeeId:2147483648,projectRole:'member'}],[{employeeId:1,projectRole:'admin'},{employeeId:1,projectRole:'member'}]]){
  assert.equal((await api.updateProjectAccess(42,body)).success,false);
 }
 for(const id of [null,0,-1,'42',1.5,2147483648])assert.equal((await api.updateProjectAccess(id,[])).success,false);
});
