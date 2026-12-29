import { useNavigate } from "react-router-dom";
import { Lock } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { ShellNavItem } from "@/components/app-shell";

export function CommandPalette({
  open,
  onOpenChange,
  items,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ShellNavItem[];
}) {
  const navigate = useNavigate();
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Jump to" description="Navigate">
      <Command>
        <CommandInput placeholder="Jump to a page…" />
        <CommandList>
          <CommandEmpty>No match</CommandEmpty>
          <CommandGroup heading="Pages">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.to}
                  onSelect={() => {
                    if (item.locked) return;
                    navigate(item.to);
                    onOpenChange(false);
                  }}
                >
                  {Icon ? <Icon /> : null}
                  {item.label}
                  {item.locked ? <Lock className="ml-auto size-3.5 opacity-70" /> : null}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
