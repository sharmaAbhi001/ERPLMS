import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiGet, apiPost, ApiError, parseZodFieldErrors } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { UserPlus } from "lucide-react";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { PlanCards, formatInr, toPlanCardModels } from "@/components/plan-cards";
import { Badge } from "@/components/ui/badge";

type FormState = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  phoneNumber: string;
  designation: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  orgName: string;
  displayName: string;
  slug: string;
  orgEmail: string;
  orgPhone: string;
  website: string;
  orgAddress: string;
  orgCity: string;
  orgState: string;
  orgZip: string;
  orgCountry: string;
  primaryColor: string;
};

const API_TO_FORM: Record<string, keyof FormState> = {
  "owner.firstName": "firstName",
  "owner.lastName": "lastName",
  "owner.email": "email",
  "owner.password": "password",
  "owner.phoneNumber": "phoneNumber",
  "owner.designation": "designation",
  "owner.address": "address",
  "owner.city": "city",
  "owner.state": "state",
  "owner.zipCode": "zipCode",
  "owner.country": "country",
  "organization.name": "orgName",
  "organization.displayName": "displayName",
  "organization.slug": "slug",
  "organization.email": "orgEmail",
  "organization.phoneNumber": "orgPhone",
  "organization.website": "website",
  "organization.address": "orgAddress",
  "organization.city": "orgCity",
  "organization.state": "orgState",
  "organization.zipCode": "orgZip",
  "organization.country": "orgCountry",
  "organization.primaryColor": "primaryColor",
};

function mapApiFieldErrorsToForm(
  apiFields: Record<string, string>,
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  const unmapped: string[] = [];

  for (const [path, message] of Object.entries(apiFields)) {
    const formKey = API_TO_FORM[path];
    if (formKey) {
      if (!fieldErrors[formKey]) fieldErrors[formKey] = message;
    } else {
      unmapped.push(`${path}: ${message}`);
    }
  }

  if (unmapped.length > 0) {
    fieldErrors._summaryExtra = unmapped.join(" · ");
  }
  return fieldErrors;
}

export function CreateOwnerPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [plans, setPlans] = useState<
    Array<{
      id: number;
      planCode: string;
      planName: string;
      planDescription?: string | null;
      planPrice: string | number;
      durationInDays: number;
      planModules?: Array<{ module: { moduleCode: string; moduleName: string } }>;
    }>
  >([]);
  const [planCode, setPlanCode] = useState("STANDARD");
  const [billingMode, setBillingMode] = useState<"COMPLIMENTARY" | "COLLECT">("COMPLIMENTARY");
  const [amountOverride, setAmountOverride] = useState("");
  const [createdBilling, setCreatedBilling] = useState<{
    paymentUrl?: string | null;
    whatsappUrl?: string | null;
    invoiceNumber?: string;
  } | null>(null);
  const [form, setForm] = useState<FormState>({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phoneNumber: "",
    designation: "Owner",
    address: "",
    city: "",
    state: "",
    zipCode: "",
    country: "India",
    orgName: "",
    displayName: "",
    slug: "",
    orgEmail: "",
    orgPhone: "",
    website: "",
    orgAddress: "",
    orgCity: "",
    orgState: "",
    orgZip: "",
    orgCountry: "India",
    primaryColor: "#1e3a5f",
  });

  useEffect(() => {
    apiGet<typeof plans>("/plans")
      .then((p) => {
        setPlans(p);
        if (p.some((x) => x.planCode === "STANDARD")) setPlanCode("STANDARD");
        else if (p[0]) setPlanCode(p[0].planCode);
      })
      .catch(() => setPlans([]));
  }, []);

  const selectedPlan = plans.find((p) => p.planCode === planCode);
  const defaultAmount = selectedPlan ? Number(selectedPlan.planPrice) : 0;

  function setField<K extends keyof FormState>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key] && !prev._summaryExtra) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const result = await apiPost<{
        billing?: {
          invoice?: { invoiceNumber: string };
          paymentLink?: { url: string } | null;
          whatsappUrl?: string | null;
        };
      }>("/organizations/owners", {
        owner: {
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
          phoneNumber: form.phoneNumber,
          designation: form.designation,
          address: form.address,
          city: form.city,
          state: form.state,
          zipCode: form.zipCode,
          country: form.country,
        },
        organization: {
          name: form.orgName,
          displayName: form.displayName || form.orgName,
          slug: form.slug.toLowerCase().trim(),
          email: form.orgEmail || undefined,
          phoneNumber: form.orgPhone || undefined,
          website: form.website || undefined,
          address: form.orgAddress || undefined,
          city: form.orgCity || undefined,
          state: form.orgState || undefined,
          zipCode: form.orgZip || undefined,
          country: form.orgCountry || undefined,
          primaryColor: form.primaryColor || undefined,
        },
        planCode,
        billingMode,
        amount:
          billingMode === "COLLECT"
            ? Number(amountOverride || defaultAmount)
            : 0,
      });
      if (result.billing?.paymentLink?.url || result.billing?.whatsappUrl) {
        setCreatedBilling({
          paymentUrl: result.billing.paymentLink?.url,
          whatsappUrl: result.billing.whatsappUrl,
          invoiceNumber: result.billing.invoice?.invoiceNumber,
        });
      } else {
        navigate("/super/organizations");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const apiFields = parseZodFieldErrors(err.details);
        const mapped = mapApiFieldErrorsToForm(apiFields);
        setFieldErrors(mapped);

        const summaryParts = Object.entries(apiFields).map(
          ([path, message]) => `${path}: ${message}`,
        );
        setError(
          summaryParts.length > 0
            ? summaryParts.join(" · ")
            : err.message || "Validation failed",
        );
      } else {
        setError("Failed to create");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        icon={UserPlus}
        title="Create organization owner"
        description="Provisions the owner, organization, chosen plan, and optional payment invoice."
      />
      {createdBilling ? (
        <Card className="mb-6 border-primary/30">
          <CardHeader>
            <CardTitle className="text-base">Organization created</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              Invoice <Badge variant="outline">{createdBilling.invoiceNumber}</Badge> issued.
              Share the payment link so the owner can pay (mock checkout until Razorpay is connected).
            </p>
            {createdBilling.paymentUrl ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void navigator.clipboard.writeText(createdBilling.paymentUrl!)}
                >
                  Copy payment link
                </Button>
                {createdBilling.whatsappUrl ? (
                  <a href={createdBilling.whatsappUrl} target="_blank" rel="noreferrer">
                    <Button type="button">Open WhatsApp</Button>
                  </a>
                ) : null}
                <a href={createdBilling.paymentUrl} target="_blank" rel="noreferrer">
                  <Button type="button" variant="secondary">
                    Open pay page
                  </Button>
                </a>
              </div>
            ) : null}
            <Button type="button" onClick={() => navigate("/super/organizations")}>
              Done
            </Button>
          </CardContent>
        </Card>
      ) : null}
      <form onSubmit={onSubmit} className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Owner details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <FormField label="First name" error={fieldErrors.firstName}>
              <Input
                required
                value={form.firstName}
                onChange={(e) => setField("firstName", e.target.value)}
              />
            </FormField>
            <FormField label="Last name" error={fieldErrors.lastName}>
              <Input
                required
                value={form.lastName}
                onChange={(e) => setField("lastName", e.target.value)}
              />
            </FormField>
            <FormField label="Email" error={fieldErrors.email}>
              <Input
                required
                type="email"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
              />
            </FormField>
            <FormField label="Password (min 8 characters)" error={fieldErrors.password}>
              <PasswordInput
                required
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
                autoComplete="new-password"
              />
            </FormField>
            <FormField label="Phone (min 5 characters)" error={fieldErrors.phoneNumber}>
              <Input
                required
                value={form.phoneNumber}
                onChange={(e) => setField("phoneNumber", e.target.value)}
              />
            </FormField>
            <FormField label="Designation" error={fieldErrors.designation}>
              <Input
                required
                value={form.designation}
                onChange={(e) => setField("designation", e.target.value)}
              />
            </FormField>
            <FormField label="Address" className="md:col-span-2" error={fieldErrors.address}>
              <Textarea
                required
                value={form.address}
                onChange={(e) => setField("address", e.target.value)}
              />
            </FormField>
            <FormField label="City" error={fieldErrors.city}>
              <Input
                required
                value={form.city}
                onChange={(e) => setField("city", e.target.value)}
              />
            </FormField>
            <FormField label="State" error={fieldErrors.state}>
              <Input
                required
                value={form.state}
                onChange={(e) => setField("state", e.target.value)}
              />
            </FormField>
            <FormField label="Zip" error={fieldErrors.zipCode}>
              <Input
                required
                value={form.zipCode}
                onChange={(e) => setField("zipCode", e.target.value)}
              />
            </FormField>
            <FormField label="Country" error={fieldErrors.country}>
              <Input
                required
                value={form.country}
                onChange={(e) => setField("country", e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Organization</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <FormField label="Legal name" error={fieldErrors.orgName}>
              <Input
                required
                value={form.orgName}
                onChange={(e) => setField("orgName", e.target.value)}
              />
            </FormField>
            <FormField label="Display name" error={fieldErrors.displayName}>
              <Input
                value={form.displayName}
                onChange={(e) => setField("displayName", e.target.value)}
              />
            </FormField>
            <FormField
              label="Login slug (lowercase letters, numbers, hyphens)"
              error={fieldErrors.slug}
            >
              <Input
                required
                placeholder="acme-group"
                value={form.slug}
                onChange={(e) => setField("slug", e.target.value)}
              />
            </FormField>
            <FormField label="Primary color" error={fieldErrors.primaryColor}>
              <Input
                type="color"
                value={form.primaryColor}
                onChange={(e) => setField("primaryColor", e.target.value)}
              />
            </FormField>
            <FormField label="Org email" error={fieldErrors.orgEmail}>
              <Input
                type="email"
                value={form.orgEmail}
                onChange={(e) => setField("orgEmail", e.target.value)}
              />
            </FormField>
            <FormField label="Org phone" error={fieldErrors.orgPhone}>
              <Input
                value={form.orgPhone}
                onChange={(e) => setField("orgPhone", e.target.value)}
              />
            </FormField>
            <FormField
              label="Website (full URL with https://)"
              className="md:col-span-2"
              error={fieldErrors.website}
            >
              <Input
                placeholder="https://example.com"
                value={form.website}
                onChange={(e) => setField("website", e.target.value)}
              />
            </FormField>
            <FormField
              label="Address"
              className="md:col-span-2"
              error={fieldErrors.orgAddress}
            >
              <Input
                value={form.orgAddress}
                onChange={(e) => setField("orgAddress", e.target.value)}
              />
            </FormField>
            <FormField label="City" error={fieldErrors.orgCity}>
              <Input
                value={form.orgCity}
                onChange={(e) => setField("orgCity", e.target.value)}
              />
            </FormField>
            <FormField label="State" error={fieldErrors.orgState}>
              <Input
                value={form.orgState}
                onChange={(e) => setField("orgState", e.target.value)}
              />
            </FormField>
            <FormField label="Zip" error={fieldErrors.orgZip}>
              <Input
                value={form.orgZip}
                onChange={(e) => setField("orgZip", e.target.value)}
              />
            </FormField>
            <FormField label="Country" error={fieldErrors.orgCountry}>
              <Input
                value={form.orgCountry}
                onChange={(e) => setField("orgCountry", e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Plan & billing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <PlanCards
              plans={toPlanCardModels(plans)}
              selectedPlanCode={planCode}
              onSelect={setPlanCode}
            />
            <div className="grid gap-3 md:grid-cols-2">
              <FormField label="Collection mode">
                <NativeSelect
                  value={billingMode}
                  onChange={(e) =>
                    setBillingMode(e.target.value as "COMPLIMENTARY" | "COLLECT")
                  }
                >
                  <option value="COMPLIMENTARY">Complimentary / trial (activate now)</option>
                  <option value="COLLECT">Collect payment (invoice + link)</option>
                </NativeSelect>
              </FormField>
              {billingMode === "COLLECT" ? (
                <FormField
                  label={`Amount (INR) · list ${formatInr(defaultAmount)}`}
                >
                  <Input
                    type="number"
                    min={0}
                    value={amountOverride}
                    placeholder={String(defaultAmount || 0)}
                    onChange={(e) => setAmountOverride(e.target.value)}
                  />
                </FormField>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Collect mode creates a mock payment link and WhatsApp share. Razorpay can replace the
              mock provider later without changing this flow.
            </p>
          </CardContent>
        </Card>

        {error ? (
          <div className="space-y-1 rounded-lg border border-destructive/40 bg-destructive-soft px-3 py-2 text-sm text-destructive">
            <p className="font-medium">Validation failed</p>
            <p className="text-xs leading-relaxed whitespace-pre-wrap">{error}</p>
          </div>
        ) : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Create organization owner"}
        </Button>
      </form>
    </div>
  );
}
