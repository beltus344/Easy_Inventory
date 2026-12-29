import type { ReactNode } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { brand } from '@/config'
import { applyTheme } from '@/stores/session'
import { Button } from '@/components/ui/button'
export function Logo() {
  return (
    <span className="row wordmark">
      <img src="/icon.svg" width="36" alt="" />
      <strong>{brand.name}</strong>
    </span>
  )
}
export function Theme() {
  const [dark, set] = useState(document.documentElement.classList.contains('dark'))
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => {
        applyTheme(!dark)
        set(!dark)
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <section className="showcase">
        <Logo />
        <div className="hero">
          <h1>
            {brand.tagline.split('. ')[0]}.<br />
            <span>{brand.tagline.split('. ')[1]}</span>
          </h1>
          <p>Manage stock, sales and billing in one place.</p>
          <img className="warehouse" src="/warehouse.svg" alt="" />
        </div>
        <small>
          © {new Date().getFullYear()} {brand.name}
        </small>
      </section>
      <section className="portal">
        <header className="row between">
          <Logo />
          <Theme />
        </header>
        <div className="form-wrap">{children}</div>
        <footer>
          {brand.name} <span>•</span> v{brand.env.VITE_APP_VERSION}
        </footer>
      </section>
    </main>
  )
}
