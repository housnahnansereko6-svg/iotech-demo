import { useState } from 'react'
import { useQuery } from 'convex/react'
import { Eye, Plus, RotateCcw, SquarePen, Star } from 'lucide-react'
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
import { formatDate } from '@/components/BlogArticle'
import { api } from '../../../convex/_generated/api'
import type { Doc } from '../../../convex/_generated/dataModel'
import { useNavigate } from '../../navigation/RouterContext'
import { PATHS, editBlogPath, previewBlogPath } from '../../navigation/paths'

type BlogStatus = Doc<'blogs'>['status']
type Tier = Doc<'blogs'>['subscriptionMode']

const STATUS_PILL: Record<BlogStatus, { label: string; pill: string; dot: string }> = {
  published: { label: 'Published', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  draft: { label: 'Draft', pill: 'border-orange-200 bg-orange-50 text-orange-700', dot: 'bg-red-500' },
  archived: { label: 'Archived', pill: 'border-stone-200 bg-stone-100 text-stone-600', dot: 'bg-stone-500' },
}

// The three summary cards at the top.
const STAT_CARDS: {
  status: BlogStatus
  title: string
  badge: string
  caption: string
  card: string
  number: string
}[] = [
  {
    status: 'published',
    title: 'Published',
    badge: 'Live & Dispatched',
    caption: 'blogs in circulation',
    card: 'border-border bg-gradient-to-br from-card via-card to-emerald-50/70',
    number: 'text-foreground',
  },
  {
    status: 'draft',
    title: 'Drafts',
    badge: 'In Editorial Review',
    caption: 'awaiting lead peer sign-off',
    card: 'border-amber-300 bg-gradient-to-br from-card via-card to-amber-50/70',
    number: 'text-red-800',
  },
  {
    status: 'archived',
    title: 'Archived',
    badge: 'Deprecating / Retired',
    caption: 'retracted to permanent cold vault',
    card: 'border-border bg-gradient-to-br from-card via-card to-stone-100/80',
    number: 'text-foreground',
  },
]

export function AdminBlogsPage() {
  const navigate = useNavigate()
  // Every post, drafts included, newest first. undefined while loading; updates live.
  const blogs = useQuery(api.blogs.listForAdmin)
  const categories = useQuery(api.categories.list)

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [tier, setTier] = useState<'all' | Tier>('all')
  const [status, setStatus] = useState<'all' | BlogStatus>('all')
  const [perPage, setPerPage] = useState<number>(5)
  const [page, setPage] = useState(1)

  const counts: Record<BlogStatus, number> = { published: 0, draft: 0, archived: 0 }
  for (const blog of blogs ?? []) counts[blog.status]++

  const query = search.trim().toLowerCase()
  const filtered = (blogs ?? []).filter(
    (blog) =>
      (query === '' || blog.title.toLowerCase().includes(query)) &&
      (category === 'all' || blog.category === category) &&
      (tier === 'all' || blog.subscriptionMode === tier) &&
      (status === 'all' || blog.status === status),
  )

  const { pageCount, currentPage, start, pageRows } = paginate(filtered, page, perPage)

  const hasFilters = search !== '' || category !== 'all' || tier !== 'all' || status !== 'all'

  function resetFilters() {
    setSearch('')
    setCategory('all')
    setTier('all')
    setStatus('all')
    setPage(1)
  }

  // Also list categories only used by existing posts, in case one isn't in the table.
  const categoryNames = Array.from(
    new Set([...(categories ?? []).map((c) => c.name), ...(blogs ?? []).map((b) => b.category)]),
  ).sort((a, b) => a.localeCompare(b))

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
      {/* Title row */}
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-4xl font-normal tracking-tight text-foreground">Blogs</h1>
          <p className="mt-3 text-xs text-muted-foreground">
            Manage archived blogs, editorial review drafts, and subscriber access tiers.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => navigate(PATHS.ADMIN_BLOG_CREATE)}
          className="self-start px-4 text-xs font-medium shadow-2xs sm:self-auto"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          Create New Blog
        </Button>
      </div>

      {/* Summary cards */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {STAT_CARDS.map((card) => {
          const pill = STATUS_PILL[card.status]
          return (
            <StatCard
              key={card.status}
              title={card.title}
              badge={<StatusPill label={card.badge} pill={pill.pill} dot={pill.dot} className="rounded-full text-[0.62rem]" />}
              value={blogs === undefined ? undefined : counts[card.status]}
              caption={card.caption}
              className={card.card}
              valueClassName={card.number}
            />
          )
        })}
      </div>

      {/* Filters + table */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex flex-col gap-2 p-4 lg:flex-row lg:items-center">
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v)
              setPage(1)
            }}
            placeholder="Search blogs by title..."
          />

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <FilterSelect
              label="Category"
              value={category}
              onChange={(v) => {
                setCategory(v)
                setPage(1)
              }}
            >
              <option value="all">All Categories</option>
              {categoryNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              label="Subscription tier"
              value={tier}
              onChange={(v) => {
                setTier(v as 'all' | Tier)
                setPage(1)
              }}
            >
              <option value="all">All Tiers</option>
              <option value="free">Free</option>
              <option value="paid">Paid</option>
            </FilterSelect>

            <FilterSelect
              label="Status"
              value={status}
              onChange={(v) => {
                setStatus(v as 'all' | BlogStatus)
                setPage(1)
              }}
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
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
          <table className="w-full min-w-[52rem] text-left">
            <thead className="border-b border-border text-[0.65rem] tracking-[0.1em] text-foreground/70 uppercase">
              <tr>
                <th scope="col" className="w-32 px-4 py-3.5 font-medium">Date</th>
                <th scope="col" className="px-4 py-3.5 font-medium">Title</th>
                <th scope="col" className="w-32 px-4 py-3.5 font-medium">Category</th>
                <th scope="col" className="w-32 px-4 py-3.5 font-medium">Subscription</th>
                <th scope="col" className="w-32 px-4 py-3.5 font-medium">Status</th>
                <th scope="col" className="w-24 px-4 py-3.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {blogs === undefined ? (
                [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-3">
                      <Skeleton className="h-8 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center text-sm text-muted-foreground">
                    {blogs.length === 0 ? 'No blogs yet. Create your first one.' : 'No blogs match these filters.'}
                  </td>
                </tr>
              ) : (
                pageRows.map((blog) => {
                  const pill = STATUS_PILL[blog.status]
                  return (
                    <tr key={blog._id} className="transition-colors hover:bg-secondary/40">
                      <td className="px-4 py-4 text-xs whitespace-nowrap text-muted-foreground">
                        <time dateTime={new Date(blog.updatedAt).toISOString()}>{formatDate(blog.updatedAt)}</time>
                      </td>
                      <td className="px-4 py-4">
                        <p className="line-clamp-2 font-serif text-[0.95rem] text-foreground">{blog.title}</p>
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-block rounded-md border border-blue-100 bg-blue-50 px-2 py-0.5 text-[0.68rem] font-medium whitespace-nowrap text-blue-700">
                          {blog.category}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        {blog.subscriptionMode === 'free' ? (
                          <span className="inline-block rounded-md border border-border bg-secondary px-2 py-0.5 text-[0.68rem] text-muted-foreground">
                            Free
                          </span>
                        ) : (
                          <span
                            title={`${blog.price.currency} ${blog.price.amount.toLocaleString('en-US')}`}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[0.68rem] font-medium text-amber-800"
                          >
                            <Star aria-hidden="true" className="size-3" />
                            Paid
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <StatusPill label={pill.label} pill={pill.pill} dot={pill.dot} />
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => navigate(editBlogPath(blog._id))}
                            aria-label={`Edit ${blog.title}`}
                            title="Edit"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <SquarePen className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => navigate(previewBlogPath(blog._id))}
                            aria-label={`Preview ${blog.title}`}
                            title="Preview"
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="size-4" />
                          </Button>
                        </div>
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
          noun="written blogs"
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
