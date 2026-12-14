import { indexingAllowed, isProduction } from "@/lib/indexing";

// Read the settings on every request, so the file follows the server settings.
export const dynamic = "force-dynamic";

export default function robots() {
  // Outside production nothing may be crawled.
  if (!isProduction()) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  const publicUrl = (
    process.env.NEXT_PUBLIC_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/", // allow for all public routes
        ],
        disallow: [
          "/api/",
          "/accounts/",
          "/profile/",
          "/cart/",
          "/checkout/",
          "/installment/",
          "/instalment-plan/",
          "/order-confirmation/",
        ],
      },
    ],
    // While indexing is off, crawling stays open so search engines can see "noindex".
    ...(indexingAllowed() && { sitemap: `${publicUrl}/sitemap.xml` }),
  };
}
