import { cn } from "@/lib/utils";

export function LoadingMark() {
  return (
    <span className="loading-mark" aria-hidden="true">
      <i /><i /><i /><i /><i />
    </span>
  );
}

export function LoadingIndicator({ label, className }: { label: string; className?: string }) {
  return (
    <div className={cn("loading-panel", className)} role="status">
      <span className="loading-tile"><LoadingMark /></span>
      <span>{label}</span>
    </div>
  );
}
