import { type ReactNode, type InputHTMLAttributes } from "react";
import { useFeedback } from "@/hooks/use-feedback";

export const control =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-60";
export function Action({
  children,
  onClick,
  secondary = false,
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 ${secondary ? "border-border bg-card text-foreground hover:bg-muted" : "border-primary bg-primary text-primary-foreground hover:opacity-90"}`}
    >
      {children}
    </button>
  );
}
export function Panel({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-soft">
      {title && <h2 className="text-sm font-extrabold">{title}</h2>}
      {children}
    </section>
  );
}
export function TextField({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1.5 text-xs font-bold">
      <span>
        {label}
        {props.required && <span className="text-destructive"> *</span>}
      </span>
      <input
        {...props}
        value={typeof props.value === "number" && Number.isNaN(props.value) ? "" : props.value}
        className={control}
      />
    </label>
  );
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  required = false,
  disabled = false,
  placeholder = "Select…",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: (string | { value: string; label: string })[];
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block space-y-1.5 text-xs font-bold">
      <span>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      <select
        className={control}
        value={value}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
    </label>
  );
}
export function NotesField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5 text-xs font-bold">
      <span>{label}</span>
      <textarea
        className={`${control} h-24 py-3`}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Status({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold ${warning ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}
    >
      {children}
    </span>
  );
}
export function Feedback({ error, notice }: { error: string; notice: string }) {
  useFeedback(error, notice);
  return (
    <>
      {error && (
        <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg bg-success-soft p-4 text-sm text-success">
          {notice}
        </div>
      )}
    </>
  );
}
