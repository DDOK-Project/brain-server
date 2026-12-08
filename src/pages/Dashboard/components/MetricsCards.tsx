export const labels = [
  'Connect',
  'Accept',
  'Upload',
  'Balance',
  'Earning',
  'Account',
] as const

type MetricLabel = (typeof labels)[number]

export type MetricAmounts = Partial<Record<MetricLabel, number | undefined>>

type MetricCardsProps = {
  amounts: MetricAmounts
  loading?: boolean
}

const formatAmount = new Intl.NumberFormat()

export default function MetricCards({
  amounts,
  loading = false,
}: MetricCardsProps) {
  return (
    <div className="metric-cards" role="group" aria-label="Dashboard metrics">
      {labels.map((label) => {
        const isLoading = loading && (label === 'Connect' || label === 'Accept')
        const amount = amounts[label]
        const displayValue = isLoading || amount === undefined
          ? '—'
          : formatAmount.format(amount)

        return (
          <div key={label} className="metric-card" aria-busy={isLoading}>
            <span className="metric-label">{label}</span>
            <strong className="metric-value">
              <span
                key={isLoading ? 'loading' : `value:${displayValue}`}
                className="workspace-metric-value"
                data-loading={isLoading}
              >
                {displayValue}
              </span>
            </strong>
          </div>
        )
      })}
    </div>
  )
}