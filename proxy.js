import { NextResponse } from "next/server";
import { indexingAllowed } from "@/lib/indexing";

// One place that keeps every page, image and file out of search engines until indexing is allowed.
export function proxy() {
  const response = NextResponse.next();
  if (!indexingAllowed()) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
