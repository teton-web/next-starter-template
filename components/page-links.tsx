import Link from "next/link"
import { Button } from "@/components/ui/button"

export const PAGE_SIZE = 20

export type PageQuery = { searchParams: Promise<{ page?: string | string[] }> }

export async function pageNumber(query: PageQuery) {
  const { page } = await query.searchParams
  return typeof page === "string" && /^[1-9][0-9]{0,6}$/.test(page) ? Number(page) : 1
}

export function pagePath(path: string, page: number) {
  return page === 1 ? path : path + "?page=" + page
}

export function PageLinks({ path, page, more }: { path: string; page: number; more: boolean }) {
  if (page === 1 && !more) return null
  return (
    <nav aria-label="Results pages" className="mt-8 flex flex-wrap items-center gap-3 text-sm">
      {page > 1 && <Button asChild variant="outline"><Link rel="prev" href={pagePath(path, page - 1)}>Previous</Link></Button>}
      <span>Page {page}</span>
      {more && <Button asChild variant="outline"><Link rel="next" href={pagePath(path, page + 1)}>Next</Link></Button>}
    </nav>
  )
}
