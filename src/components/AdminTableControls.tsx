import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// Pieces shared by the admin list pages (Blogs, Transactions): summary cards, a search
// box, dropdown filters, a coloured status pill and the pagination footer.

export const PER_PAGE_OPTIONS = [5, 10, 20, 50] as const

// A small rounded label with a coloured dot, e.g. "• Published".
export function StatusPill({ label, pill, dot, className }: { label: ReactNode; pill: string; dot: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[0.68rem] font-medium whitespace-nowrap',
        pill,
        className,
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      {label}
    </span>
  )
}

// One summary card: a title + badge on top, a big number and a caption below.
// `value` undefined = still loading.
export function StatCard({
  title,
  badge,
  value,
  caption,
  className,
  valueClassName,
}: {
  title: string
  badge: ReactNode
  value: ReactNode | undefined
  caption: ReactNode
  className?: string
  valueClassName?: string
}) {
  return (
    <div className={cn('rounded-2xl border px-5 py-5 shadow-xs', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.68rem] font-medium tracking-[0.12em] text-foreground/80 uppercase">{title}</p>
        {badge}
      </div>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {value === undefined ? (
          <Skeleton className="h-8 w-10" />
        ) : (
          <span className={cn('font-serif text-3xl leading-none tabular-nums', valueClassName)}>{value}</span>
        )}
        <span className="text-xs text-muted-foreground">{caption}</span>
      </p>
    </div>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <label className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-input bg-background px-3 text-xs transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20">
      <Search aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="sr-only">{placeholder}</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-full w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
      />
    </label>
  )
}

// A native <select> styled like the design: keyboard and screen-reader friendly for free,
// and it opens the phone's own picker on mobile.
export function FilterSelect({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('relative sm:w-32', className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer appearance-none truncate rounded-lg border border-input bg-background pr-8 pl-3 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

// "Showing 1 to 5 of 9 <noun>", a rows-per-page picker and page buttons.
export function TablePagination({
  total,
  start,
  shown,
  page,
  pageCount,
  perPage,
  noun,
  onPageChange,
  onPerPageChange,
}: {
  total: number
  start: number // index of the first row on this page
  shown: number // rows on this page
  page: number
  pageCount: number
  perPage: number
  noun: string
  onPageChange: (page: number) => void
  onPerPageChange: (perPage: number) => void
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p>
          Showing <strong className="font-semibold text-foreground">{total === 0 ? 0 : start + 1}</strong> to{' '}
          <strong className="font-semibold text-foreground">{start + shown}</strong> of{' '}
          <strong className="font-semibold text-foreground">{total}</strong> {noun}
        </p>
        <label className="flex items-center gap-2 text-[0.68rem]">
          Per page:
          <select
            value={perPage}
            onChange={(e) => onPerPageChange(Number(e.target.value))}
            className="h-7 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            {PER_PAGE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="Pagination" className="flex items-center gap-1 self-end sm:self-auto">
        <PageButton onClick={() => onPageChange(page - 1)} disabled={page === 1} aria-label="Previous page">
          <ChevronLeft className="size-3.5" />
        </PageButton>
        {pageNumbers(page, pageCount).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="px-1">
              …
            </span>
          ) : (
            <PageButton
              key={n}
              onClick={() => onPageChange(n)}
              active={n === page}
              aria-label={`Page ${n}`}
              aria-current={n === page ? 'page' : undefined}
            >
              {n}
            </PageButton>
          ),
        )}
        <PageButton onClick={() => onPageChange(page + 1)} disabled={page === pageCount} aria-label="Next page">
          <ChevronRight className="size-3.5" />
        </PageButton>
      </nav>
    </div>
  )
}

// Splits `rows` into pages. Clamps `page` so a filter that shrinks the list
// never leaves you on a page that no longer exists.
export function paginate<T>(rows: T[], page: number, perPage: number) {
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * perPage
  return { pageCount, currentPage, start, pageRows: rows.slice(start, start + perPage) }
}

function PageButton({
  active = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex size-7 items-center justify-center rounded-md text-xs tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-40',
        active ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground hover:bg-secondary',
        className,
      )}
    />
  )
}

// Which page numbers to show: all of them when there are few, otherwise the first, the last
// and the ones around the current page, with null marking a "…" gap. e.g. 1 … 4 5 6 … 12
function pageNumbers(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages = new Set([1, total, current - 1, current, current + 1])
  const sorted = [...pages].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const result: (number | null)[] = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) result.push(null)
    result.push(n)
  })
  return result
}
