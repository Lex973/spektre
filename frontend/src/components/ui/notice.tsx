import { usePreferences } from "@/components/site-preferences";
import { AlertCircle, Check, Info, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const icons = { success: Check, error: AlertCircle, info: Info };

export type NoticeTone = keyof typeof icons;

export function Notice({ message, detail, tone, retry, dismiss }: {
  message: string;
  detail?: string;
  tone: NoticeTone;
  retry?: () => void;
  dismiss?: () => void;
}) {
  const { t } = usePreferences();
  const Icon = icons[tone];

  return (
    <div className="notice" data-tone={tone}>
      <span className="notice-icon" aria-hidden="true"><Icon size={16} /></span>
      <div className="notice-copy" role={tone === "error" ? "alert" : "status"}>
        <p>{t(message)}</p>
        {detail && <p className="notice-detail">{detail}</p>}
      </div>
      {retry && <Button type="button" className="notice-retry" variant="outline" size="sm" onClick={retry}><RotateCw aria-hidden />{" "}{t("Повторить")}</Button>}
      {dismiss && <Button type="button" className="notice-dismiss" variant="ghost" size="icon-sm" aria-label={t("Закрыть уведомление")} onClick={dismiss}><X aria-hidden /></Button>}
    </div>
  );
}
