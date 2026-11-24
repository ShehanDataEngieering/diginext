import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const mergeClasses = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': ['text-label', 'text-section', 'text-page', 'text-metric'],
    },
  },
})

// Standard shadcn/ui helper: lets components accept a `className` prop and
// merge it with their own Tailwind classes without specificity fights
// Keep the desktop's custom text sizes in the same group as built-in sizes.
export function cn(...inputs: ClassValue[]): string {
  return mergeClasses(clsx(inputs))
}
