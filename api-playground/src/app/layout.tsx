import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AdESify API Playground",
  description:
    "Interactive Developer Showcase for integrating with adesify-pades and adesify-mock-pki (ETSI EN 319 142 PAdES signatures, OCSP/CRL revocation, RFC 3161 TSA, and verification).",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link id="favicon-32" rel="icon" type="image/png" sizes="32x32" href="/favicon_dark-32x32.png" />
        <link id="favicon-16" rel="icon" type="image/png" sizes="16x16" href="/favicon_dark-16x16.png" />
        <link id="favicon-ico" rel="shortcut icon" type="image/x-icon" href="/favicon_dark.ico" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var mq=window.matchMedia('(prefers-color-scheme: dark)');function apply(d){var t=d?'dark':'light';var a=document.getElementById('favicon-32'),b=document.getElementById('favicon-16'),c=document.getElementById('favicon-ico');if(a)a.href='/favicon_'+t+'-32x32.png';if(b)b.href='/favicon_'+t+'-16x16.png';if(c)c.href='/favicon_'+t+'.ico';}apply(mq.matches);if(mq.addEventListener)mq.addEventListener('change',function(e){apply(e.matches);});})();`,
          }}
        />
      </head>
      <body className="min-h-screen bg-[#F8F7F4] text-[#111318] antialiased selection:bg-[#111318] selection:text-white">
        {children}
      </body>
    </html>
  );
}
