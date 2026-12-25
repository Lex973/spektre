"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { usePreferences } from "@/components/site-preferences";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingMark } from "@/components/ui/loading-indicator";
import { Notice } from "@/components/ui/notice";
import { ApiError, errorMessage, mutate, type User } from "@/lib/api";

export function ProfileEditForm({ user, onSaved, onCancel, onExpired }: {
  user: User;
  onSaved: (user: User) => void;
  onCancel: () => void;
  onExpired: () => void;
}) {
  const { t } = usePreferences();
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const fields = failure instanceof ApiError ? failure.fields : undefined;
  const emailChanged = email.trim().toLowerCase() !== user.email.toLowerCase();
  const changed = emailChanged || name.trim() !== user.name;

  useEffect(() => { nameInput.current?.focus(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !changed) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setFailure(undefined);
    try {
      const { user: saved } = await mutate<{ user: User }>("/profile", form, "PATCH");
      onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="profile-editor" className="profile-section profile-editor">
      <h2 id="profile-editor-title">{t("Редактирование профиля")}</h2>
      <form className="profile-edit-form" aria-labelledby="profile-editor-title" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div>
            <Label htmlFor="profile-name">{t("Имя")}</Label>
            <Input ref={nameInput} id="profile-name" name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} aria-invalid={Boolean(fields?.name)} />
          </div>
          <div>
            <Label htmlFor="profile-email">{t("Почта")}</Label>
            <Input id="profile-email" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} aria-invalid={Boolean(fields?.email)} />
          </div>
          {emailChanged && <div>
            <Label htmlFor="profile-current-password">{t("Текущий пароль")}</Label>
            <Input id="profile-current-password" name="current_password" type="password" autoComplete="current-password" required maxLength={72} aria-invalid={Boolean(fields?.current_password)} aria-describedby="profile-email-hint" />
            <p id="profile-email-hint" className="subtle">{t("После смены почты используй новый адрес для входа.")}</p>
          </div>}
        </fieldset>
        {Boolean(failure) && <Notice tone="error" message={errorMessage(failure)} />}
        <div className="profile-edit-actions">
          <Button type="submit" disabled={busy || !changed}>{busy ? <LoadingMark /> : <Save aria-hidden />}{t(busy ? "Сохраняем…" : "Сохранить")}</Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>{t("Отмена")}</Button>
        </div>
      </form>
    </Card>
  );
}
