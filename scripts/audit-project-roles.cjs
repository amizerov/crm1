// Run regression checks without accessing a database.
const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, ['--test', 'tests/project-role-regressions.test.cjs'], {stdio:'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
