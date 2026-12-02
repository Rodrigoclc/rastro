import type { FastifyInstance, FastifyRequest } from 'fastify'
import { beginRequest, type HttpLogOptions } from './http-logs.js'

/** Call directly on the Fastify instance before registering routes. */
export function instrumentFastify(app: FastifyInstance, options: HttpLogOptions = {}): void {
  const pending = new WeakMap<FastifyRequest, ReturnType<typeof beginRequest>>()
  app.addHook('onRequest', (request, _reply, done) => {
    pending.set(request, beginRequest(request.method, request.url, options))
    done()
  })
  app.addHook('onResponse', (request, reply, done) => {
    const complete = pending.get(request)
    pending.delete(request)
    complete?.(reply.statusCode, request.routeOptions.url)
    done()
  })
}
