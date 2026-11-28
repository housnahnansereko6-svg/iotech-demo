import { useQuery } from 'convex/react'
import { ArrowLeft, Eye, Lock, SquarePen } from 'lucide-react'
import { ArticleBody } from '@/components/ArticleBody'
import { BlogArticle } from '@/components/BlogArticle'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { useNavigate, useSearchParams } from '../../navigation/RouterContext'
import { PATHS, editBlogPath } from '../../navigation/paths'

const STATUS_LABEL = { published: 'Published', draft: 'Draft', archived: 'Archived' } as const

// Admin Portal -> Blogs -> Preview (the eye button). The address is /admin/blogs/preview?id=<post id>.
// Shows any post, drafts and archived ones included, as readers would see it, with the full
// article even for paid posts so the admin can proofread all of it.
export function BlogPreviewPage() {
  const navigate = useNavigate()
  const id = useSearchParams().get('id')
  const blog = useQuery(api.blogs.getForAdmin, id ? { id: id as Id<'blogs'> } : 'skip')

  const backButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => navigate(PATHS.ADMIN_BLOGS)}
      className="px-3.5 py-1.5 text-xs font-medium shadow-2xs"
    >
      <ArrowLeft aria-hidden="true" className="size-3.5 text-muted-foreground" />
      <span>Back to all blogs</span>
    </Button>
  )

  if (id && blog === undefined) {
    return (
      <div className="mx-auto w-full max-w-3xl py-12">
        {backButton}
        <Skeleton className="mt-10 h-5 w-48" />
        <Skeleton className="mt-5 h-12 w-full" />
        <Skeleton className="mt-3 h-12 w-2/3" />
        <Skeleton className="mt-10 aspect-[16/9] w-full rounded-xl" />
      </div>
    )
  }

  if (!id || !blog) {
    return (
      <div className="flex flex-1 flex-col items-start py-12">
        {backButton}
        <div className="my-auto py-16">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">Post not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">It may have been deleted.</p>
        </div>
      </div>
    )
  }

  const top = (
    <div className="flex flex-col gap-3">
      {/* Preview banner, so nobody mistakes this for the live page. */}
      <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-xs text-blue-900">
          <Eye aria-hidden="true" className="size-4 shrink-0" />
          <span>
            <strong className="font-semibold">Preview</strong> · {STATUS_LABEL[blog.status]}
            {blog.status !== 'published' && ' — readers can’t see this post yet.'}
          </span>
        </p>
        <Button
          type="button"
          size="sm"
          onClick={() => navigate(editBlogPath(blog._id))}
          className="self-start px-3 text-xs sm:self-auto"
        >
          <SquarePen aria-hidden="true" className="size-3.5" />
          Edit
        </Button>
      </div>
      <div>{backButton}</div>
    </div>
  )

  return (
    <BlogArticle post={blog} top={top}>
      <div className="mt-10">
        <ArticleBody html={blog.fullContentHtml} />
      </div>
      {blog.subscriptionMode === 'paid' && (
        <p className="mt-10 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
          <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Paid post: readers who haven’t paid see only the preview section, followed by the
          paywall. You’re seeing the full article.
        </p>
      )}
    </BlogArticle>
  )
}
