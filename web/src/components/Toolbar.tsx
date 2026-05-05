import type { ViewMode } from '../types'

interface Props {
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  filePath: string | null
  onDelete: () => void
}

const MODES: ViewMode[] = ['source', 'split', 'preview']

export function Toolbar({ viewMode, onViewModeChange, filePath, onDelete }: Props) {
  return (
    <div className="toolbar">
      <div className="mode-group">
        {MODES.map(mode => (
          <button
            key={mode}
            className={`mode-btn ${viewMode === mode ? 'is-active' : ''}`}
            onClick={() => onViewModeChange(mode)}
          >
            {mode[0].toUpperCase() + mode.slice(1)}
          </button>
        ))}
      </div>

      {filePath && (
        <span className="toolbar-file-path">{filePath}</span>
      )}

      <div className="toolbar-spacer" />

      {filePath && (
        <button className="btn btn-danger" onClick={onDelete} title="Delete file">
          Delete
        </button>
      )}
    </div>
  )
}
