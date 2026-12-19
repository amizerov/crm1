const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function load(path,mocks){
 const source=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const loadedModule={exports:{}};
 vm.runInNewContext(source,{module:loadedModule,exports:loadedModule.exports,require:id=>{if(id in mocks)return mocks[id];if(id==='./projectPermissionSql')return load('src/lib/projectPermissionSql.ts',{});throw Error('Unexpected import '+id)},console:{error(){}}});
 return loadedModule.exports;
}
const capabilities=['view','manage','members','roles','delete'];
for(const actor of ['owner','admin','member','partner','creator','outsider']){
 for(const capability of capabilities){
  test(`${actor}: ${capability} permission guard`,async()=>{
   const expected=actor==='owner'||(actor==='admin'&&!['roles','delete'].includes(capability))||(actor==='member'&&capability==='view');
   let calls=0;
   const api=load('src/lib/projectPermissions.ts',{
    'server-only':{},'@/lib/requireApprovedUser':{requireApprovedUser:async()=>17},
    '@/db/connect':{query:async(sql,params)=>{
     calls++;
     assert.equal(params.projectId,42);assert.equal(params.userId,17);
     assert.match(sql,/c.ownerId = @userId/);
     assert.doesNotMatch(sql,/User_Company|p.userId/);
     if(['roles','delete'].includes(capability))assert.doesNotMatch(sql,/pe.projectRole|Employee/);
     else if(capability!=='view')assert.match(sql,/pe.projectRole='admin'/);
     return expected?[{id:42}]:[];
    }}
   });
   if(expected)assert.equal(await api.requireProjectPermission(42,capability),17);
   else await assert.rejects(api.requireProjectPermission(42,capability));
   assert.equal(calls,1);
  });
 }
}
test('unauthenticated requests stop before database access',async()=>{
 const api=load('src/lib/projectPermissions.ts',{'server-only':{},'@/lib/requireApprovedUser':{requireApprovedUser:async()=>{throw Error('denied')}},'@/db/connect':{query:()=>assert.fail('DB must not be accessed')}});
 await assert.rejects(api.requireProjectPermission(42,'manage'));
});
test('mutation rechecks permissions inside a transaction with project lock',async()=>{
 const api=load('src/lib/projectPermissions.ts',{'server-only':{},'@/lib/requireApprovedUser':{requireApprovedUser:async()=>17},'@/db/connect':{query:async(sql,params)=>{
  assert.match(sql,/BEGIN TRANSACTION/);assert.match(sql,/WITH\(UPDLOCK,HOLDLOCK\)/);
  assert.ok(sql.indexOf('IF NOT EXISTS')<sql.indexOf('UPDATE StatusTask'));
  assert.match(sql,/ROLLBACK/);assert.equal(params.permissionProjectId,42);assert.equal(params.permissionUserId,17);
  return [];
 }}});
 await api.projectMutationQuery(42,'UPDATE StatusTask SET stepOrder=1', {permissionUserId:999});
});
const mutations=[
 ['createProjectStatusesFromTemplate',[42,1]],['createProjectStatusesFromDefault',[42]],
 ['createProjectStatus',[{projectId:42,status:'Review'}]],['updateProjectStatus',[{projectId:42,id:1,status:'Review',stepOrder:1}]],
 ['deleteProjectStatus',[1,42]],['reorderProjectStatuses',[42,[1,2]]]
];
for(const [name,args] of mutations)test(`${name}: direct call denied before mutation`,async()=>{
 const api=load('src/app/projects/actions/statusActions.ts',{
  '@/lib/projectPermissions':{requireProjectPermission:async(id,permission)=>{assert.equal(id,42);assert.equal(permission,'manage');throw Error('denied')}},
  '@/lib/requireApprovedUser':{},'@/db/connect':{query:()=>assert.fail('No query allowed')},'next/cache':{},
  '@/app/(auth)/actions/login':{},'@/app/tasks/views/project/projectAccess':{},'@/app/tasks/taskDependencySql':{}
 });
 await assert.rejects(api[name](...args));
});
test('invalid membership requests rejected before SQL',async()=>{
 const api=load('src/app/projects/edit/[id]/actions.ts',{
  '@/db/connect':{query:()=>assert.fail('No query allowed')},'@/lib/requireApprovedUser':{requireApprovedUser:async()=>17},'@/lib/projectPermissions':{},'next/cache':{}
 });
 for(const members of [[{employeeId:1,projectRole:'owner'}],[{employeeId:1,projectRole:'member'},{employeeId:1,projectRole:'admin'}]]){
  assert.equal((await api.updateProjectAccess(42,members)).success,false);
 }
});
for(const [name,args] of [
 ['createTaskType',[{projectId:42,typeName:'Bug',typeOrder:1}]],
 ['updateTaskType',[{id:7,typeName:'Bug'}]],['deleteTaskType',[7]],['reorderTaskTypes',[[{id:7,typeOrder:1}]]]
])test(`${name}: participant denied before write`,async()=>{
 const api=load('src/app/projects/actions/taskTypeActions.ts',{
  '@/lib/projectPermissions':{requireProjectPermission:async(id,permission)=>{assert.equal(id,42);assert.equal(permission,'manage');throw Error('denied')}},
  '@/lib/requireApprovedUser':{requireApprovedUser:async()=>17},
  '@/db/connect':{query:async(sql)=>{assert.match(sql,/^SELECT projectId FROM TaskTypes/);return [{projectId:42}]}},
  'next/cache':{},'@/app/(auth)/actions/login':{},'@/app/tasks/views/project/projectAccess':{}
 });
 await assert.rejects(api[name](...args));
});
