import test from 'node:test'
import assert from 'node:assert/strict'
import { escape_csv_cell } from './export.routes'

test('CSV export neutralizes formula prefixes including control characters and full-width variants',()=>{
  for(const input of ['=1+1','+1','-1','@SUM(1)','  =1','\tplain','\rplain','\nplain','＝1','＋1','－1','＠SUM(1)']){
    assert.equal(escape_csv_cell(input), String.fromCharCode(34,39)+input+String.fromCharCode(34))
  }
  assert.equal(escape_csv_cell('a,"b"'),'"a,""b"""')
  assert.equal(escape_csv_cell('ordinary text'),'"ordinary text"')
  assert.equal(escape_csv_cell(null),'""')
})
