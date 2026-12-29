import { Link } from "react-router-dom"
import { domains } from "@/lib/nav"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function HomePage() {
  const domainPages = domains.filter((d) => d.path.startsWith("/domains/"))

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="space-y-2">
        <Badge variant="secondary">Monorepo scaffold</Badge>
        <h2 className="text-3xl font-semibold tracking-tight">ERPLMS console</h2>
        <p className="max-w-2xl text-muted-foreground">
          React + shadcn frontend wired to a layered Express API. Domain pages are
          placeholders until business modules are implemented.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Backend</CardTitle>
            <CardDescription>Node.js, TypeScript, Express, Prisma</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Layered modules under <code className="text-foreground">/api/*</code> with
            repositories using the generated Prisma client.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Frontend</CardTitle>
            <CardDescription>Vite, React, Tailwind, shadcn/ui</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Shell layout, domain navigation, and API health check at{" "}
            <Link className="text-foreground underline" to="/health">
              /health
            </Link>
            .
          </CardContent>
        </Card>
      </div>

      <div>
        <h3 className="mb-3 text-lg font-medium">Domain placeholders</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {domainPages.map((item) => (
            <Link key={item.path} to={item.path}>
              <Card className="h-full transition-colors hover:bg-accent/40">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{item.label}</CardTitle>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
