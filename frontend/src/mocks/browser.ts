import { dataHandlers } from './handlers/data'
import { setupWorker } from 'msw/browser'
import { authHandlers } from './handlers/auth'
export async function start() {
  await setupWorker(...authHandlers, ...dataHandlers).start({
    quiet: true,
    onUnhandledRequest: 'bypass',
  })
}
