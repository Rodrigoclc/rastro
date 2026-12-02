import { beginRequest, type HttpLogOptions } from './http-logs.js'

interface ExpressRequest {
  method: string
  originalUrl: string
  route?: { path?: unknown }
}

interface ExpressResponse {
  statusCode: number
  once(event: 'finish' | 'close', listener: () => void): unknown
  removeListener(event: 'finish', listener: () => void): unknown
}

/** Install with app.use(createExpressMiddleware()) before your Express 4/5 routes. */
export function createExpressMiddleware(options: HttpLogOptions = {}) {
  return (req: ExpressRequest, res: ExpressResponse, next: () => void): void => {
    const complete = beginRequest(req.method, req.originalUrl, options)
    const onFinish = () => {
      // baseUrl in a mounted router can contain IDs; only use the registered leaf template.
      const route = req.route?.path
      complete(res.statusCode, typeof route === 'string' ? route : undefined)
    }
    res.once('finish', onFinish)
    res.once('close', () => res.removeListener('finish', onFinish))
    next()
  }
}
