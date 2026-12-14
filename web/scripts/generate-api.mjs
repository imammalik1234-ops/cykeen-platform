import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));
const venv = fileURLToPath(
  new URL(
    process.platform === 'win32' ? '../../.venv/Scripts/python.exe' : '../../.venv/bin/python',
    import.meta.url,
  ),
);
const output = new URL('../src/types/api.generated.ts', import.meta.url);
let schema;
if (process.env.CYKEEN_OPENAPI_URL || process.env.CYRAVA_OPENAPI_URL) {
  const response = await fetch(process.env.CYKEEN_OPENAPI_URL || process.env.CYRAVA_OPENAPI_URL);
  if (!response.ok) throw new Error(`OpenAPI fetch failed (${response.status})`);
  schema = await response.json();
} else {
  const python =
    process.env.CYKEEN_PYTHON || process.env.CYRAVA_PYTHON || (existsSync(venv) ? venv : 'python');
  const result = spawnSync(
    python,
    ['-B', '-c', 'import json; from backend.main import app; print(json.dumps(app.openapi()))'],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ENVIRONMENT: 'test', DATABASE_URL: 'sqlite://' },
    },
  );
  if (result.status !== 0)
    throw new Error(
      'Cannot export FastAPI OpenAPI. Install backend dependencies or set CYKEEN_PYTHON.',
    );
  schema = JSON.parse(result.stdout);
}
const generated =
  '// Generated from FastAPI OpenAPI. Run npm run api:generate; do not edit.\n' +
  astToString(await openapiTS(schema));
if (process.argv.includes('--check')) {
  if (!existsSync(output) || readFileSync(output, 'utf8').replaceAll('\r\n', '\n') !== generated) {
    console.error('API types differ from FastAPI. Run npm run api:generate.');
    process.exitCode = 1;
  } else console.log('Generated API types match FastAPI.');
} else {
  writeFileSync(output, generated);
  console.log('Generated src/types/api.generated.ts from the actual FastAPI contract.');
}
