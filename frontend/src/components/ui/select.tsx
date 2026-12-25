"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown, Globe2, type LucideIcon } from "lucide-react";

type Option<Value extends string> = { value: Value; label: string; lang?: string };

export function Select<Value extends string>({
  label,
  value,
  options,
  onChange,
  triggerLabel,
  describedBy,
  icon: Icon = Globe2,
}: {
  label: string;
  value: Value;
  options: readonly Option<Value>[];
  onChange: (value: Value) => void;
  triggerLabel?: string;
  describedBy?: string;
  icon?: LucideIcon;
}) {
  return (
    <SelectPrimitive.Root items={options} value={value} onValueChange={(next) => {
      if (next !== null) onChange(next);
    }}>
      <SelectPrimitive.Trigger className="select-trigger" aria-label={label} aria-describedby={describedBy}>
        <Icon size={16} aria-hidden />
        <SelectPrimitive.Value>{triggerLabel}</SelectPrimitive.Value>
        <SelectPrimitive.Icon className="select-chevron"><ChevronDown size={16} aria-hidden /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner className="select-positioner" sideOffset={7} align="end" alignItemWithTrigger={false}>
          <SelectPrimitive.Popup className="select-popup">
            <SelectPrimitive.List>
              {options.map((option) => (
                <SelectPrimitive.Item className="select-option" value={option.value} key={option.value}>
                  <SelectPrimitive.ItemText lang={option.lang}>{option.label}</SelectPrimitive.ItemText>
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
