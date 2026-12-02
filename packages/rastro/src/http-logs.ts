import { context, trace } from '@opentelemetry/api'
import { logs, SeverityNumber } from '@opentelemetry/api-logs'
import { DEFAULT_IGNORED_ROUTES, isIgnoredPath } from './config.js'
import { getOtel } from './sdk.js'
import { LIBRARY_NAME, LIBRARY_VERSION } from './version.js'

export interface HttpLogOptions {
  /** Override the SDK's ignored paths for this middleware. Never exported. */
  ignoreRoutes?: string[]
}

const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'CONNECT', 'TRACE'])
const logger = () => logs.getLogger(LIBRARY_NAME, LIBRARY_VERSION)

export function beginRequest(method: string, path: string | undefined, options: HttpLogOptions) {
  const activeContext = context.active()
  const started = process.hrtime.bigint()
  const name = methods.has(method) ? method : '_OTHER'
  let completed = false

  return (status: number, pattern?: string) => {
    if (completed) return
    completed = true
    const config = getOtel()?.config
    if (config?.disabled || config?.logs === false) return
    if (isIgnoredPath(path, options.ignoreRoutes ?? config?.ignoreRoutes ?? DEFAULT_IGNORED_ROUTES)) return

    context.with(activeContext, () => {
      // Only accept framework route templates. Do not fall back to the requested URL.
      const route = pattern && pattern !== '*' && pattern !== '/*' ? pattern : undefined
      const span = trace.getActiveSpan()
      if (route && span) {
        span.setAttribute('http.route', route)
        span.updateName(`${name} ${route}`)
      }
      logger().emit({
        severityNumber: status >= 500 ? SeverityNumber.ERROR : status >= 400 ? SeverityNumber.WARN : SeverityNumber.INFO,
        severityText: status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO',
        body: 'HTTP request completed',
        attributes: {
          'event.name': 'http.request.completed',
          'http.request.method': name,
          'http.response.status_code': status,
          'rastro.duration_ms': Number(process.hrtime.bigint() - started) / 1_000_000,
          ...(route ? { 'http.route': route } : {}),
        },
      })
    })
  }
}

/** Classify a failure without exporting error messages, stack traces, or user payloads. */
export function logErrorType(event: 'http.request.error', error: unknown): void {
  const config = getOtel()?.config
  if (config?.disabled || config?.logs === false) return
  const candidate = error instanceof Error ? error.name : ''
  const type = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(candidate) ? candidate : 'UnknownError'
  logger().emit({
    severityNumber: SeverityNumber.ERROR,
    severityText: 'ERROR',
    body: 'Unhandled request error',
    attributes: { 'event.name': event, 'error.type': type },
  })
}
