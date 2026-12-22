"use client";

import { Search, X } from "lucide-react";
import { useRef } from "react";
import { Input } from "@/components/ui/input";

export function SearchField({
  label,
  clearLabel,
  placeholder,
  value,
  onChange,
  onClear,
  maxLength,
}: {
  label: string;
  clearLabel: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  maxLength?: number;
}) {
  const input = useRef<HTMLInputElement>(null);

  function clear() {
    onChange("");
    onClear?.();
    input.current?.focus();
  }

  return (
    <div className="search-field">
      <Search className="search-icon" size={16} aria-hidden />
      <Input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            clear();
          }
        }}
      />
      {value && <button className="search-clear" type="button" aria-label={clearLabel} onClick={clear}><X size={15} aria-hidden /></button>}
    </div>
  );
}
