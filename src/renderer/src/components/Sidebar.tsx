import {
  ArrowLeftRight,
  Boxes,
  Car,
  Camera,
  ClipboardCheck,
  Gauge,
  FolderKanban,
  Package,
  Settings,
  LogOut,
  MapPin,
  Tags
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { BrandLogo } from '@/components/BrandLogo'
import type { Project } from '@shared/ipc'
import { signOut } from '@/auth/supabaseClient'

export type ViewTab =
  | 'valuable'
  | 'dashboard'
  | 'items'
  | 'projects'
  | 'item-units'
  | 'photo-log'
  | 'vehicles'
  | 'settings'
  | 'transfers'
  | 'handovers'
  | 'handover-flow'
  | 'project-photos'

const VIEW_GROUPS: { label: string; views: { tab: ViewTab; label: string; icon: typeof Gauge }[] }[] = [
  { label: 'Inventory', views: [
    { tab: 'dashboard', label: 'Dashboard', icon: Gauge },
    { tab: 'items', label: 'Items', icon: Package },
    { tab: 'item-units', label: 'Item units', icon: Boxes },
    { tab: 'valuable', label: 'Valuable units', icon: ClipboardCheck }
  ] },
  { label: 'Operations', views: [
    { tab: 'projects', label: 'Projects', icon: FolderKanban },
    { tab: 'vehicles', label: 'Vehicles', icon: Car },
    { tab: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
    { tab: 'handovers', label: 'Handovers', icon: ClipboardCheck },
    { tab: 'photo-log', label: 'Photo Log', icon: Camera }
  ] }
]

interface SidebarProps {
  activeTab: ViewTab
  onSelectView: (tab: ViewTab) => void
  itemCount: number | null
  projects: Project[]
  categories: string[]
  onSelectProject: (projectId: number) => void
  onSelectCategory: (category: string) => void
}

function SectionLabel({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="mb-1 px-4 pt-4 text-label font-semibold text-muted-foreground first:pt-2">
      {children}
    </div>
  )
}

function NavRow({
  active,
  onClick,
  icon,
  label,
  badge
}: {
  active: boolean
  onClick: () => void
  icon?: React.ReactNode
  label: string
  badge?: number | string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'mx-2 flex min-h-8 w-[calc(100%-16px)] shrink-0 items-center gap-2 rounded-md border-s-2 border-transparent px-2.5 py-1.5 text-left text-sm font-medium transition-colors',
        active
          ? 'border-s-primary bg-selected font-semibold text-accent-foreground'
          : 'text-foreground hover:bg-accent hover:text-accent-foreground'
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      {badge !== undefined && (
        <span
          className={cn(
            'ml-auto shrink-0 rounded-full px-1.5 text-xs tabular-nums',
            active ? 'bg-background text-accent-foreground' : 'bg-accent text-muted-foreground'
          )}
        >
          {badge}
        </span>
      )}
    </button>
  )
}

/**
 * Finder-style left sidebar: fixed sections of navigation. "Views" switches
 * the main tab; "Projects" / "Categories" are live shortcuts into a
 * pre-filtered Item Units / Dashboard view (see App.tsx's seed-filter props)
 * — kept data-driven so the list never goes stale as projects/items change.
 */
export function Sidebar({
  activeTab,
  onSelectView,
  itemCount,
  projects,
  categories,
  onSelectProject,
  onSelectCategory
}: SidebarProps): React.JSX.Element {
  const activeProjects = projects.filter((p) => p.status === 'active')

  return (
    <nav aria-label="Inventory navigation" className="flex h-full flex-col overflow-y-auto border-b bg-chrome py-2 md:border-r md:border-b-0">
      <div className="mx-2 mb-2 hidden shrink-0 border-b px-2 pb-2 md:block">
        <BrandLogo className="mx-auto w-44 max-w-full" />
      </div>
      {VIEW_GROUPS.map(({ label, views }) => (
        <div key={label}>
          <SectionLabel>{label}</SectionLabel>
          {views.map(({ tab, label, icon: Icon }) => (
            <NavRow
              key={tab}
              active={activeTab === tab}
              onClick={() => onSelectView(tab)}
              icon={<Icon aria-hidden="true" size={16} strokeWidth={1.5} className="shrink-0" />}
              label={label}
              badge={tab === 'dashboard' ? itemCount ?? undefined : tab === 'projects' && itemCount !== null ? activeProjects.length : undefined}
            />
          ))}
        </div>
      ))}

      {activeProjects.length > 0 && (
        <>
          <SectionLabel>Active projects</SectionLabel>
          {activeProjects.map((project) => (
            <NavRow
              key={project.id}
              active={false}
              onClick={() => onSelectProject(project.id)}
              icon={<MapPin aria-hidden="true" size={15} className="shrink-0 text-muted-foreground" />}
              label={project.name}
            />
          ))}
        </>
      )}

      {categories.length > 0 && (
        <>
          <SectionLabel>Categories</SectionLabel>
          {categories.map((category) => (
            <NavRow
              key={category}
              active={false}
              onClick={() => onSelectCategory(category)}
              icon={<Tags aria-hidden="true" size={15} className="shrink-0 text-muted-foreground" />}
              label={category}
            />
          ))}
        </>
      )}

      <div className="mt-auto shrink-0 border-t pt-2 pb-1">
        <NavRow active={activeTab === 'settings'} onClick={() => onSelectView('settings')} label="Settings" icon={<Settings aria-hidden="true" size={16} className="shrink-0" />} />
        <button
          onClick={() => signOut()}
          className="mx-2 flex min-h-8 w-[calc(100%-16px)] items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent"
        >
          <LogOut size={16} strokeWidth={1.5} />
          <span>Sign Out</span>
        </button>
      </div>
    </nav>
  )
}
