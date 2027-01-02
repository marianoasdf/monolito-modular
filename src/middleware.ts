import { NextResponse, type NextRequest } from "next/server";
import { buildLinkPreviewHtml, isLinkPreviewCrawler } from "./app/linkPreviewCrawler";

export function middleware(request: NextRequest): NextResponse {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  if (!isLinkPreviewCrawler(request.headers.get("user-agent"))) {
    return NextResponse.next();
  }

  const html = buildLinkPreviewHtml(request.headers.get("host"));
  if (!html) {
    return NextResponse.next();
  }

  return new NextResponse(request.method === "HEAD" ? null : html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}

export const config = {
  matcher: "/",
};
