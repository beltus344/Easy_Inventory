import * as D from '@radix-ui/react-dialog'
import { useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
  description,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  description?: string
}) {
  const [previous] = useState(() => document.activeElement)
  return (
    <D.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onCloseAutoFocus={(e) => {
            if (previous instanceof HTMLElement && previous.isConnected) {
              e.preventDefault()
              previous.focus()
            }
          }}
          className={'dialog ' + (wide ? 'wide' : '')}
        >
          <header className="row between mb-5 no-print">
            <D.Title>{title}</D.Title>
            <D.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </D.Close>
          </header>
          {description && <D.Description>{description}</D.Description>}
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
