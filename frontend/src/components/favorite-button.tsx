"use client";

import { usePreferences } from "@/components/site-preferences";
import { Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { errorMessage, mutate } from "@/lib/api";
import { useResource } from "@/lib/market";
import type { Favorite } from "@/lib/profile";

export function FavoriteButton({ id }: { id: string }) {
  const { t } = usePreferences();
  const { data, error, reload } = useResource<{ favorites: Favorite[] }>("/favorites");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const favorite = data?.favorites.some((item) => item.coin_id === id) ?? false;

  async function toggle() {
    setBusy(true);
    setFailure("");
    try {
      await mutate(`/favorites/${encodeURIComponent(id)}`, {}, favorite ? "DELETE" : "PUT");
      reload();
    } catch (reason) {
      setFailure(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return <div className="favorite-actions">
    <Button variant="outline" disabled={!data || busy} aria-pressed={favorite} onClick={toggle}>
      <Star className={favorite ? "fill-current text-primary" : ""} aria-hidden /> {t(favorite ? "В избранном" : "В избранное")}
    </Button>
    {(failure || Boolean(error)) && <Notice tone="error" message={failure || errorMessage(error)} />}
  </div>;
}
