import type { MiddlewareHandler } from 'hono'
import { routePath } from 'hono/route'
import { beginRequest, type HttpLogOptions } from './http-logs.js'

/** Register before the routes with app.use('*', createHonoMiddleware()). */
export function createHonoMiddleware(options: HttpLogOptions = {}): MiddlewareHandler {
  return async (c, next) => {
    const complete = beginRequest(c.req.method, c.req.path, options)
    await next()
    complete(c.res.status, routePath(c))
  }
}
