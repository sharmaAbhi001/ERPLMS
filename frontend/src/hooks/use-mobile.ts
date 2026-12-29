import * as React from "react"

/**
 * Must stay in sync with Tailwind's `md` breakpoint (`--breakpoint-md`, default 48rem).
 * Using rem (not px / innerWidth) avoids sheet-vs-sidebar mismatches when root font-size
 * or zoom differs from 16px — the same query Tailwind emits as `(width >= 48rem)`.
 */
const MOBILE_MEDIA_QUERY = "(width < 48rem)"

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY)
    const onChange = () => {
      setIsMobile(mql.matches)
    }
    mql.addEventListener("change", onChange)
    setIsMobile(mql.matches)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
