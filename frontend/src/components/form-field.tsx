import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Field,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Thin composition of shadcn Field + FieldLabel + FieldError. */
export function FormField({
  label,
  children,
  className,
  error,
  htmlFor,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  error?: string;
  /** Id of the control, so clicking the label focuses it and screen readers name it. */
  htmlFor?: string;
}) {
  const invalid = Boolean(error);
  const control = (() => {
    const only = Children.count(children) === 1 ? Children.only(children) : null;
    if (!isValidElement(only)) return children;
    const el = only as ReactElement<{ "aria-invalid"?: boolean | "true" | "false" }>;
    if (el.props["aria-invalid"] != null) return children;
    return cloneElement(el, { "aria-invalid": invalid || undefined });
  })();

  return (
    <Field data-invalid={invalid ? true : undefined} className={cn(className)}>
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {control}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}
