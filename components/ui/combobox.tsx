"use client"

import * as React from "react"
import { Check, ChevronDown, Search, X } from "lucide-react"

import { cn } from "@/lib/utils"

interface ComboboxContextValue {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  value: string
  onValueChange: (value: string) => void
  search: string
  setSearch: React.Dispatch<React.SetStateAction<string>>
  disabled: boolean
  listboxId: string
  rootRef: React.RefObject<HTMLDivElement | null>
  searchInputRef: React.RefObject<HTMLInputElement | null>
}

const ComboboxContext = React.createContext<ComboboxContextValue | null>(null)

function useComboboxContext() {
  const ctx = React.useContext(ComboboxContext)
  if (!ctx) {
    throw new Error("Combobox components must be used within <Combobox>")
  }
  return ctx
}

function Combobox({
  value,
  onValueChange,
  disabled = false,
  className,
  children,
}: {
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  className?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)
  const listboxId = React.useId()

  React.useEffect(() => {
    if (!open) {
      setSearch("")
      return
    }
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 10)

    function handlePointerDown(event: PointerEvent) {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false)
      }
    }

    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  return (
    <ComboboxContext.Provider
      value={{
        open,
        setOpen,
        value,
        onValueChange,
        search,
        setSearch,
        disabled,
        listboxId,
        rootRef,
        searchInputRef,
      }}
    >
      <div
        ref={rootRef}
        data-slot="combobox"
        data-open={open || undefined}
        className={cn("relative", className)}
      >
        {children}
      </div>
    </ComboboxContext.Provider>
  )
}

function ComboboxTrigger({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { open, setOpen, disabled, listboxId } = useComboboxContext()
  return (
    <button
      type="button"
      role="combobox"
      aria-expanded={open}
      aria-controls={listboxId}
      aria-haspopup="listbox"
      data-slot="combobox-trigger"
      disabled={disabled || props.disabled}
      onClick={(event) => {
        props.onClick?.(event)
        if (!event.defaultPrevented) setOpen((prev) => !prev)
      }}
      className={cn(
        "admin-squircle-sm inline-flex h-[32px] w-full items-center justify-between gap-2 border border-[#262626] bg-[#0f0f0f] px-3 text-left text-[12px] font-medium text-[#e5e5e5] transition-colors hover:border-[#333] hover:bg-[#171717] focus:border-[#444] focus:outline-none disabled:cursor-not-allowed disabled:opacity-40",
        className
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronDown
        className={cn(
          "h-3.5 w-3.5 shrink-0 text-[#777] transition-transform duration-150",
          open && "rotate-180 text-[#ccc]"
        )}
      />
    </button>
  )
}

function ComboboxValue({
  placeholder = "Select an option",
  children,
}: {
  placeholder?: string
  children?: React.ReactNode
}) {
  return (
    <span data-slot="combobox-value" className="truncate">
      {children ?? <span className="text-[#666]">{placeholder}</span>}
    </span>
  )
}

function ComboboxContent({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const { open } = useComboboxContext()
  if (!open) return null
  return (
    <div
      data-slot="combobox-content"
      className={cn(
        "admin-squircle-card absolute left-0 top-full z-[70] mt-1.5 min-w-[260px] w-full overflow-hidden border border-[#262626] bg-[#141414] text-[#e5e5e5] shadow-2xl shadow-black/80",
        className
      )}
    >
      {children}
    </div>
  )
}

function ComboboxInput({
  placeholder = "Search…",
  className,
}: {
  placeholder?: string
  className?: string
}) {
  const { search, setSearch, searchInputRef } = useComboboxContext()
  return (
    <div
      data-slot="combobox-input"
      className={cn(
        "flex items-center gap-2 border-b border-[#1e1e1e] bg-[#0f0f0f] px-2.5 py-2",
        className
      )}
    >
      <Search className="h-3.5 w-3.5 shrink-0 text-[#666]" />
      <input
        ref={searchInputRef}
        type="text"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-[12px] text-[#e5e5e5] placeholder:text-[#555] focus:outline-none"
      />
      {search && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setSearch("")
            searchInputRef.current?.focus()
          }}
          className="admin-squircle-xs p-0.5 text-[#666] hover:bg-[#1f1f1f] hover:text-[#ccc]"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}

function ComboboxList({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const { listboxId } = useComboboxContext()
  return (
    <div
      id={listboxId}
      role="listbox"
      data-slot="combobox-list"
      className={cn("max-h-60 overflow-y-auto p-1", className)}
    >
      {children}
    </div>
  )
}

function ComboboxItem({
  value: itemValue,
  keywords,
  className,
  children,
}: {
  value: string
  keywords?: string
  className?: string
  children: React.ReactNode
}) {
  const { value, onValueChange, setOpen, search } = useComboboxContext()
  const needle = search.trim().toLowerCase()
  if (needle) {
    const haystack = (keywords || itemValue).toLowerCase()
    if (!haystack.includes(needle)) return null
  }
  const selected = value === itemValue
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-slot="combobox-item"
      data-selected={selected || undefined}
      onClick={() => {
        onValueChange(itemValue)
        setOpen(false)
      }}
      className={cn(
        "admin-squircle-sm relative flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2 pr-8 text-left text-[12px] transition-colors hover:bg-[#1e1e1e] focus:bg-[#1e1e1e] focus:outline-none",
        selected ? "bg-[#1a1a1a] font-medium text-[#e5e5e5]" : "text-[#ccc]",
        className
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {selected && (
        <span
          data-slot="combobox-item-indicator"
          className="pointer-events-none absolute right-2.5 flex size-4 items-center justify-center text-emerald-400"
        >
          <Check className="h-3.5 w-3.5" />
        </span>
      )}
    </button>
  )
}

function ComboboxEmpty({
  className,
  children = "No matching accounts",
}: {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div
      data-slot="combobox-empty"
      className={cn(
        "hidden py-4 text-center text-[12px] text-[#666] only:block",
        className
      )}
    >
      {children}
    </div>
  )
}

export {
  Combobox,
  ComboboxTrigger,
  ComboboxValue,
  ComboboxContent,
  ComboboxInput,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
}
