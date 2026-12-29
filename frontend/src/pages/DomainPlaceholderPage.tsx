import { useParams } from "react-router-dom"
import { domains } from "@/lib/nav"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function DomainPlaceholderPage() {
  const { domain } = useParams<{ domain: string }>()
  const item = domains.find((d) => d.path === `/domains/${domain}`)

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <Badge variant="outline">Placeholder</Badge>
        <h2 className="text-3xl font-semibold tracking-tight">
          {item?.label ?? domain}
        </h2>
        <p className="text-muted-foreground">
          {item?.description ?? "Domain module not yet implemented in the UI."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Backend module</CardTitle>
          <CardDescription>
            Layered Express stubs: routes → controller → service → repository
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            API base path:{" "}
            <code className="text-foreground">/api/{domain}</code>
          </p>
          <p>
            Source:{" "}
            <code className="text-foreground">backend/src/modules/{domain}</code>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
