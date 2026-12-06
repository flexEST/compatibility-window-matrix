import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { analyze } from '../matrix.mjs'

const demoFile = fileURLToPath(new URL('../examples/rollout.json', import.meta.url))
const script = fileURLToPath(new URL('../matrix.mjs', import.meta.url))
const scenario = () => JSON.parse(readFileSync(demoFile, 'utf8'))

test('inclusive horizon, staggered requirements and adjacent SDK cutover', () => {
  const r = analyze(scenario())
  assert.deepEqual(r.recommended, { from:'2027-02-10',through:'2027-02-14',days:5 })
  assert.deepEqual(r.overlaps, [{from:'2027-02-10',through:'2027-02-20',days:11}])
  assert.deepEqual(r.gaps.map(x=>[x.from,x.through,x.blockers.map(b=>b.requirement)]), [
    ['2027-02-01','2027-02-09',['new-users']],
    ['2027-02-21','2027-02-28',['existing-users']]
  ])
})

test('one unsupported SDK day breaks the run and identifies both alternatives', () => {
  const s=scenario()
  s.versions[3].from='2027-02-16'
  const r=analyze(s)
  assert.deepEqual(r.overlaps.map(x=>x.days),[5,5])
  assert.deepEqual(r.gaps[1], {from:'2027-02-15',through:'2027-02-15',days:1,blockers:[
    {requirement:'supported-sdk',alternatives:['sdk-3','sdk-4']}
  ]})
})

test('duration gate rejects nonempty but short overlap', () => {
  const s=scenario()
  s.minDays=12
  const r=analyze(s)
  assert.equal(r.recommended,null)
  assert.equal(r.overlaps[0].days,11)
})

test('single-day horizon and leap date', () => {
  const s={horizon:{from:'2028-02-29',through:'2028-02-29'},minDays:1,
    versions:[{id:'a',from:'2028-02-29',through:'2028-02-29'}],
    requirements:[{id:'only',anyOf:['a']}]}
  assert.deepEqual(analyze(s).recommended,{from:'2028-02-29',through:'2028-02-29',days:1})
  s.horizon.through='2027-02-29'
  assert.throws(()=>analyze(s),/not a real date/)
})

test('validation rejects reversed and duplicate windows, bad duration, and unknown IDs', () => {
  let s=scenario()
  s.versions[0].through='2026-11-30'
  assert.throws(()=>analyze(s),/ends before/)
  s=scenario()
  s.versions[1].id=s.versions[0].id
  assert.throws(()=>analyze(s),/duplicate version/)
  s=scenario()
  s.minDays=0
  assert.throws(()=>analyze(s),/positive integer/)
  s=scenario()
  s.requirements[0].anyOf=['missing']
  assert.throws(()=>analyze(s),/unknown version/)
})

test('CLI distinguishes successful, blocked and invalid inputs', () => {
  const invoke = path => spawnSync(process.execPath,[script,path],{encoding:'utf8'})
  const result=invoke(demoFile)
  assert.equal(result.status,0)
  assert.equal(JSON.parse(result.stdout).recommended.days,5)
  const dir=mkdtempSync(join(tmpdir(),'window-test-'))
  try {
    const file=join(dir,'case.json')
    const s=scenario()
    s.minDays=99
    writeFileSync(file, JSON.stringify(s))
    const blocked=invoke(file)
    assert.equal(blocked.status,1)
    assert.equal(JSON.parse(blocked.stdout).recommended,null)
    writeFileSync(file,'{')
    const invalid=invoke(file)
    assert.equal(invalid.status,2)
    assert.ok(invalid.stderr.trim())
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
})
