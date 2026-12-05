import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/index.css'), 'utf8')
const expected = {
  'bg-canvas':'#101019', 'bg-window':'#171722', 'text-primary':'#edeef7',
  'accent':'#e5ff8a', 'bg-titlebar':'#20202e', 'bg-input':'#20202e', 'bg-popover':'#272738', 'bg-chip':'#29293a', 'text-secondary':'#bcc0d3', 'radius-window':'18px', 'radius-lg':'10px', 'radius-card':'6px', 'radius-button':'999px',
}
for (const [token,value] of Object.entries(expected)) {
  assert.ok(css.includes('--lumen-'+token+': '+value+';'), 'Unexpected token: '+token)
}
const walk = dir => readdirSync(dir,{withFileTypes:true}).flatMap(e => e.isDirectory() ? walk(join(dir,e.name)) : [join(dir,e.name)])
for (const file of [...walk(join(root,'src')),join(root,'tailwind.config.js')].filter(f=>/\.(tsx?|css|js)$/.test(f))) {
  assert.doesNotMatch(readFileSync(file,'utf8'), /YuTheme|yudark|yu-dark|--yu-|--cursor-|Starfield|DotMatrix/i, file)
}
const declarations = new Set([...css.matchAll(/(--lumen-[\w-]+)\s*:/g)].map(m=>m[1]))
for (const file of walk(join(root,'src')).filter(f=>/\.(tsx?|css)$/.test(f))) {
  for (const [,token] of readFileSync(file,'utf8').matchAll(/var\((--lumen-[\w-]+)/g)) {
    assert.ok(declarations.has(token), 'Undefined token '+token+' in '+file)
  }
}
assert.ok(css.includes('prefers-reduced-motion: reduce'))
assert.ok(css.includes(':focus-visible'))
for (const file of walk(join(root,'src/pages')).filter(f=>f.endsWith('.tsx'))) {
  const source=readFileSync(file,'utf8')
  const destinations=[...source.matchAll(/(?:["']id["']|\bid):\s*["'](lumen-[^"']+)["']/g)]
  for (const [,id] of destinations) {
    const count=source.split('id="'+id+'"').length-1
    assert.equal(count,1,'Section destination must be unique: '+id+' in '+file)
  }
}
console.log('Luminous design guard passed')
