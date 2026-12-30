import { createRoot } from 'react-dom/client'
import './styles/base.css'
import './styles/layout.css'
import './styles/data.css'
import { env, mock } from './config'
import { prepareTerminal, clearCatalog } from './offline/privacy'
import { Providers } from './app/providers'
import App from './app/App'
import { message } from './api/interceptors'
const root = createRoot(document.getElementById('root')!)
document.documentElement.classList.toggle('dark', localStorage.getItem('theme') === 'dark')
async function main() {
  if (mock && env.VITE_ENABLE_OFFLINE) {
    await prepareTerminal()
    await clearCatalog()
  }
  if (import.meta.env.DEV && mock) await (await import('./mocks/browser')).start()
  root.render(
    <Providers>
      <App />
    </Providers>,
  )
}
main().catch((e) =>
  root.render(
    <main className="center-page">
      <h1>Unable to start</h1>
      <p>{message(e)}</p>
    </main>,
  ),
)
