export function PhotoReadError({ error, retry }: { error: string; retry: () => void }): React.JSX.Element {
  return <div className="max-w-48 text-xs text-destructive">
    <p role="alert">{error}</p>
    <button type="button" onClick={retry} className="mt-1 min-h-6 text-left font-medium text-primary underline">Retry photo</button>
  </div>
}
