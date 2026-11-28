import { useCallback, useState } from 'react'
import { useQuery } from 'convex/react'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ArticleBody } from '@/components/ArticleBody'
import { BlogArticle } from '@/components/BlogArticle'
import { Paywall } from '@/components/Paywall'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '../../convex/_generated/api'
import { useNavigate, useSearchParams } from '../navigation/RouterContext'
import { PATHS } from '../navigation/paths'

// localStorage can be blocked (private windows, strict settings), so never let it crash
// the page; the reader can always restore access with their email instead.
function readAccessKey(slug: string): string | undefined {
  try {
    return window.localStorage.getItem(`blog-access:${slug}`) ?? undefined
  } catch {
    return undefined
  }
}

function saveAccessKey(slug: string, key: string) {
  try {
    window.localStorage.setItem(`blog-access:${slug}`, key)
  } catch {
    // Not saved: the post stays unlocked until the page is closed.
  }
}

export function BlogDetailsPage() {
  const navigate = useNavigate()
  const searchParams = useSearchParams()

  // STEP 2: get the blog id from the search params.
  //   address '/blog?id=why-cybersecurity-matters'  ->  id = 'why-cybersecurity-matters'
  //   .get() gives null if there is no ?id= in the address.
  const id = searchParams.get('id')

  // A reader who paid for this post gets an access key (their payment's id). We keep it in
  // this browser so the post stays unlocked when they come back.
  const [unlockedKeys, setUnlockedKeys] = useState<Record<string, string>>({})
  const accessKey = id ? (unlockedKeys[id] ?? readAccessKey(id)) : undefined

  // useCallback keeps the same function between renders, so the paywall's
  // "has the payment gone through yet?" polling doesn't restart on every render.
  const handleUnlock = useCallback(
    (key: string) => {
      if (!id) return
      saveAccessKey(id, key)
      setUnlockedKeys((prev) => ({ ...prev, [id]: key }))
    },
    [id],
  )

  // STEP 3: ask Convex for the post with that slug.
  //   undefined -> still loading
  //   null      -> no post with that slug
  // "skip" means: don't run the query at all when there is no ?id= in the address.
  // With a valid accessKey, a paid post comes back unlocked.
  const post = useQuery(api.blogs.getBySlug, id ? { slug: id, accessKey } : 'skip')

  const backButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => navigate(PATHS.LANDING)}
      className="px-3.5 py-1.5 text-xs font-medium shadow-2xs"
    >
      <ArrowLeft aria-hidden="true" className="size-3.5 text-muted-foreground" />
      <span>Back to blogs</span>
    </Button>
  )

  // Loading: show grey placeholders shaped like the page.
  if (id && post === undefined) {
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

  // Not found: someone typed a wrong id, or the post was removed.
  if (!post) {
    return (
      <div className="flex flex-1 flex-col items-start py-12">
        {backButton}
        <div className="my-auto py-16">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
            Post not found
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&rsquo;t find a blog post at this address.
          </p>
        </div>
      </div>
    )
  }

  // STEP 4: the post was found, so show it.
  return (
    <BlogArticle post={post} top={backButton}>
      {post.locked ? (
        // Paid post: the server only sent the preview (previewContentHtml).
        // They fade out, and the paywall sits on top.
        <div className="relative mt-10">
          <div className="pointer-events-none select-none [mask-image:linear-gradient(to_bottom,black_35%,transparent_95%)]">
            <ArticleBody html={post.contentHtml} />
          </div>
          <div className="relative -mt-16 pb-4">
            <Paywall
              blogId={post._id}
              price={post.price.amount}
              currency={post.paymentCurrency ?? post.price.currency}
              paymentCurrency={post.paymentCurrency}
              onUnlock={handleUnlock}
            />
          </div>
        </div>
      ) : (
        // Free post: the whole article.
        <div className="mt-10">
          <ArticleBody html={post.contentHtml} />
        </div>
      )}
    </BlogArticle>
  )
}
