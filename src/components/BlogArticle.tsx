import type { ReactNode } from 'react'
import { Clock } from 'lucide-react'
import type { Doc } from '../../convex/_generated/dataModel'

// The fields the article header needs. coverImageUrl is already resolved by the server
// (an uploaded file's URL or a plain URL), or null when the post has no cover.
export type BlogArticlePost = Pick<
  Doc<'blogs'>,
  'category' | 'subscriptionMode' | 'price' | 'updatedAt' | 'readTime' | 'title' | 'subtitle' | 'coverImageData'
> & { coverImageUrl: string | null }

// Turns a timestamp into 'Oct 28, 2026'.
export function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// The article layout shared by the public Blog Details page and the admin Preview page:
// `top` sits above the header (e.g. a back button), `children` is the body.
export function BlogArticle({
  post,
  top,
  children,
}: {
  post: BlogArticlePost
  top?: ReactNode
  children: ReactNode
}) {
  const isFree = post.subscriptionMode === 'free'

  return (
    <article className="mx-auto w-full max-w-3xl py-12">
      {top}

      <header className="mt-10">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-secondary px-2.5 py-0.5">{post.category}</span>
          <span
            className={
              isFree
                ? 'rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700'
                : 'rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700'
            }
          >
            {isFree
              ? 'Free'
              : `Paid · ${post.price.currency} ${post.price.amount.toLocaleString('en-US')}`}
          </span>
          <span className="ml-1 inline-flex items-center gap-1.5">
            <Clock aria-hidden="true" className="size-3.5" />
            <time dateTime={new Date(post.updatedAt).toISOString()}>{formatDate(post.updatedAt)}</time>
            <span aria-hidden="true">·</span>
            {post.readTime}
          </span>
        </div>

        <h1 className="mt-5 font-serif text-4xl leading-tight font-normal tracking-tight text-foreground sm:text-5xl">
          {post.title}
        </h1>

        <p className="mt-5 text-lg leading-relaxed text-foreground/75">{post.subtitle}</p>
      </header>

      {post.coverImageUrl && (
        <figure className="mt-10">
          <img
            src={post.coverImageUrl}
            alt={post.coverImageData.alt}
            className="aspect-[16/9] w-full rounded-xl border border-border bg-muted object-cover"
          />
          {post.coverImageData.caption && (
            <figcaption className="mt-2 text-center text-xs text-muted-foreground">
              {post.coverImageData.caption}
            </figcaption>
          )}
        </figure>
      )}

      {children}
    </article>
  )
}
