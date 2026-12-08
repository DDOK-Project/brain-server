import './TablePagination.css'

type TablePaginationProps = {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
  label: string
  disabled?: boolean
}

export default function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  label,
  disabled = false,
}: TablePaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.max(0, Math.min(page, pageCount - 1))
  const first = currentPage * pageSize + 1
  const last = Math.min((currentPage + 1) * pageSize, total)

  if (!onPageSizeChange && pageCount === 1 && page === 0) return null

  return (
    <nav className="table-pagination" aria-label={label}>
      <div className="table-pagination__summary">
        {onPageSizeChange && (
          <label className="table-pagination__size">
            Rows per page
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
        )}

        <span className="table-pagination__range">
          {total === 0 ? '0 results' : `${first}–${last} of ${total}`}
        </span>
      </div>

      <div className="table-pagination__controls">
        <button
          type="button"
          disabled={disabled || currentPage === 0}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Previous
        </button>
        <span className="table-pagination__page">
          Page {currentPage + 1} of {pageCount}
        </span>
        <button
          type="button"
          disabled={disabled || currentPage + 1 >= pageCount}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  )
}