"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LoadingMark } from "@/components/ui/loading-indicator";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { useAccount } from "@/components/site-shell";
import { errorMessage, mutate, type User } from "@/lib/api";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { t } = usePreferences();
  const router = useRouter();
  const { setUser } = useAccount();
  const register = mode === "register";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await mutate<{ user: User }>(`/${mode}`, fields);
      setUser(result.user);
      router.replace("/profile");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page site-width">
      <Card className="auth-card">
        <h1>{register ? t("Создать аккаунт") : t("Войти в аккаунт")}</h1>
        <p className="subtle">{register ? t("Сохраняйте монеты и собирайте учебный портфель.") : t("Откройте свой портфель и историю операций.")}</p>
        <form className="form-stack" onSubmit={submit}>
          {register && <div><Label htmlFor="name">{t("Имя")}</Label><Input id="name" name="name" autoComplete="name" required maxLength={80} /></div>}
          <div><Label htmlFor="email">{t("Почта")}</Label><Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
          <div><Label htmlFor="password">{t("Пароль")}</Label><Input id="password" name="password" type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 8 : undefined} /></div>
          {register && <div><Label htmlFor="password-confirmation">{t("Повторите пароль")}</Label><Input id="password-confirmation" name="password_confirmation" type="password" autoComplete="new-password" required minLength={8} /></div>}
          {error && <Notice tone="error" message={error} />}
          <Button type="submit" disabled={busy}>{busy ? t("Подождите…") : register ? t("Зарегистрироваться") : t("Войти")} {busy ? <LoadingMark /> : <ArrowRight aria-hidden />}</Button>
        </form>
        <p className="auth-switch">{t(register ? "Уже есть аккаунт?" : "Впервые на Спектре?")}{" "}<Link href={register ? "/login" : "/register"}>{register ? t("Войти") : t("Создать аккаунт")}</Link></p>
      </Card>
    </main>
  );
}
