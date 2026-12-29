import { useEffect, useState } from "react"
import { API_URL, apiGet } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { StatusBadge, genericStatusTone } from "@/components/status-badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

type HealthResponse = { status?: string }

export function HealthPage() {
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">("idle")
  const [payload, setPayload] = useState<string>("")

  const check = async () => {
    setStatus("loading")
    try {
      const data = await apiGet<HealthResponse>("/health")
      setPayload(JSON.stringify(data, null, 2))
      setStatus(data.status === "ok" ? "ok" : "error")
    } catch (error) {
      setPayload(error instanceof Error ? error.message : "Unknown error")
      setStatus("error")
    }
  }

  useEffect(() => {
    void check()
  }, [])

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-2">
        <h2 className="text-3xl font-semibold tracking-tight">API health</h2>
        <p className="text-muted-foreground">
          Probes <code className="text-foreground">{API_URL}/health</code>
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Backend status</CardTitle>
            <CardDescription>Express + Prisma layered API</CardDescription>
          </div>
          <StatusBadge tone={genericStatusTone(status)}>{status}</StatusBadge>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="overflow-x-auto rounded-md bg-muted p-4 text-left text-sm">
            {payload || "Waiting..."}
          </pre>
          <Button onClick={() => void check()} disabled={status === "loading"}>
            {status === "loading" ? "Checking..." : "Recheck"}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
