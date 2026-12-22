"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown, Globe2 } from "lucide-react";

type Option = { value: string; label: string };

export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly Option[];
  onChange: (value: string) => void;
}) {
  return (
    <SelectPrimitive.Root items={options} value={value} onValueChange={(next) => {
      if (next !== null) onChange(next);
    }}>
      <SelectPrimitive.Trigger className="select-trigger" aria-label={label}>
        <Globe2 size={16} aria-hidden />
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon className="select-chevron"><ChevronDown size={16} aria-hidden /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner className="select-positioner" sideOffset={7} align="end" alignItemWithTrigger={false}>
          <SelectPrimitive.Popup className="select-popup">
            <SelectPrimitive.List>
              {options.map((option) => (
                <SelectPrimitive.Item className="select-option" value={option.value} key={option.value}>
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator><Check size={15} aria-hidden /></SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
