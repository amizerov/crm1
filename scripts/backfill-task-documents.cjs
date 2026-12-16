const fs = require('node:fs/promises');
const path = require('node:path');
const sql = require('mssql');

const apply = process.argv.includes('--apply');
const publicDir = path.resolve(process.cwd(), 'public');

function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function backfill() {
  const pool = await new sql.ConnectionPool({
    server: process.env.DB_SERVER,
    port: Number(process.env.DB_PORT || 1433),
    database: process.env.DB_NAME || process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: { encrypt: false, trustServerCertificate: true },
  }).connect();

  try {
    const { recordset: documents } = await pool.request().query(`
      SELECT id, taskId, filePath, fileSize
      FROM dbo.TaskDocuments WHERE fileContent IS NULL ORDER BY id
    `);
    const summary = { copied: 0, available: 0, missing: [], mismatched: [], unsupported: [], raced: [] };
    for (const document of documents) {
      const { id, taskId, filePath, fileSize } = document;
      const match = typeof filePath === 'string' && /^\/media\/p\d+\/t(\d+)\/[^/\\\0]+$/.exec(filePath);
      const oldPath = typeof filePath === 'string' && /^\/uploads\/tasks\/[^/\\\0]+$/.test(filePath);
      if ((!match || Number(match[1]) !== taskId) && !oldPath) {
        summary.unsupported.push(id);
        continue;
      }

      const filename = path.resolve(publicDir, `.${filePath}`);
      let bytes;
      try {
        const storageDir = await fs.realpath(path.join(publicDir, oldPath ? 'uploads/tasks' : 'media'));
        const realFile = await fs.realpath(filename);
        if (!isInside(storageDir, realFile) || !(await fs.stat(realFile)).isFile()) {
          summary.unsupported.push(id);
          continue;
        }
        bytes = await fs.readFile(realFile);
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
        summary.missing.push(id);
        continue;
      }

      if (fileSize == null || bytes.length !== Number(fileSize)) {
        summary.mismatched.push(id);
        continue;
      }
      if (!apply) {
        summary.available++;
        continue;
      }

      const result = await pool.request()
        .input('id', sql.Int, id)
        .input('filePath', sql.NVarChar, filePath)
        .input('fileContent', sql.VarBinary(sql.MAX), bytes)
        .query(`
          UPDATE dbo.TaskDocuments SET fileContent = @fileContent
          WHERE id = @id AND filePath = @filePath AND fileContent IS NULL
            AND fileSize = DATALENGTH(@fileContent)
        `);
      if (result.rowsAffected[0] === 1) summary.copied++;
      else summary.raced.push(id);
    }

    console.log(JSON.stringify({ mode: apply ? 'apply' : 'preview', ...summary }));
  } finally {
    await pool.close();
  }
}

backfill().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
