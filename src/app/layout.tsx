import type { Metadata, Viewport } from "next";
import { Fredoka, Kalam, Nunito } from "next/font/google";
import "./globals.css";
import { env } from "@/lib/env";
import { GOOGLE_ADS_CONVERSIONS } from "@/lib/ads";
import { CookieConsent } from "@/components/CookieConsent";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { MetaPixel } from "@/components/MetaPixel";
import { IzvorTracker } from "@/components/IzvorTracker";
import { ChatWidget } from "@/components/chat/ChatWidget";

// Brand fontovi (self-hosted preko next/font, bez vanjskog zahtjeva i blokiranja prikaza):
// "Nunito" za tekst, "Fredoka" za logotip i naslove, "Kalam" za rukopisne potpise.
const nunito = Nunito({ subsets: ["latin", "latin-ext"], weight: ["400", "600", "700", "800"], variable: "--font-nunito", display: "swap" });
const fredoka = Fredoka({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], variable: "--font-fredoka", display: "swap" });
const kalam = Kalam({ subsets: ["latin", "latin-ext"], weight: "700", variable: "--font-kalam", display: "swap" });

const OPIS =
  "Dječji rođendani u Novoj Gradiški — igraonice Kids Play i Kids Challenge, tematske proslave, hrana i torta uključeni. Rezervirajte online ili putem WhatsAppa.";

export const metadata: Metadata = {
  // Puna adresa stranice — potrebna da slika za dijeljenje (opengraph-image.jpg) ima apsolutni URL.
  metadataBase: new URL(env.appUrl),
  title: {
    default: "Party Kidzona — dječji rođendani i igraonica u Novoj Gradiški",
    template: "%s | Party Kidzona Nova Gradiška",
  },
  description: OPIS,
  keywords: [
    "dječji rođendan Nova Gradiška",
    "rođendaonica Nova Gradiška",
    "igraonica Nova Gradiška",
    "tematske proslave",
    "Kids Play",
    "Kids Challenge",
    "Party Kidzona",
  ],
  applicationName: "Party Kidzona",
  openGraph: {
    title: "Party Kidzona — dječji rođendani u Novoj Gradiški",
    description: OPIS,
    siteName: "Party Kidzona Nova Gradiška",
    locale: "hr_HR",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#6A3DE8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const primaryTagId = env.googleAdsId || env.gaId;
  const gtagConfigs = [
    env.googleAdsId ? `gtag('config', '${env.googleAdsId}');` : "",
    env.gaId ? `gtag('config', '${env.gaId}');` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const gtagInit = primaryTagId
    ? `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
var kzConsent = 'denied';
try {
  if (localStorage.getItem('kz_cookie_consent') === 'prihvaceno') kzConsent = 'granted';
} catch (e) {}
gtag('consent', 'default', {
  ad_storage: kzConsent,
  ad_user_data: kzConsent,
  ad_personalization: kzConsent,
  analytics_storage: kzConsent
});
if (!/^\\/(admin|portal)(\\/|$)/.test(window.location.pathname)) {
  gtag('js', new Date());
  ${gtagConfigs}
  if (!window.__kzWaConvBound) {
    window.__kzWaConvBound = true;
    document.addEventListener('click', function(e) {
      if (/^\\/(admin|portal)(\\/|$)/.test(window.location.pathname)) return;
      var el = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      var a = el && el.closest ? el.closest('a[href*="wa.me"], a[href*="api.whatsapp.com"]') : null;
      if (!a) return;
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'conversion', { send_to: '${GOOGLE_ADS_CONVERSIONS.whatsappClick}' });
      }
      var waPath = window.location.pathname;
      var waContentName = /^\\/proslave\\/kids-play(\\/|$)/.test(waPath)
        ? 'Kids Play'
        : /^\\/proslave\\/kids-challenge(\\/|$)/.test(waPath)
          ? 'Kids Challenge'
          : 'Opcenito';
      if (typeof window.__kzTrackMeta === 'function') {
        window.__kzTrackMeta('Contact', { content_name: waContentName });
      } else if (typeof window.fbq === 'function') {
        try {
          if (localStorage.getItem('kz_cookie_consent') === 'prihvaceno') {
            window.fbq('track', 'Contact', { content_name: waContentName });
          }
        } catch (err) {}
      }
    });
  }
}`
    : "";

  const metaPixelInit = env.metaPixelId
    ? `if (!/^\\/(admin|portal)(\\/|$)/.test(window.location.pathname)) {
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
var kzMetaConsent = false;
try {
  kzMetaConsent = localStorage.getItem('kz_cookie_consent') === 'prihvaceno';
} catch (e) {}
fbq.disablePushState = true;
fbq.allowDuplicatePageViews = true;
fbq('consent', kzMetaConsent ? 'grant' : 'revoke');
fbq('init', '${env.metaPixelId}');
if (kzMetaConsent) {
  fbq('track', 'PageView');
}
}`
    : "";

  return (
    <html lang="hr" className={`${nunito.variable} ${fredoka.variable} ${kalam.variable}`}>
      <head>
        {primaryTagId && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${primaryTagId}`} />
            <script dangerouslySetInnerHTML={{ __html: gtagInit }} />
          </>
        )}
        {metaPixelInit && <script dangerouslySetInnerHTML={{ __html: metaPixelInit }} />}
      </head>
      <body>
        {children}
        <CookieConsent />
        <GoogleAnalytics />
        <MetaPixel />
        <IzvorTracker />
        {env.chatAktivan && <ChatWidget />}
      </body>
    </html>
  );
}
