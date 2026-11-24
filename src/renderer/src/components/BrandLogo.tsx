import diginextLogo from '../../../shared/assets/diginext-logo.png'
import { cn } from '@/lib/utils'

export function BrandLogo({ className }: { className?: string }): React.JSX.Element {
  return (
    // The supplied artwork is centered in a square with transparent padding.
    <span className={cn('relative block aspect-[4/1] shrink-0 overflow-hidden', className)}>
      <img
        src={diginextLogo}
        alt="Diginext Scandinavia"
        width={1080}
        height={1080}
        className="absolute top-1/2 left-0 w-full -translate-y-1/2"
      />
    </span>
  )
}
