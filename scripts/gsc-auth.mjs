#!/usr/bin/env node
/*
 * gsc-auth.mjs — get a Search Console refresh token for the dashboard, once.
 *
 *   node scripts/gsc-auth.mjs
 *
 * Needs GSC_CLIENT_ID and GSC_CLIENT_SECRET in the .env file at the repo root,
 * from a Google Cloud OAuth client of type "Desktop app" (Search Console API
 * enabled, consent screen "In production" so the token doesn't expire after
 * 7 days).
 *
 * It opens Google's consent page asking ONLY for read-only Search Console
 * access (webmasters.readonly) with offline access, catches the redirect on
 * 127.0.0.1, and prints the refresh token ONCE in this terminal for you to
 * paste into Render as GSC_REFRESH_TOKEN. It writes no file and logs nothing
 * else. Uses PKCE and a random state, as Google recommends for desktop apps.
 */

import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const WAIT_MS = 5 * 60 * 1000

// Read the two values from .env without printing anything from it.
function readEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return out
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...readEnv(path.join(root, '.env')), ...process.env }
const clientId = env.GSC_CLIENT_ID
const clientSecret = env.GSC_CLIENT_SECRET
if (!clientId || !clientSecret) {
  console.error('Add GSC_CLIENT_ID and GSC_CLIENT_SECRET to the .env file at the repo root, then run this again.')
  process.exit(1)
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const verifier = b64url(crypto.randomBytes(48))
const challenge = b64url(crypto.createHash('sha256').update(verifier).digest())
const state = b64url(crypto.randomBytes(24))

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref() } catch { /* the link is printed too */ }
}

const page = (text) => `<!doctype html><meta charset="utf-8"><title>Search Console</title><p style="font:16px system-ui;margin:3em">${text}</p>`

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (url.pathname !== '/callback') { res.writeHead(404).end(); return }
  const finish = (code, text, exitCode) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(text))
    server.close(); clearTimeout(timer)
    process.exitCode = exitCode
  }
  if (url.searchParams.get('state') !== state) return finish(400, 'That sign-in did not match. Run the script again.', 1)
  if (url.searchParams.get('error')) return finish(400, 'Access was not given. You can close this tab.', 1)

  try {
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code') || '',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    })
    const body = await r.json().catch(() => ({}))
    if (!r.ok || !body.refresh_token) {
      finish(400, 'Google did not return a refresh token. See the terminal.', 1)
      console.error(`Google said: ${body.error || r.status}${body.error_description ? ` (${body.error_description})` : ''}`)
      if (r.ok) console.error('No refresh token: remove this app at https://myaccount.google.com/permissions and run again.')
      return
    }
    if (body.scope && body.scope.trim() !== SCOPE) console.error(`Note: Google granted "${body.scope}", expected only ${SCOPE}.`)
    finish(200, 'Done. Go back to the terminal, then close this tab.', 0)
    console.log('\nRefresh token (shown once; paste it into Render as GSC_REFRESH_TOKEN, then clear this terminal):\n')
    console.log(body.refresh_token)
    console.log('')
  } catch (err) {
    finish(500, 'Could not reach Google. See the terminal.', 1)
    console.error(`Could not reach Google: ${err.message}`)
  }
})

let redirectUri = ''
const timer = setTimeout(() => { console.error('No sign-in within 5 minutes. Run the script again.'); server.close(); process.exit(1) }, WAIT_MS)

server.listen(0, '127.0.0.1', () => {
  redirectUri = `http://127.0.0.1:${server.address().port}/callback`
  const auth = new URL(AUTH_URL)
  auth.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent', // always return a refresh token
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  console.log('Opening Google sign-in. If no browser opens, visit:\n')
  console.log(auth.toString())
  console.log('')
  openBrowser(auth.toString())
})
