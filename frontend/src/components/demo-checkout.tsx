"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CreditCard } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { DataError } from "@/components/market-ui";
import { errorMessage, mutate } from "@/lib/api";
import { useResource } from "@/lib/market";
import { rubles, topUpLabel, type TopUp } from "@/lib/profile";

export function DemoCheckout({ id }: { id: string }) {
  const { t, money, locale } = usePreferences();
  const router = useRouter();
  const path = `/topups/${encodeURIComponent(id)}/demo`;
  const { data: payment, error } = useResource<TopUp>(path);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(success: boolean) {
    setBusy(true);
    try {
      await mutate<TopUp>(path, { success });
      router.replace(`/profile?payment=${id}`);
    } catch (reason) {
      setFailure(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="site-width auth-page">
      <Card className="auth-card demo-checkout">
        <CreditCard size={30} aria-hidden />
        <h1>{t("Демо-оплата")}</h1>
        {error ? <DataError message={t(errorMessage(error))} /> : !payment ? <LoadingIndicator label={t("Загружаем платёж…")} /> : <>
          <p>{t("Тестовая сумма")}{" "}<strong>{rubles(payment.package, locale)}</strong></p>
          <p>{t("На баланс поступит")}{" "}<strong>{money(payment.package)}</strong>{" "}{t("виртуальных средств.")}</p>
          <p className="subtle">{t("Локальная имитация платёжной страницы. Списания не будет.")}</p>
          {payment.status === "pending" ? <div className="form-stack">
            <Button disabled={busy} onClick={() => submit(true)}>{t("Подтвердить тестовый платёж")}</Button>
            <Button disabled={busy} onClick={() => submit(false)} variant="outline">{t("Отменить платёж")}</Button>
          </div> : <p>{t(topUpLabel[payment.status])}</p>}
        </>}
        {failure && <Notice tone="error" message={failure} />}
        <p className="auth-switch"><Link href="/profile">{t("Вернуться в профиль")}</Link></p>
      </Card>
    </main>
  );
}
