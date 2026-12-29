import { cn } from "@/lib/utils"

/** Loading placeholder with a shimmer sweep (see `.skeleton-shimmer` in index.css). */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
