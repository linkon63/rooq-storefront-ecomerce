import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Hanken_Grotesk, Noto_Serif_Bengali, Newsreader, Poppins } from "next/font/google";
import "./globals.css";
import { SEO_KEYWORDS, SEO_SITE_DESCRIPTION, SEO_SITE_TITLE } from "@/lib/constants/seo";
import { StoreProvider } from "@/lib/store/store-provider";

/**
 * Storefront faces (see docs/design/vaara-design-analysis.md): Hanken Grotesk
 * for UI and body at light weights, Newsreader for editorial headings.
 */
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
  preload: false,
});

/** Admin panel face (not preloaded: the storefront never renders it). */
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-poppins",
  display: "swap",
  preload: false,
});

/**
 * Bengali companion to Poppins. Customer reviews and product copy mix Bangla
 * into English sentences, and Poppins carries no Bengali glyphs — without this
 * the browser drops them onto whatever generic sans the device happens to ship,
 * which differs on every platform. Latin still renders in Poppins: the fallback
 * is per-glyph, so only the Bangla reaches this face.
 */
const notoSerifBengali = Noto_Serif_Bengali({
  subsets: ["bengali"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-bengali",
  display: "swap",
  preload: false,
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://rooqbd.com";

export const viewport: Viewport = { themeColor: "#1c3934", viewportFit: "cover" };

export const metadata: Metadata = {
  applicationName: "Rooq",
  appleWebApp: { capable: true, title: "Rooq", statusBarStyle: "default" },
  metadataBase: new URL(siteUrl),
  title: {
    default: SEO_SITE_TITLE,
    template: "%s | Rooq",
  },
  description: SEO_SITE_DESCRIPTION,
  keywords: SEO_KEYWORDS,
  authors: [{ name: "Rooq" }],
  creator: "Rooq",
  publisher: "Rooq",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    title: SEO_SITE_TITLE,
    description: SEO_SITE_DESCRIPTION,
    url: siteUrl,
    siteName: "Rooq",
    locale: "en_BD",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SEO_SITE_TITLE,
    description: SEO_SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`h-full antialiased scroll-smooth ${hanken.variable} ${newsreader.variable} ${poppins.variable} ${notoSerifBengali.variable}`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <StoreProvider>{children}</StoreProvider>
        {/* The script only exists on Vercel; elsewhere it is a 404. */}
        {process.env.VERCEL ? <SpeedInsights /> : null}
        {process.env.VERCEL ? <Analytics /> : null}
      </body>
    </html>
  );
}
