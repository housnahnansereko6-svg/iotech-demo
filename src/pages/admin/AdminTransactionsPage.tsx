import { useState } from 'react'
import { useAction, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { Loader2, RefreshCw, RotateCcw } from 'lucide-react'
import {
  FilterSelect,
  SearchField,
  StatCard,
  StatusPill,
  TablePagination,
  paginate,
} from '@/components/AdminTableControls'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '../../../convex/_generated/api'
import type { Doc, Id } from '../../../convex/_generated/dataModel'
import { Link } from '../../navigation/RouterContext'
import { blogDetailsPath } from '../../navigation/paths'

type TxStatus = Doc<'transactions'>['status']
type Currency = Doc<'transactions'>['currency']

const STATUS_PILL: Record<TxStatus, { label: string; pill: string; dot: string }> = {
  completed: { label: 'Completed', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  processing: { label: 'Awaiting PIN', pill: 'border-blue-200 bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  pending: { label: 'Pending', pill: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  failed: { label: 'Failed', pill: 'border-red-200 bg-red-50 text-red-700', dot: 'bg-red-500' },
}

// 'Nov 21, 2026' on one line and '14:05' under it.
function formatDateParts(timestamp: number) {
  const date = new Date(timestamp)
  return {
    day: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
  }
}

function formatMoney(currency: string, amount: number) {
  return `${currency} ${amount.toLocaleString('en-US')}`
}

// '256772123456' -> '+256 772 123 456'. Test numbers ('0111777770') are shown as stored.
function formatPhone(stored: string) {
  const match = /^256(\d{3})(\d{3})(\d{3})$/.exec(stored)
  return match ? `+256 ${match[1]} ${match[2]} ${match[3]}` : stored
}

export function AdminTransactionsPage() {
  // Newest first, each with its post's title. undefined while loading; updates live.
  const transactions = useQuery(api.transactions.listForAdmin)
  const checkCollectionStatus = useAction(api.iotecPay.iotecPayActions.checkCollectionStatus)

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | TxStatus>('all')
  const [currency, setCurrency] = useState<'all' | Currency>('all')
  const [perPage, setPerPage] = useState<number>(10)
  const [page, setPage] = useState(1)
  const [checkingId, setCheckingId] = useState<Id<'transactions'> | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Summary numbers.
  const revenue = new Map<Currency, number>()
  let completed = 0
  let inProgress = 0
  let failed = 0
  for (const t of transactions ?? []) {
    if (t.status === 'completed') {
      completed++
      revenue.set(t.currency, (revenue.get(t.currency) ?? 0) + t.amount)
    } else if (t.status === 'failed') {
      failed++
    } else {
      inProgress++
    }
  }
  const revenueText =
    revenue.size === 0
      ? '0'
      : [...revenue].map(([cur, amount]) => formatMoney(cur, amount)).join(' + ')

  const query = search.trim().toLowerCase()
  const filtered = (transactions ?? []).filter(
    (t) =>
      (status === 'all' || t.status === status) &&
      (currency === 'all' || t.currency === currency) &&
      (query === '' ||
        t.payerEmail.includes(query) ||
        t.payerPhoneNumber.includes(query.replace(/\D/g, '') || query) ||
        (t.blogTitle ?? '').toLowerCase().includes(query) ||
        (t.externalId ?? '').toLowerCase().includes(query)),
  )
  const { pageCount, currentPage, start, pageRows } = paginate(filtered, page, perPage)

  const hasFilters = search !== '' || status !== 'all' || currency !== 'all'

  function resetFilters() {
    setSearch('')
    setStatus('all')
    setCurrency('all')
    setPage(1)
  }

  // Asks iotec for the latest status of one open payment; the table updates by itself.
  async function refreshStatus(id: Id<'transactions'>) {
    setCheckingId(id)
    setError(null)
    try {
      await checkCollectionStatus({ transactionId: id })
    } catch (err) {
      setError(
        err instanceof ConvexError && typeof err.data === 'string'
          ? err.data
          : 'Couldn’t reach iotecPay to check this payment. Please try again.',
      )
    } finally {
      setCheckingId(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
      {/* Title row */}
      <div className="border-b border-border pb-5">
        <h1 className="font-serif text-4xl font-normal tracking-tight text-foreground">Transactions</h1>
        <p className="mt-3 text-xs text-muted-foreground">
          Monitor reader contributions, Mobile Money settlements, and revenue records.
        </p>
      </div>

      {/* Summary cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Collected"
          badge={<StatusPill label="Settled" {...pillColors('completed')} className="rounded-full text-[0.62rem]" />}
          value={transactions === undefined ? undefined : revenueText}
          valueClassName="text-2xl text-foreground"
          caption={`from ${completed} completed ${completed === 1 ? 'payment' : 'payments'}`}
          className="border-border bg-gradient-to-br from-card via-card to-emerald-50/70"
        />
        <StatCard
          title="In progress"
          badge={<StatusPill label="Awaiting approval" {...pillColors('processing')} className="rounded-full text-[0.62rem]" />}
          value={transactions === undefined ? undefined : inProgress}
          valueClassName="text-blue-800"
          caption="waiting for the reader’s PIN"
          className="border-blue-200 bg-gradient-to-br from-card via-card to-blue-50/70"
        />
        <StatCard
          title="Failed"
          badge={<StatusPill label="Declined / Expired" {...pillColors('failed')} className="rounded-full text-[0.62rem]" />}
          value={transactions === undefined ? undefined : failed}
          valueClassName="text-foreground"
          caption="did not go through"
          className="border-border bg-gradient-to-br from-card via-card to-stone-100/80"
        />
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {/* Filters + table */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex flex-col gap-2 p-4 lg:flex-row lg:items-center">
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v)
              setPage(1)
            }}
            placeholder="Search by email, phone, blog or reference..."
          />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <FilterSelect
              label="Status"
              value={status}
              onChange={(v) => {
                setStatus(v as 'all' | TxStatus)
                setPage(1)
              }}
              className="sm:w-36"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="processing">Awaiting PIN</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </FilterSelect>
            <FilterSelect
              label="Currency"
              value={currency}
              onChange={(v) => {
                setCurrency(v as 'all' | Currency)
                setPage(1)
              }}
            >
              <option value="all">All Currencies</option>
              <option value="UGX">UGX</option>
              <option value="ITX">ITX (test)</option>
            </FilterSelect>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={resetFilters}
              disabled={!hasFilters}
              aria-label="Reset filters"
              title="Reset filters"
              className="justify-self-start text-muted-foreground"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>
        </div>

        {/* overflow-x-auto: on narrow screens the table scrolls sideways instead of squashing. */}
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full min-w-[56rem] text-left">
            <thead className="border-b border-border text-[0.65rem] tracking-[0.1em] text-foreground/70 uppercase">
              <tr>
                <th scope="col" className="w-32 px-4 py-3.5 font-medium">Date</th>
                <th scope="col" className="px-4 py-3.5 font-medium">Reader</th>
                <th scope="col" className="px-4 py-3.5 font-medium">Blog</th>
                <th scope="col" className="w-32 px-4 py-3.5 text-right font-medium">Amount</th>
                <th scope="col" className="w-36 px-4 py-3.5 font-medium">Status</th>
                <th scope="col" className="w-36 px-4 py-3.5 font-medium">Reference</th>
                <th scope="col" className="w-16 px-4 py-3.5 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {transactions === undefined ? (
                [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <Skeleton className="h-8 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center text-sm text-muted-foreground">
                    {transactions.length === 0
                      ? 'No payments yet. They’ll appear here as soon as a reader pays for a post.'
                      : 'No transactions match these filters.'}
                  </td>
                </tr>
              ) : (
                pageRows.map((t) => {
                  const { day, time } = formatDateParts(t._creationTime)
                  const pill = STATUS_PILL[t.status]
                  const isOpen = t.status === 'pending' || t.status === 'processing'
                  const checking = checkingId === t._id
                  return (
                    <tr key={t._id} className="align-top transition-colors hover:bg-secondary/40">
                      <td className="px-4 py-4 text-xs whitespace-nowrap text-muted-foreground">
                        <time dateTime={new Date(t._creationTime).toISOString()}>
                          {day}
                          <span className="mt-0.5 block text-[0.68rem] text-muted-foreground/80">{time}</span>
                        </time>
                      </td>
                      <td className="px-4 py-4">
                        <p className="max-w-[14rem] truncate text-xs text-foreground" title={t.payerEmail}>
                          {t.payerEmail}
                        </p>
                        <p className="mt-0.5 font-mono text-[0.68rem] text-muted-foreground">
                          {formatPhone(t.payerPhoneNumber)}
                        </p>
                      </td>
                      <td className="px-4 py-4">
                        {t.blogTitle && t.blogSlug ? (
                          <Link
                            to={blogDetailsPath(t.blogSlug)}
                            className="line-clamp-2 font-serif text-[0.9rem] text-foreground underline-offset-4 hover:underline"
                          >
                            {t.blogTitle}
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Deleted post</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right text-xs font-medium whitespace-nowrap text-foreground tabular-nums">
                        {formatMoney(t.currency, t.amount)}
                        {t.currency === 'ITX' && (
                          <span className="mt-0.5 block text-[0.62rem] font-normal text-muted-foreground">test</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <StatusPill label={pill.label} pill={pill.pill} dot={pill.dot} />
                        {t.statusMessage && (
                          <p className="mt-1 line-clamp-2 max-w-[10rem] text-[0.65rem] text-muted-foreground" title={t.statusMessage}>
                            {t.statusMessage}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        {t.externalId ? (
                          <span className="block max-w-[8rem] truncate font-mono text-[0.68rem] text-muted-foreground" title={t.externalId}>
                            {t.externalId}
                          </span>
                        ) : (
                          <span className="text-[0.68rem] text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        {isOpen && (
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={checking}
                              onClick={() => void refreshStatus(t._id)}
                              aria-label={`Check payment status for ${t.payerEmail}`}
                              title="Check status with iotecPay"
                              className="text-muted-foreground hover:text-foreground"
                            >
                              {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          total={filtered.length}
          start={start}
          shown={pageRows.length}
          page={currentPage}
          pageCount={pageCount}
          perPage={perPage}
          noun="transactions"
          onPageChange={setPage}
          onPerPageChange={(n) => {
            setPerPage(n)
            setPage(1)
          }}
        />
      </div>
    </div>
  )
}

function pillColors(status: TxStatus) {
  const { pill, dot } = STATUS_PILL[status]
  return { pill, dot }
}
