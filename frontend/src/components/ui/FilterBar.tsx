export type FilterOption = {
  value: string
  label: string
  count?: number
}

type Props = {
  label: string
  options: FilterOption[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}

/** Compact, accessible segmented filter used by operational queues. */
export function FilterBar({ label, options, value, onChange, disabled = false }: Props) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-11 items-center gap-2 border px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.1em] transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'border-sofra-teal bg-sofra-teal text-sofra-ivory' : 'border-sofra-line bg-sofra-paper text-sofra-muted hover:border-sofra-teal/50 hover:text-sofra-teal'}`}
          >
            <span>{option.label}</span>
            {option.count !== undefined && <span className={`text-[0.68rem] tabular-nums ${active ? 'text-sofra-ivory/60' : 'text-sofra-muted/70'}`}>{option.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
