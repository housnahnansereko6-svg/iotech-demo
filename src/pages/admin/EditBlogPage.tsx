import { useQuery } from 'convex/react'
import { CreateBlogForm } from '@/components/CreateBlogForm'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { useNavigate, useSearchParams } from '../../navigation/RouterContext'
import { PATHS, blogDetailsPath } from '../../navigation/paths'

// Admin Portal -> Blogs -> Edit. The address is /admin/blogs/edit?id=<post id>.
export function EditBlogPage() {
  const navigate = useNavigate()
  const id = useSearchParams().get('id')
  // "skip" = don't run the query when the address has no id.
  const blog = useQuery(api.blogs.getForAdmin, id ? { id: id as Id<'blogs'> } : 'skip')

  if (id && blog === undefined) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <Skeleton className="h-12 w-64 rounded-lg" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    )
  }

  if (!id || blog === null || blog === undefined) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-xl border border-dashed border-border px-6 py-16 text-center">
        <p className="text-sm text-muted-foreground">This post doesn't exist. It may have been deleted.</p>
        <Button type="button" variant="outline" className="mt-4" onClick={() => navigate(PATHS.ADMIN_BLOGS)}>
          Back to all blogs
        </Button>
      </div>
    )
  }

  return (
    <CreateBlogForm
      // key: a fresh form per post, so switching posts doesn't keep the old one's text.
      key={blog._id}
      blog={blog}
      onSaved={({ slug, status }) =>
        navigate(status === 'published' ? blogDetailsPath(slug) : PATHS.ADMIN_BLOGS)
      }
    />
  )
}
