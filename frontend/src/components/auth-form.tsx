"use client";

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
        <h1>{register ? "Создать аккаунт" : "Войти в аккаунт"}</h1>
        <p className="subtle">{register ? "Сохраняйте монеты и собирайте учебный портфель." : "Откройте свой портфель и историю операций."}</p>
        <form className="form-stack" onSubmit={submit}>
          {register && <div><Label htmlFor="name">Имя</Label><Input id="name" name="name" autoComplete="name" required maxLength={80} /></div>}
          <div><Label htmlFor="email">Почта</Label><Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
          <div><Label htmlFor="password">Пароль</Label><Input id="password" name="password" type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 8 : undefined} /></div>
          {register && <div><Label htmlFor="password-confirmation">Повторите пароль</Label><Input id="password-confirmation" name="password_confirmation" type="password" autoComplete="new-password" required minLength={8} /></div>}
          {error && <Notice tone="error" message={error} />}
          <Button type="submit" disabled={busy}>{busy ? "Подождите…" : register ? "Зарегистрироваться" : "Войти"} {busy ? <LoadingMark /> : <ArrowRight aria-hidden />}</Button>
        </form>
        <p className="auth-switch">{register ? "Уже есть аккаунт? " : "Впервые на Спектре? "}<Link href={register ? "/login" : "/register"}>{register ? "Войти" : "Создать аккаунт"}</Link></p>
      </Card>
    </main>
  );
}
