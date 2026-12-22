import type { Metadata } from "next";
import { SiteBackground } from "@/components/site-background";
import { SiteShell } from "@/components/site-shell";
import "@fontsource-variable/onest";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Спектр — рынок криптовалют", template: "%s · Спектр" },
  description: "Котировки криптовалют, новости рынка и учебный портфель.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ru" className="dark"><body><SiteBackground /><SiteShell>{children}</SiteShell></body></html>;
}
