const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function load(file,mocks,globals={}){
 const loaded={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:loaded,exports:loaded.exports,require:id=>{if(id in mocks)return mocks[id];throw Error(id)},console:{error(){}},...globals});
 return loaded.exports;
}
const statuses=[{id:1,status:'На паузе',isHiddenByDefault:false},{id:2,status:'Отменено',isHiddenByDefault:false},{id:3,status:'Custom',isHiddenByDefault:true}];
function board(saved){
 let stored;
 const storage=new Map([['kanbanColumns:7:42',JSON.stringify(saved)]]);
 const api=load('src/app/tasks/views/desk/useKanbanColumns.ts',{react:{useState:()=>[stored,value=>{stored=value}],useMemo:fn=>fn(),useEffect:fn=>fn()}},{localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)}});
 return {render:(user=7,project=42,rows=statuses,selectedStatusId)=>api.useKanbanColumns(user,project,rows,selectedStatusId),storage};
}
test('visibility uses flag regardless of status name and ignores legacy hidden overrides',()=>{
 const b=board({hidden:{1:true,3:false}});b.render();const result=b.render();
 assert.deepEqual(Array.from(result.columns,c=>c.id),[1,2]);assert.equal(result.hiddenCount,1);
 const renamed=b.render(7,42,[...statuses.slice(0,2),{...statuses[2],status:'Renamed'}]);
 assert.deepEqual(Array.from(renamed.columns,c=>c.id),[1,2]);
});
test('show hidden persists per user/project, reveals flagged columns without extra loading',()=>{
 const b=board({});b.render();let result=b.render();result.toggleShowHidden();result=b.render();
 assert.equal(result.showHidden,true);assert.equal(result.columns.length,3);
 assert.equal(JSON.parse(b.storage.get('kanbanColumns:7:42')).showHidden,true);
 assert.equal(b.render(8,42).showHidden,false);assert.equal(b.render(7,43).showHidden,false);
});

test('opening a task temporarily reveals its hidden column without changing preferences',()=>{
 const b=board({showHidden:false});b.render();
 const result=b.render(7,42,statuses,3);
 assert.deepEqual(Array.from(result.columns,c=>c.id),[1,2,3]);
 assert.equal(result.showHidden,false);
 assert.equal(JSON.parse(b.storage.get('kanbanColumns:7:42')).showHidden,false);
 assert.deepEqual(Array.from(b.render().columns,c=>c.id),[1,2]);
});
function actions(mutation){return load('src/app/projects/actions/statusActions.ts',{
 '@/lib/projectPermissions':{requireProjectPermission:async(id,permission)=>{assert.equal(id,42);assert.equal(permission,'manage');return 7},projectMutationQuery:mutation},
 '@/lib/requireApprovedUser':{},'@/db/connect':{},'next/cache':{revalidatePath(){}},
 '@/app/(auth)/actions/login':{},'@/app/tasks/views/project/projectAccess':{projectAccessCondition:()=>'(1=1)'},'@/app/tasks/taskDependencySql':{taskMutationTransaction:sql=>sql}
});}
for(const hidden of [true,false,undefined])test(`save status binds visibility safely (${hidden})`,async()=>{
 let called=false;
 const api=actions(async(project,sql,params)=>{called=true;assert.equal(project,42);assert.match(sql,/isHiddenByDefault = COALESCE/);assert.match(sql,/id = @id AND projectId = @projectId/);assert.equal(params.isHiddenByDefault,hidden??null);return [];});
 assert.equal((await api.updateProjectStatus({id:3,projectId:42,status:'Renamed',stepOrder:3,isHiddenByDefault:hidden})).success,true);assert.ok(called);
});
test('nonboolean visibility is rejected without a write',async()=>{
 const api=actions(()=>assert.fail('must not write'));
 assert.equal((await api.updateProjectStatus({id:3,projectId:42,status:'Custom',stepOrder:3,isHiddenByDefault:'false'})).success,false);
});
test('new status returns its persisted visibility flag',async()=>{
 const api=actions(async(project,sql,params)=>{assert.equal(params.isHiddenByDefault,true);assert.match(sql,/@isHiddenByDefault/);return [{result:'saved',statusId:3,id:3,projectId:42,status:'Custom',stepOrder:3,isHiddenByDefault:true}];});
 const result=await api.createProjectStatus({projectId:42,status:'Custom',isHiddenByDefault:true});assert.equal(result.success,true);assert.equal(result.statuses[0].isHiddenByDefault,true);
});
test('task list includes tasks from flagged columns and old special names',async()=>{
 const rows=[{id:1,statusName:'На паузе'},{id:2,statusName:'Отменено'}];
 const api=load('src/app/tasks/actions/getTasks.ts',{
 '@/lib/requireApprovedUser':{requireApprovedUser:async()=>7},'@/app/(auth)/actions/login':{getCurrentUser:async()=>({id:7})},'../taskAccess':{},
 '@/db/connect':{query:async(sql)=>{if(sql.includes('FROM User_Company'))return [{companyId:9}];assert.doesNotMatch(sql,/pausedStatus|cancelledStatus|isHiddenByDefault/);return rows;}}
 });
 assert.equal((await api.getTasks(undefined,9)).length,2);
});
for(const hidden of [true,false])test(`visibility checkbox updates only its flag (${hidden})`,async()=>{
 const api=actions(async(project,sql,params)=>{
  assert.equal(project,42);assert.equal(params.statusId,3);assert.equal(params.isHiddenByDefault,hidden);
  assert.match(sql,/SET isHiddenByDefault=@isHiddenByDefault/);assert.match(sql,/projectId=@permissionProjectId/);
  assert.doesNotMatch(sql,/SET status|stepOrder\s*=|description\s*=/);
  return [{affected:1}];
 });
 assert.equal((await api.setProjectStatusVisibility(42,3,hidden)).success,true);
});
test('visibility checkbox reports forbidden writes and missing/foreign statuses',async()=>{
 const forbidden=actions(async()=>{throw Error('forbidden')});assert.equal((await forbidden.setProjectStatusVisibility(42,3,true)).success,false);
 const missing=actions(async()=>[{affected:0}]);assert.equal((await missing.setProjectStatusVisibility(42,777,true)).success,false);
});
