import {
  Children,
  cloneElement,
  isValidElement,
  useId,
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
  const autoId = useId();
  let controlId = htmlFor;
  const control = (() => {
    const only = Children.count(children) === 1 ? Children.only(children) : null;
    if (!isValidElement(only)) return children;
    const el = only as ReactElement<{ id?: string; "aria-invalid"?: boolean | "true" | "false"; "aria-describedby"?: string }>;
    // Ties the label and the error to the control, so clicking the label works and screen readers say both.
    controlId = htmlFor ?? el.props.id ?? autoId;
    return cloneElement(el, {
      id: el.props.id ?? controlId,
      "aria-invalid": el.props["aria-invalid"] ?? (invalid || undefined),
      "aria-describedby": el.props["aria-describedby"] ?? (invalid ? `${autoId}-error` : undefined),
    });
  })();

  return (
    <Field data-invalid={invalid ? true : undefined} className={cn(className)}>
      <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
      {control}
      {error ? <FieldError id={`${autoId}-error`}>{error}</FieldError> : null}
    </Field>
  );
}
