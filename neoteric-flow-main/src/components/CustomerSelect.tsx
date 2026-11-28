import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import type { Customer } from "@/lib/customers";
import { control } from "./CatalogUi";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem } from "./ui/command";

export function CustomerSelect({ customers, value, onChange, disabled = false }: {
  customers: Customer[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = customers.find((customer) => customer.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-label="Customer" aria-expanded={open}
          disabled={disabled} className={`${control} flex items-center justify-between gap-2 text-left font-normal`}>
          <span className="truncate">{selected?.name || "Select customer"}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command>
          <CommandInput placeholder="Type to search customers…" aria-label="Search customers" />
          <CommandList>
            <CommandEmpty>No customers found.</CommandEmpty>
            {customers.filter((customer) => customer.status === "Active" || customer.id === value).map((customer) => (
              <CommandItem key={customer.id} value={customer.id} keywords={[customer.name]}
                onSelect={() => { onChange(customer.id); setOpen(false); }}>
                <Check className={`mr-2 h-4 w-4 shrink-0 ${customer.id === value ? "opacity-100" : "opacity-0"}`} />
                {customer.name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
