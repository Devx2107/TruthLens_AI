import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createApp } from '../server/server.js'

const token = 'a'.repeat(43)
const tokenHashes = [createHash('sha256').update(token).digest('hex')]
const origin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop'
async function withServer(options, run) {
  const server = createApp({ tokenHashes, ...options }).listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject) })
  try { await run(`http://127.0.0.1:${server.address().port}`) } finally { await new Promise(resolve => server.close(resolve)) }
}
const post = (url, body, headers = {}) => fetch(`${url}/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers }, body: JSON.stringify(body) })

test('validates authentication, claims, origin and configuration', async () => {
  await withServer({ apiKey: '' }, async url => {
    assert.equal((await post(url, { text: 'claim' }, { Authorization: 'Bearer invalid' })).status, 401)
    assert.equal((await post(url, { text: '  ' })).status, 400)
    assert.equal((await post(url, { text: 'a'.repeat(10001) })).status, 400)
    assert.equal((await post(url, { text: 'claim' })).status, 503)
    assert.equal((await post(url, { text: 'claim' }, { Origin: 'https://example.com' })).status, 403)
  })
  await withServer({ tokenHashes: [] }, async url => assert.equal((await post(url, { text: 'claim' })).status, 503))
  await withServer({ extensionId: 'abcdefghijklmnopabcdefghijklmnop' }, async url => assert.equal((await post(url, { text: 'claim' }, { Origin: 'chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })).status, 403))
})

test('returns analysis and keeps the provider key out of the URL', async () => {
  let request
  const fetchImpl = async (url, options) => { request = { url, options }; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Check the source.' }] } }] })) }
  await withServer({ apiKey: 'test-key', fetchImpl }, async url => {
    const response = await post(url, { text: '  A claim  ' }, { Origin: origin })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).result, 'Check the source.')
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal(request.options.headers['x-goog-api-key'], 'test-key')
    assert.ok(!request.url.includes('test-key'))
    assert.match(request.options.body, /A claim/)
    const preflight = await fetch(`${url}/analyze`, { method: 'OPTIONS', headers: { Origin: origin } })
    assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/)
  })
})

test('limits authenticated requests', async () => {
  await withServer({ apiKey: 'key', limit: 1, fetchImpl: async () => new Response('{}') }, async url => {
    assert.equal((await post(url, { text: 'claim' })).status, 502)
    assert.equal((await post(url, { text: 'claim' })).status, 429)
  })
})

test('handles provider errors and empty responses', async () => {
  for (const fetchImpl of [async () => new Response('', { status: 429 }), async () => new Response('{}'), async () => { throw new Error('network') }]) {
    await withServer({ apiKey: 'key', fetchImpl }, async url => {
      const response = await post(url, { text: 'A claim' })
      assert.equal(response.status, 502)
      assert.ok((await response.json()).error)
    })
  }
})
