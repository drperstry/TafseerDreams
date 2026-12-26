// Web only: the HTML shell around every statically rendered page (expo-router `web.output: "static"`).
// Per-page <title>, description, canonical, Open Graph and JSON-LD come from components/Seo.tsx.
import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";
import { SUPABASE_URL } from "@/lib/config";
import { GOOGLE_SITE_VERIFICATION } from "@/lib/seo";
import { themes } from "@/lib/theme";

const { light, dark } = themes;

// Page background before the app's styles load (no white flash in dark mode). The app
// renders light first and switches to dark right after hydration; these match its tokens.
// `#land-*`: compact landing page header on phones (components/Landing.tsx); !important beats Link's inline styles.
const baseCss = `
html,body{background-color:${light.bg};color:${light.text}}
@media (prefers-color-scheme: dark){html,body{background-color:${dark.bg};color:${dark.text}}}
body{-webkit-text-size-adjust:100%;text-size-adjust:100%}
@media (max-width: 479px){#land-lang-text{display:none}#land-signin{padding-left:12px!important;padding-right:12px!important}}
`;

export default function Root({ children }: PropsWithChildren) {
  // Scripts, the react-native-web stylesheet and font preloads injected by the static renderer.
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext() as Record<string, any>;
  let supabaseOrigin = "";
  try { supabaseOrigin = SUPABASE_URL ? new URL(SUPABASE_URL).origin : ""; } catch {}
  return (
    <html lang="ar" dir="rtl" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content={light.bg} />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content={dark.bg} />
        <meta name="color-scheme" content="light dark" />
        <meta name="application-name" content="رموز الرؤى" />
        <meta name="apple-mobile-web-app-title" content="رموز الرؤى" />
        <meta name="format-detection" content="telephone=no" />
        {GOOGLE_SITE_VERIFICATION ? <meta name="google-site-verification" content={GOOGLE_SITE_VERIFICATION} /> : null}
        {supabaseOrigin ? <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" /> : null}
        {supabaseOrigin ? <link rel="dns-prefetch" href={supabaseOrigin} /> : null}
        <link rel="icon" href="/favicon.ico" sizes="32x32" />
        <link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/site.webmanifest" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: baseCss }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
