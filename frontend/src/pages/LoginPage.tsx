import { useSay } from "@/lib/words";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CircleAlert, LogIn, Mail } from "lucide-react";
import { AuthLayout } from "@/components/layouts/AuthLayout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { redirectPathForUser, useAuth } from "@/lib/auth";
import { useSignInBrand } from "@/lib/org-branding";
import {
  clearRememberedLogin,
  loadRememberedLogin,
  saveRememberedLogin,
} from "@/lib/remember-login";

export function LoginPage({ orgMode = false }: { orgMode?: boolean }) {
  const w = useSay();
  const { orgSlug } = useParams();
  const { login, user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const brand = useSignInBrand(orgMode ? orgSlug : undefined);
  const rememberScope = orgMode ? orgSlug : undefined;

  useEffect(() => {
    if (!loading && user) {
      navigate(redirectPathForUser(user), { replace: true });
    }
  }, [user, loading, navigate]);

  useEffect(() => {
    const saved = loadRememberedLogin(rememberScope);
    if (!saved) return;
    setEmail(saved.email);
    setRememberMe(true);
  }, [rememberScope]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const loggedIn = await login(email, password, orgMode ? orgSlug : undefined);
      if (rememberMe) {
        saveRememberedLogin(email, rememberScope);
      } else {
        clearRememberedLogin(rememberScope);
      }
      navigate(redirectPathForUser(loggedIn), { replace: true });
    } catch (err) {
      setError(w(err instanceof ApiError ? err.message : "Could not sign in. Try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const forgotHref =
    orgMode && orgSlug
      ? `/o/${orgSlug}/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`
      : `/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`;

  return (
    <AuthLayout brand={brand} animate>
      <div className="mb-8">
        {brand.loading ? (
          <Skeleton className="h-8 w-64" />
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{w("Sign in to {{name}}", { name: brand.name })}</h1>
        )}
      </div>

      <form className="grid gap-5" onSubmit={onSubmit}>
        {error ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <FormField label={w("Email address")} htmlFor="login-email">
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              placeholder="name@school.edu.in"
              className="h-10 pl-9"
            />
          </div>
        </FormField>

        <FormField label={w("Password")} htmlFor="login-password">
          <PasswordInput
            id="login-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            placeholder={w("Enter your password")}
            className="h-10"
          />
        </FormField>

        <div className="flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <Checkbox
              checked={rememberMe}
              onCheckedChange={(checked) => {
                const next = Boolean(checked);
                setRememberMe(next);
                if (!next) clearRememberedLogin(rememberScope);
              }}
            />
            {w("Remember me")}
          </label>
          <Link to={forgotHref} className="text-sm font-medium text-primary hover:underline">
            {w("Forgot password?")}
          </Link>
        </div>

        <Button type="submit" size="lg" disabled={submitting} className="h-10 w-full">
          {submitting ? <Spinner data-icon="inline-start" /> : <LogIn data-icon="inline-start" />}
          {submitting ? w("Signing in…") : w("Sign in")}
        </Button>
      </form>

      <p className="mt-8 text-sm text-muted-foreground">
        {w("Need an account? Ask your school office.")}
        {orgMode ? (
          <>
            {" "}
            <Link className="font-medium text-primary hover:underline" to="/login">
              {w("Sign in to a different school")}
            </Link>
          </>
        ) : null}
      </p>
    </AuthLayout>
  );
}
