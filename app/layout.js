import { Source_Sans_3 } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import RootClientLayout from "./(shared_layout)/clientLayout";
import Navbar from "@/components/v2/navbar/Navbar";

const poppins = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  fallback: ["Arial", "sans-serif", "Amiri", "monospace", "Noto Naskh Arabic"],
});

// Only render GTM for a well-formed container ID (empty in dev).
const GTM_ID = /^GTM-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GTM_ID ?? "")
  ? process.env.NEXT_PUBLIC_GTM_ID
  : null;

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL),
  title: {
    default:
      "WeGot Pakistan – Apple Laptops, Computers, PC Parts & Electronics Store",
    template: "%s | WeGot",
  },
  description:
    "WeGot – Buy laptops, Apple products, and PC components online in Pakistan at best prices.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="icon"
          href="/images/favicon-light.ico"
          media="(prefers-color-scheme: dark)"
        />
        <link
          rel="icon"
          href="/images/favicon-dark.ico"
          media="(prefers-color-scheme: light)"
        />
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>

      {/* Poppins here  */}

      <body
        suppressHydrationWarning={true}
        className={`${poppins.className} antialiased text-gray-700`}
      >
        {GTM_ID && (
          <>
            <noscript>
              <iframe
                src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
                height="0"
                width="0"
                style={{ display: "none", visibility: "hidden" }}
              />
            </noscript>
            <Script id="gtm" strategy="afterInteractive">
              {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
            </Script>
          </>
        )}
        <div className="overflow-x-clip w-full">
          <RootClientLayout navbar={<Navbar />}>{children}</RootClientLayout>
        </div>
      </body>
    </html>
  );
}
