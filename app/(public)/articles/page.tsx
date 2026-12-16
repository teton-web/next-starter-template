import { pageNumber, pagePath, PageLinks, PAGE_SIZE, type PageQuery } from "@/components/page-links"
import { readForPage } from "@/lib/db/read"
import { Suspense } from "react"
import LoadingArticles from "./loading-articles"
import { discoveryAllowed } from "@/lib/discovery"
import { pageMetadata } from "@/lib/seo"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { listPublishedEntries } from "@/lib/cms/queries"

export async function generateMetadata(query: PageQuery) {
  const page = await pageNumber(query)
  return pageMetadata(pagePath("/articles", page), { title: page > 1 ? "Articles · Page " + page : "Articles", description: "Read the latest published articles.", feed: await discoveryAllowed() })
}

// Keep the list fallback out of the slug route so 404 and 308 responses can set HTTP status.
export default function ArticlesPage(query: PageQuery) {
  return <Suspense fallback={<LoadingArticles />}><ArticleList {...query} /></Suspense>
}

async function ArticleList(query: PageQuery) {
  const page = await pageNumber(query)
  const rows = await readForPage(listPublishedEntries("article", PAGE_SIZE + 1, (page - 1) * PAGE_SIZE))
  const articles = rows.slice(0, PAGE_SIZE)

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-3xl font-bold">Articles</h1>
      {articles.length === 0 ? (
        <>
          <p className="mt-4 text-muted-foreground">{page === 1 ? "No published articles yet." : "No articles on this page."}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/">Back to home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/contact">Contact</Link>
            </Button>
          </div>
        </>
      ) : (
        <ul className="mt-8 space-y-4">
          {articles.map((article) => (
            <li key={article.id}>
              <Link href={article.routePath} className="text-lg font-medium hover:underline">
                {article.title}
              </Link>
              {article.excerpt ? <p className="text-sm text-muted-foreground">{article.excerpt}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <PageLinks path="/articles" page={page} more={rows.length > PAGE_SIZE} />
    </div>
  )
}
