import { useSay } from "@/lib/words";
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
  const w = useSay();
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={w("Find a page")} description={w("Type the name of a page")}>
      <Command>
        <CommandInput placeholder={w("Type the name of a page")} />
        <CommandList>
          <CommandEmpty>{w("No page with that name")}</CommandEmpty>
          <CommandGroup heading={w("Pages")}>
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
