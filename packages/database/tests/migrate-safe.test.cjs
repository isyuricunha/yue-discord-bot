'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const test = require('node:test')

// Run the real wrapper as a subprocess in a disposable project. The CLI
// double controls failure timing without interrupting an actual database.
function exercise(t, behavior) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yue-migration-'))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const pkg = path.join(dir, 'packages/database')
  const fake = path.join(pkg, 'node_modules/prisma')
  const migrations = path.join(pkg, 'prisma/migrations')
  for (const folder of [migrations, path.join(pkg, 'scripts'), path.join(fake, 'build')]) {
    fs.mkdirSync(folder, { recursive: true })
  }
  fs.writeFileSync(path.join(pkg, 'prisma/schema.prisma'), '')
  fs.writeFileSync(path.join(fake, 'package.json'), '{"name":"prisma"}')
  fs.writeFileSync(path.join(fake, 'build/index.js'), `
    const fs = require('node:fs')
    const args = process.argv.slice(2)
    if (args[1] === 'deploy' && !fs.existsSync('checked')) {
      fs.writeFileSync('checked', '')
      if (process.env.CASE === 'signal') process.kill(process.pid, 'SIGTERM')
    } else if (args.includes('--exit-code')) {
      process.exit(2)
    } else if (args.includes('--script')) {
      fs.writeFileSync(args[args.indexOf('--output')+1], 'SELECT 1;')
    } else if (args[1] === 'deploy') {
      process.exit(13)
    }
  `)
  const script = path.join(pkg, 'scripts/migrate-safe.cjs')
  fs.copyFileSync(path.join(__dirname, '../scripts/migrate-safe.cjs'), script)
  const result = spawnSync(process.execPath, [script, '--name', 'test'], {
    cwd: pkg, encoding: 'utf8', env: { ...process.env, CASE: behavior },
  })
  return { result, migrations }
}

test('a signaled initial deploy stops before generating any migration', t => {
  const { result, migrations } = exercise(t, 'signal')
  assert.equal(result.status, 1)
  assert.deepEqual(fs.readdirSync(migrations), [])
})

test('a failed deploy retains the exact generated SQL for recovery', t => {
  const { result, migrations } = exercise(t, 'deploy-error')
  assert.equal(result.status, 13)
  const files = fs.readdirSync(migrations)
  assert.equal(files.length, 1)
  assert.equal(fs.readFileSync(path.join(migrations, files[0], 'migration.sql'), 'utf8'), 'SELECT 1;')
})
