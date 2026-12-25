"use client";

import Link from "next/link";
import { usePreferences } from "@/components/site-preferences";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  const { t } = usePreferences();

  return (
    <main className="site-width auth-page">
      <Card className="auth-card">
        <h1>{t("Страница не найдена")}</h1>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "self-start" })}>{t("На главную")}</Link>
      </Card>
    </main>
  );
}
