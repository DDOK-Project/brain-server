type WorkspaceLoaderProps = {
  label?: string
  fullPage?: boolean
}

export default function WorkspaceLoader({
  label = 'Loading workspace',
  fullPage = false,
}: WorkspaceLoaderProps) {
  return (
    <div
      className={fullPage ? 'workspace-loader workspace-loader--full' : 'workspace-loader'}
      role="status"
    >
      <span className="workspace-loader__spinner" aria-hidden="true" />
      <span className="workspace-loader__label">{label}</span>
    </div>
  )
}