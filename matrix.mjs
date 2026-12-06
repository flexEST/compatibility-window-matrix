#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const DAY = 86_400_000
const show = value => new Date(value * DAY).toISOString().slice(0, 10)
function day(value, path) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value))
    throw new Error(path + ' must be YYYY-MM-DD')
  const valueMs = Date.parse(value + 'T00:00:00Z')
  const valueDay = valueMs / DAY
  if (!Number.isInteger(valueDay) || show(valueDay) !== value)
    throw new Error(path + ' is not a real date')
  return valueDay
}
function range(value, path) {
  if (!value || typeof value !== 'object') throw new Error(path + ' must be a date range')
  const from = day(value.from, path + '.from')
  const through = day(value.through, path + '.through')
  if (from > through) throw new Error(path + ' ends before it starts')
  return [from, through]
}
function name(value, path) {
  if (typeof value !== 'string' || value.trim() !== value || !value)
    throw new Error(path + ' must be a nonempty name with no surrounding spaces')
  return value
}
function list(value, path) {
  if (!Array.isArray(value) || !value.length) throw new Error(path + ' must be a nonempty array')
  return value
}
function label([lo,hi]) {
  return { from: show(lo), through: show(hi), days: hi-lo+1 }
}

export function analyze(input) {
  if (!input || typeof input !== 'object') throw new Error('input must be a JSON object')
  const [start,end] = range(input.horizon, 'horizon')
  if (!Number.isSafeInteger(input.minDays) || input.minDays < 1)
    throw new Error('minDays must be a positive integer')
  const availability = new Map()
  for (const [i,item] of list(input.versions, 'versions').entries()) {
    const path = 'versions[' + i + ']'
    const id = name(item?.id, path + '.id')
    if (availability.has(id)) throw new Error('duplicate version: ' + id)
    availability.set(id, range(item, path))
  }
  const requirements = new Map()
  for (const [i,item] of list(input.requirements, 'requirements').entries()) {
    const path = 'requirements[' + i + ']'
    const id = name(item?.id, path + '.id')
    if (requirements.has(id)) throw new Error('duplicate requirement: ' + id)
    const members = list(item.anyOf, path + '.anyOf')
    const windows = members.map((version, j) => {
      name(version, path + '.anyOf[' + j + ']')
      if (!availability.has(version)) throw new Error(path + ' references unknown version: ' + version)
      return availability.get(version)
    })
    if (new Set(members).size !== members.length)
      throw new Error(path + ' contains duplicate alternatives')
    requirements.set(id, { members, windows })
  }
  // Sweep change points. Adjacent runs with the same blockers merge even if the
  // version satisfying a requirement changes at the boundary.
  const cuts = new Set([start,end+1])
  for (const { windows } of requirements.values()) {
    for (const [a,b] of windows) {
      if (a > end || b < start) continue
      cuts.add(Math.max(a,start)); cuts.add(Math.min(b,end)+1)
    }
  }
  const bounds = Array.from(cuts).sort((a,b) => a-b)
  const regions = []
  for (let i=0; i+1 < bounds.length; i++) {
    const from = bounds[i], through = bounds[i+1]-1
    const blockers = []
    for (const [id,{ windows }] of requirements) {
      if (!windows.some(([a,b]) => a <= from && from <= b)) blockers.push(id)
    }
    const last = regions.at(-1)
    if (last && JSON.stringify(last.blockers) === JSON.stringify(blockers)) last.through = through
    else regions.push({ from, through, blockers })
  }
  const overlaps = regions.filter(r => !r.blockers.length)
    .map(r => label([r.from,r.through]))
  const eligible = regions.find(r => !r.blockers.length && r.through-r.from+1 >= input.minDays)
  return {
    horizon: label([start,end]), minDays: input.minDays,
    recommended: eligible ? label([eligible.from, eligible.from + input.minDays-1]) : null,
    overlaps,
    gaps: regions.filter(r => r.blockers.length).map(r => ({
      ...label([r.from,r.through]),
      blockers: r.blockers.map(id => ({ requirement: id, alternatives: [...requirements.get(id).members] }))
    }))
  }
}

function main(args) {
  if (args.length === 1 && ['-h','--help'].includes(args[0])) {
    console.log('Usage: node matrix.mjs <scenario.json>\nExit 0: eligible window; 1: no eligible window; 2: invalid input')
    return 0
  }
  if (args.length !== 1) {
    console.error('Usage: node matrix.mjs <scenario.json>')
    return 2
  }
  try {
    const result = analyze(JSON.parse(readFileSync(args[0], 'utf8')))
    console.log(JSON.stringify(result, null, 2))
    return result.recommended ? 0 : 1
  } catch (error) {
    console.error(error.message)
    return 2
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  process.exitCode = main(process.argv.slice(2))
