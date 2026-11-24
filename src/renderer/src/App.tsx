import { ValuableUnitsPage } from './pages/ValuableUnitsPage'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Menu } from 'lucide-react'
import { Toaster } from 'sonner'
import type { Item, Project } from '@shared/ipc'
import { AuthGate } from './auth/AuthGate'
import { Sidebar, type ViewTab } from './components/Sidebar'
import { DashboardPage } from './pages/DashboardPage'
import { ItemsPage } from './pages/ItemsPage'
import { ItemUnitsPage } from './pages/ItemUnitsPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { VehiclesPage } from './pages/VehiclesPage'
import { SettingsPage } from './pages/SettingsPage'
import { TransferLogPage } from './pages/TransferLogPage'
import { HandoverPage } from './pages/HandoverPage'
import { HandoverFlowPage } from './pages/HandoverFlowPage'
import { PhotoLogPage } from './pages/PhotoLogPage'
import { ProjectPhotosPage } from './pages/ProjectPhotosPage'
import { Button } from './components/ui/button'
import { BrandLogo } from './components/BrandLogo'
import { cn } from './lib/utils'

function App() {
  return <AuthGate><InventoryApp /></AuthGate>
}

function InventoryApp() {
  const [activeTab, setActiveTab] = useState<ViewTab>('dashboard')
  const [navigationOpen, setNavigationOpen] = useState(false)
  const main = useRef<HTMLElement>(null)

  // Lightweight summary data the shell (sidebar badges, status bar) needs —
  // independent from each page's own data fetching so the shell doesn't have
  // to reach into page-local state. Re-fetched on tab changes, which covers
  // the common "I edited something, then switched views" case without wiring
  // a global cache/event-bus for what's fundamentally cosmetic chrome.
  const [summary, setSummary] = useState<{ items: Item[]; projects: Project[]; unitCount: number } | null>(null)
  const [summaryUnavailable, setSummaryUnavailable] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([window.api.items.list(), window.api.projects.list(), window.api.itemUnits.list()]).then(
      ([items, projects, units]) => {
        if (!cancelled) {
          setSummary({ items, projects, unitCount: units.length })
          setSummaryUnavailable(false)
        }
      }
    ).catch(() => {
      if (!cancelled) setSummaryUnavailable(true)
    })
    return () => {
      cancelled = true
    }
  }, [activeTab])

  const categories = useMemo(
    () => Array.from(new Set(summary?.items.map((item) => item.category))).sort(),
    [summary]
  )

  function navigate(tab: ViewTab): void {
    setActiveTab(tab)
    if (navigationOpen) {
      setNavigationOpen(false)
      main.current?.focus()
    }
  }

  // Counter-based "signals" rather than booleans: lets the same action (e.g.
  // selecting the same sidebar project twice) re-trigger the target page's
  // effect even though the value "didn't change".
  const [categorySeed, setCategorySeed] = useState<{ category: string; nonce: number } | null>(null)
  const [projectSeed, setProjectSeed] = useState<{ projectId: number; nonce: number } | null>(null)

  function handleSelectProject(projectId: number): void {
    navigate('item-units')
    setProjectSeed((prev) => ({ projectId, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const [handoverProjectSeed, setHandoverProjectSeed] = useState<{
    projectId: number
    nonce: number
  } | null>(null)

  function handleStartHandover(projectId: number): void {
    setActiveTab('handover-flow')
    setHandoverProjectSeed((prev) => ({ projectId, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const [projectPhotosSeed, setProjectPhotosSeed] = useState<{
    projectId: number
    nonce: number
  } | null>(null)

  function handleViewProjectPhotos(projectId: number): void {
    setActiveTab('project-photos')
    setProjectPhotosSeed((prev) => ({ projectId, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  function handleSelectCategory(category: string): void {
    navigate('dashboard')
    setCategorySeed((prev) => ({ category, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const summaryLabels: Partial<Record<ViewTab, string>> = summary ? {
    dashboard: `${summary.items.length} items`,
    items: `${summary.items.length} items`,
    projects: `${summary.projects.length} projects`,
    'item-units': `${summary.unitCount} units`
  } : {}
  const footer = summaryUnavailable ? 'Inventory summary unavailable' : summaryLabels[activeTab]

  return (
    <>
      <Toaster className="inventory-toaster" position="bottom-right" richColors closeButton />
      <div className="flex h-screen flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-chrome px-3 py-2 md:hidden">
          <Button
            variant="outline"
            aria-expanded={navigationOpen}
            aria-controls="inventory-navigation"
            onClick={() => setNavigationOpen((open) => !open)}
          >
            <Menu aria-hidden="true" /> Navigation
          </Button>
          <BrandLogo className="w-32" />
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div
            id="inventory-navigation"
            className={cn('min-h-0 shrink-0 md:block md:w-56', navigationOpen ? 'h-[min(42vh,28rem)] md:h-auto' : 'hidden')}
          >
            <Sidebar
              activeTab={activeTab}
              onSelectView={navigate}
              itemCount={summary?.items.length ?? null}
              projects={summary?.projects ?? []}
              categories={categories}
              onSelectProject={handleSelectProject}
              onSelectCategory={handleSelectCategory}
            />
          </div>

          <main ref={main} tabIndex={-1} aria-label="Inventory workspace" className="min-h-0 min-w-0 flex-1 overflow-hidden bg-background">
            {activeTab === 'valuable' && <div className="h-full overflow-y-auto p-3.5"><ValuableUnitsPage /></div>}
            {activeTab === 'dashboard' && <DashboardPage categorySeed={categorySeed} />}
            {activeTab === 'items' && (
              <div className="h-full overflow-y-auto p-3.5">
                <ItemsPage />
              </div>
            )}
            {activeTab === 'projects' && (
              <div className="h-full overflow-y-auto p-3.5">
                <ProjectsPage
                  onStartHandover={handleStartHandover}
                  onViewProjectPhotos={handleViewProjectPhotos}
                />
              </div>
            )}
            {activeTab === 'item-units' && (
              <div className="h-full overflow-y-auto p-3.5">
                <ItemUnitsPage projectSeed={projectSeed} />
              </div>
            )}
            {activeTab === 'photo-log' && (
              <div className="h-full overflow-y-auto p-3.5">
                <PhotoLogPage />
              </div>
            )}
            {activeTab === 'transfers' && (
              <div className="h-full overflow-y-auto p-3.5">
                <TransferLogPage />
              </div>
            )}
            {activeTab === 'handovers' && (
              <div className="h-full overflow-y-auto p-3.5">
                <HandoverPage onNewHandover={() => setActiveTab('handover-flow')} />
              </div>
            )}
            {activeTab === 'handover-flow' && (
              <div className="h-full overflow-y-auto p-3.5">
                <HandoverFlowPage projectSeed={handoverProjectSeed} />
              </div>
            )}
            {activeTab === 'project-photos' && (
              <div className="h-full overflow-y-auto p-3.5">
                <ProjectPhotosPage
                  projectSeed={projectPhotosSeed}
                  onBack={() => setActiveTab('projects')}
                />
              </div>
            )}
            {activeTab === 'vehicles' && (
              <div className="h-full overflow-y-auto p-3.5">
                <VehiclesPage />
              </div>
            )}
            {activeTab === 'settings' && (
              <div className="h-full overflow-y-auto p-3.5">
                <SettingsPage />
              </div>
            )}
          </main>
        </div>

        {footer && <footer className="shrink-0 border-t bg-chrome px-4 py-1 text-xs text-muted-foreground">{footer}</footer>}
      </div>
    </>
  )
}

export default App
