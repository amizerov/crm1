require('@next/env').loadEnvConfig(process.cwd());
const sql = require('mssql');
(async () => { try {
const p = await sql.connect({user:process.env.DB_USER,password:process.env.DB_PASSWORD,server:process.env.DB_SERVER,database:process.env.DB_NAME||process.env.DB_DATABASE,port:Number(process.env.DB_PORT||1433),options:{encrypt:false,trustServerCertificate:true},connectionTimeout:8000});
const r=await p.request().query(`SELECT t.name AS tableName,c.name AS columnName,TYPE_NAME(c.user_type_id) AS dataType,c.is_nullable FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id WHERE t.name IN ('Project','Project_Employee','Employee','Company') ORDER BY t.name,c.column_id;
SELECT COUNT(*) AS duplicatePairs FROM (SELECT projectId,employeeId FROM Project_Employee GROUP BY projectId,employeeId HAVING COUNT(*)>1) d;
SELECT COUNT(*) AS invalidMemberships FROM Project_Employee pe LEFT JOIN Project p ON p.id=pe.projectId LEFT JOIN Employee e ON e.id=pe.employeeId WHERE p.id IS NULL OR e.id IS NULL OR e.companyId IS NULL OR p.companyId IS NULL OR e.companyId<>p.companyId;
SELECT COUNT(*) AS creatorsOutsideCompany FROM Project p WHERE NOT EXISTS(SELECT 1 FROM Company c WHERE c.id=p.companyId AND c.ownerId=p.userId) AND NOT EXISTS(SELECT 1 FROM Employee e WHERE e.companyId=p.companyId AND e.userId=p.userId);`);
console.log(JSON.stringify(r.recordsets));
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const loadedModule={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/projectPermissionSql.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:loadedModule,exports:loadedModule.exports,require:()=>({})});
const condition=loadedModule.exports.projectPermissionCondition;
const cases=['view','manage','members','roles','delete'].map(permission=>`SELECT actor.name,'${permission}' AS permission,CASE WHEN ${condition(permission,'actor.userId')} THEN 1 ELSE 0 END AS allowed FROM Project p CROSS JOIN Actors actor`).join(' UNION ALL ');
const matrix=await p.request().query(`WITH Company AS (SELECT 1 id,1 ownerId),
Project AS (SELECT 42 id,1 companyId,5 userId),
Employee AS (SELECT * FROM (VALUES(10,1,2),(11,1,3),(12,2,7)) v(id,companyId,userId)),
Project_Employee AS (SELECT * FROM (VALUES(42,10,'admin'),(42,11,'member'),(42,12,'admin')) v(projectId,employeeId,projectRole)),
Actors AS (SELECT * FROM (VALUES(1,'owner'),(2,'admin'),(3,'member'),(4,'partner'),(5,'creator'),(6,'outsider'),(7,'wrongCompanyAdmin')) v(userId,name)) ${cases}`);
for(const row of matrix.recordset){const expected=row.name==='owner'||row.name==='admin'&&!['roles','delete'].includes(row.permission)||row.name==='member'&&row.permission==='view';if(Boolean(row.allowed)!==expected)throw Error('Matrix mismatch: '+JSON.stringify(row));}
console.log('SQL Server permission matrix: '+matrix.recordset.length+' cases passed (CTE fixtures only, no table writes).');
const actionSource=fs.readFileSync('src/app/projects/edit/[id]/actions.ts','utf8');
const predicate=actionSource.match(/IF (@ownerId<>@userId AND \([\s\S]*?)\n  THROW 50003/)[1].replaceAll('@members ','Members ');
const scenarios=[
 {name:'admin preserves admins',userId:2,members:[{employeeId:10,projectRole:'admin'},{employeeId:11,projectRole:'admin'}],denied:false},
 {name:'admin removes self',userId:2,members:[{employeeId:11,projectRole:'admin'}],denied:true},
 {name:'admin removes peer',userId:2,members:[{employeeId:10,projectRole:'admin'}],denied:true},
 {name:'admin demotes self',userId:2,members:[{employeeId:10,projectRole:'member'},{employeeId:11,projectRole:'admin'}],denied:true},
 {name:'admin promotes member',userId:2,members:[{employeeId:10,projectRole:'admin'},{employeeId:11,projectRole:'admin'},{employeeId:12,projectRole:'admin'}],denied:true},
 {name:'owner changes admins',userId:1,members:[],denied:false}
];
for(const scenario of scenarios){
 const result=await p.request().input('ownerId',sql.Int,1).input('userId',sql.Int,scenario.userId).input('projectId',sql.Int,42).input('membersJson',sql.NVarChar,JSON.stringify(scenario.members)).query(`WITH
 Project_Employee AS (SELECT * FROM (VALUES(42,10,'admin'),(42,11,'admin'),(42,12,'member')) v(projectId,employeeId,projectRole)),
 Employee AS (SELECT * FROM (VALUES(10,2),(11,3),(12,4)) v(id,userId)),
 Users AS (SELECT * FROM (VALUES(2,0),(3,0),(4,0)) v(id,IsDeleted)),
 Members AS (SELECT employeeId,projectRole FROM OPENJSON(@membersJson) WITH(employeeId int,projectRole varchar(20)))
 SELECT CASE WHEN ${predicate} THEN 1 ELSE 0 END AS denied`);
 if(Boolean(result.recordset[0].denied)!==scenario.denied)throw Error('Role mutation mismatch: '+scenario.name);
}
console.log('SQL Server protected administrator changes: '+scenarios.length+' cases passed (CTE fixtures only).');
const adminSource=fs.readFileSync('src/app/admin/users/accessActions.ts','utf8');
const adminPredicate=adminSource.match(/IF (@allowed=0 AND @ownerId<>@actorId AND EXISTS \([\s\S]*?\n        \)) THROW 50003/)[1];
const removalCases=[
 {name:'nonowner site admin removes project admin',owner:2,kind:'project',id:42,target:17,allowed:false,denied:true},
 {name:'nonowner site admin removes company admin',owner:2,kind:'company',id:9,target:17,allowed:false,denied:true},
 {name:'admin role only in another project still protects company removal',owner:2,kind:'company',id:9,target:18,allowed:false,denied:true},
 {name:'other project admin role does not block this member removal',owner:2,kind:'project',id:42,target:18,allowed:false,denied:false},
 {name:'owner site admin removes admin',owner:1,kind:'company',id:9,target:17,allowed:false,denied:false},
 {name:'ordinary member removal',owner:2,kind:'company',id:9,target:19,allowed:false,denied:false},
 {name:'existing admin access grant does not demote role',owner:2,kind:'project',id:42,target:17,allowed:true,denied:false},
 {name:'admin role in another company is out of scope',owner:2,kind:'company',id:9,target:20,allowed:false,denied:false}
];
for(const c of removalCases){
 const result=await p.request().input('allowed',sql.Bit,c.allowed).input('ownerId',sql.Int,c.owner).input('actorId',sql.Int,1)
 .input('userId',sql.Int,c.target).input('companyId',sql.Int,9).input('kind',sql.VarChar,c.kind).input('id',sql.Int,c.id)
 .query(`WITH Project AS (SELECT * FROM (VALUES(42,9),(43,9),(44,10)) v(id,companyId)),
 Employee AS (SELECT * FROM (VALUES(1,9,17),(2,9,18),(3,9,19),(4,10,20)) v(id,companyId,userId)),
 Project_Employee AS (SELECT * FROM (VALUES(42,1,'admin'),(42,2,'member'),(43,2,'admin'),(42,3,'member'),(44,4,'admin')) v(projectId,employeeId,projectRole))
 SELECT CASE WHEN ${adminPredicate.replaceAll('dbo.Project_Employee','Project_Employee').replaceAll('dbo.Project','Project').replaceAll('dbo.Employee','Employee')} THEN 1 ELSE 0 END AS denied`);
 if(Boolean(result.recordset[0].denied)!==c.denied)throw Error('Global admin role protection mismatch: '+c.name);
}
console.log('SQL Server global admin protection: '+removalCases.length+' cases passed (CTE fixtures only).');
const metadata=await p.request().query(`SELECT OBJECT_NAME(parent_object_id) AS tableName,name,type_desc FROM sys.objects WHERE parent_object_id IN (OBJECT_ID('dbo.Project_Employee'),OBJECT_ID('dbo.Project'),OBJECT_ID('dbo.Employee')) AND type IN ('F','C','PK','UQ'); SELECT OBJECT_NAME(object_id) AS tableName,name,is_unique FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Project_Employee') AND name IS NOT NULL;`);
console.log(JSON.stringify(metadata.recordsets));
const extra=await p.request().query(`SELECT COUNT(*) AS employeesWithoutAccount FROM Employee WHERE userId IS NULL; SELECT OBJECT_NAME(parent_object_id) AS tableName,name,delete_referential_action_desc FROM sys.foreign_keys WHERE referenced_object_id=OBJECT_ID('dbo.Project');`);
console.log(JSON.stringify(extra.recordsets));
const migration=await p.request().query(`
SELECT c.name,TYPE_NAME(c.user_type_id) AS dataType,c.max_length,c.is_nullable,dc.name AS defaultName,dc.definition AS defaultDefinition
FROM sys.columns c LEFT JOIN sys.default_constraints dc ON dc.object_id=c.default_object_id
WHERE c.object_id=OBJECT_ID('dbo.Project_Employee') AND c.name='projectRole';
SELECT name,definition,is_disabled,is_not_trusted FROM sys.check_constraints
WHERE parent_object_id=OBJECT_ID('dbo.Project_Employee') AND name='CK_ProjectEmployee_projectRole';
IF COL_LENGTH('dbo.Project_Employee','projectRole') IS NOT NULL
 EXEC('SELECT projectRole,COUNT(*) AS membershipCount FROM dbo.Project_Employee GROUP BY projectRole');`);
console.log('Migration verification: '+JSON.stringify(migration.recordsets));
} catch(e) {console.log('DB inspection failed: '+(e.code||e.message));process.exitCode=1} finally {await sql.close()} })();
