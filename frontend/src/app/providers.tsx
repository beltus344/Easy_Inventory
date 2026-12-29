import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Component, type ReactNode } from 'react'
import { Toaster } from 'sonner'
import { BrowserRouter } from 'react-router-dom'
import { Button } from '@/components/ui/button'
export const query = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, networkMode: 'always' },
    mutations: { networkMode: 'always' },
  },
})
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="center-page stack">
        <h1>Something went wrong</h1>
        <Button onClick={() => location.reload()}>Reload workspace</Button>
        <a href="/">Go home</a>
      </main>
    ) : (
      this.props.children
    )
  }
}
export function Providers({ children }: { children: ReactNode }) {
  return (
    <Boundary>
      <QueryClientProvider client={query}>
        <BrowserRouter>{children}</BrowserRouter>
        <Toaster richColors position="top-center" />
      </QueryClientProvider>
    </Boundary>
  )
}
