import assert from 'node:assert/strict'
import { once } from 'node:events'
import { getOtel, logErrorType } from '@rodrigoclc/rastro'

const framework = process.argv[2]
const id = 'customer-secret-id'
let request
let close = async () => {}

if (framework === 'hono') {
  const { Hono } = await import('hono')
  const { createHonoMiddleware } = await import('@rodrigoclc/rastro/hono')
  const app = new Hono()
  app.use('*', createHonoMiddleware())
  app.get('/items/:id', (c) => c.text('ok'))
  app.get('/broken', () => {
    const error = new Error('sensitive-error-detail')
    error.name = 'SimulatedProviderError'
    logErrorType('http.request.error', error)
    throw error
  })
  app.onError((_error, c) => c.text('failed', 500))
  app.get('/health', (c) => c.text('ok'))
  request = async (path, headers) => (await app.request(path, { headers })).status
} else if (framework.startsWith('express')) {
  const { default: express } = await import(framework)
  const { createExpressMiddleware } = await import('@rodrigoclc/rastro/express')
  const app = express()
  app.use(createExpressMiddleware())
  app.get('/items/:id', (_req, res) => res.send('ok'))
  app.get('/broken', (_req, res) => res.sendStatus(500))
  app.get('/health', (_req, res) => res.send('ok'))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  close = async () => new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
  request = async (path, headers) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers })
    await res.text()
    return res.status
  }
} else {
  const { default: Fastify } = await import('fastify')
  const { instrumentFastify } = await import('@rodrigoclc/rastro/fastify')
  const app = Fastify()
  instrumentFastify(app)
  app.get('/items/:id', async () => 'ok')
  app.get('/broken', async (_req, reply) => reply.code(500).send('failed'))
  app.get('/health', async () => 'ok')
  close = async () => app.close()
  request = async (url, headers) => (await app.inject({ url, headers })).statusCode
}

try {
  assert.equal(await request(`/items/${id}?secret=query-secret`, { authorization: 'Bearer header-secret' }), 200)
  assert.equal(await request('/missing-url-secret'), 404)
  assert.equal(await request('/broken'), 500)
  assert.equal(await request('/health?secret=health-secret'), 200)
} finally {
  await close()
  await getOtel().shutdown()
}
