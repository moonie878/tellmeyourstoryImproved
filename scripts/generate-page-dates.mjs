// scripts/generate-page-dates.mjs
//
// Writes src/data/pageDates.json: for every public route, the date its view
// file was first committed (published) and last committed (modified).
//
// These dates feed three things, so they must be real rather than invented:
//   - the "Last updated" line under each guide (GuideFooter.vue)
//   - datePublished / dateModified in each guide's Article schema
//   - <lastmod> in sitemap.xml (scripts/prerender.mjs)
//
// It reads git history, which Vercel's shallow clone does not have, so it runs
// locally and the JSON is committed. Re-run it after editing pages:
//
//   npm run page-dates

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROUTER_FILE = path.join(ROOT, 'src/router/index.ts')
const OUTPUT_FILE = path.join(ROOT, 'src/data/pageDates.json')

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
}

/** path: '/x' ... import('../views/XView.vue') — in the same route record. */
function routesWithViews(source) {
  const out = {}
  const re = /path:\s*'([^']+)'[\s\S]*?import\('\.\.\/views\/([A-Za-z0-9]+\.vue)'\)/g
  for (const m of source.matchAll(re)) {
    const [, routePath, view] = m
    if (routePath.includes(':')) continue
    // Admin pages are private: this JSON ships in the public JS bundle and
    // feeds the sitemap, so they must never appear in it.
    if (routePath === '/admin' || routePath.startsWith('/admin/')) continue
    // Guard against a redirect record swallowing the next route's import.
    const between = m[0]
    if (/redirect:/.test(between)) continue
    out[routePath] = `src/views/${view}`
  }
  return out
}

const routes = routesWithViews(fs.readFileSync(ROUTER_FILE, 'utf8'))
const dates = {}

for (const [routePath, file] of Object.entries(routes)) {
  const log = git(['log', '--follow', '--format=%ad', '--date=short', '--', file])
  const lines = log.split('\n').filter(Boolean)
  const today = new Date().toISOString().slice(0, 10)
  // Edited but not committed yet: it is being updated today.
  const dirty = git(['status', '--porcelain', '--', file]) !== ''
  if (!lines.length) {
    if (dirty) dates[routePath] = { published: today, modified: today }
    continue
  }
  dates[routePath] = { published: lines[lines.length - 1], modified: dirty ? today : lines[0] }
}

const sorted = Object.fromEntries(Object.entries(dates).sort(([a], [b]) => a.localeCompare(b)))
fs.writeFileSync(OUTPUT_FILE, JSON.stringify(sorted, null, 2) + '\n')
console.log(`Wrote ${Object.keys(sorted).length} page dates to ${path.relative(ROOT, OUTPUT_FILE)}`)
