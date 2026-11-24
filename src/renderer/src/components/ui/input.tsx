import * as React from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>): React.JSX.Element {
  return (
    <input
      type={type}
      className={cn(
        'border-input flex h-8 w-full min-w-0 rounded-md border bg-background px-3 py-1 text-sm transition-colors duration-150',
        'placeholder:text-muted-foreground',
        'focus-visible:border-primary aria-invalid:border-destructive',
        'disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}

export { Input }
