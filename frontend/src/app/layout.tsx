import type { Metadata } from "next";
import { SiteBackground } from "@/components/site-background";
import { SitePreferences } from "@/components/site-preferences";
import { SiteShell } from "@/components/site-shell";
import "@fontsource-variable/onest";
import "./globals.css";

export const metadata: Metadata = {
  description: "Котировки криптовалют, новости рынка и учебный портфель.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Browser extensions can add classes to the root element before hydration.
  return <html lang="ru" className="dark" suppressHydrationWarning><body><SiteBackground /><SitePreferences><SiteShell>{children}</SiteShell></SitePreferences></body></html>;
}
