import { useSay } from "@/lib/words";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CircleAlert, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { AuthLayout } from "@/components/layouts/AuthLayout";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { PasswordInput } from "@/components/password-input";
import { apiPost, ApiError, parseZodFieldErrors } from "@/lib/api";
import { useSignInBrand } from "@/lib/org-branding";

const TITLE: Record<Step, string> = {
  request: "Reset your password",
  verify: "Enter the code",
  reset: "Set a new password",
  done: "Password updated",
};

type Step = "request" | "verify" | "reset" | "done";

type ForgotResponse = {
  ok: true;
  /** Masked (j***n@example.com) so the screen can confirm the inbox without leaking it. */
  email: string;
  otpLength: number;
  expiresInSeconds: number;
  resendAfterSeconds: number;
};

type VerifyResponse = {
  resetToken: string;
  expiresInSeconds: number;
};

function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Ticks down to zero once per second; restarts whenever `seconds` changes. */
function useCountdown(seconds: number) {
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    setRemaining(seconds);
    if (seconds <= 0) return;
    const id = window.setInterval(() => {
      setRemaining((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [seconds]);

  return remaining;
}

/**
 * Three-step password reset: request a code, verify it, choose a new password.
 *
 * The OTP is exchanged for a short-lived reset token in step 2, so the code itself
 * never lingers in component state while the new password is being typed.
 */
export function ForgotPasswordPage({ orgMode = false }: { orgMode?: boolean }) {
  const w = useSay();
  const { orgSlug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const brand = useSignInBrand(orgMode ? orgSlug : undefined);
  const loginPath = orgMode && orgSlug ? `/o/${orgSlug}/login` : "/login";

  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpLength, setOtpLength] = useState(6);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Restarting these two timers is what re-arms the resend button and expiry hint.
  const [expirySeed, setExpirySeed] = useState(0);
  const [resendSeed, setResendSeed] = useState(0);
  const expiresIn = useCountdown(expirySeed);
  const resendIn = useCountdown(resendSeed);
  const autoSubmittedFor = useRef<string | null>(null);

  const passwordProblem = useMemo(() => {
    if (!newPassword) return null;
    if (newPassword.length < 8) return "Password must be at least 8 characters";
    if (!/[A-Za-z]/.test(newPassword)) return "Password must contain a letter";
    if (!/\d/.test(newPassword)) return "Password must contain a number";
    if (confirmPassword && newPassword !== confirmPassword) return "Passwords do not match";
    return null;
  }, [newPassword, confirmPassword]);

  function readError(err: unknown, fallback: string) {
    if (err instanceof ApiError) {
      setFieldErrors(parseZodFieldErrors(err.details));
      return err.message;
    }
    return fallback;
  }

  async function sendCode(targetEmail: string, isResend: boolean) {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const data = await apiPost<ForgotResponse>("/auth/forgot-password", {
        email: targetEmail,
      });
      setMaskedEmail(data.email);
      setOtpLength(data.otpLength);
      setExpirySeed(data.expiresInSeconds);
      setResendSeed(data.resendAfterSeconds);
      setOtp("");
      autoSubmittedFor.current = null;
      setStep("verify");
      setNotice(isResend ? "A new code is on its way." : null);
    } catch (err) {
      setError(readError(err, "Could not send the reset code"));
    } finally {
      setSubmitting(false);
    }
  }

  const verifyCode = useCallback(
    async (code: string) => {
      setSubmitting(true);
      setError(null);
      setNotice(null);
      try {
        const data = await apiPost<VerifyResponse>("/auth/forgot-password/verify", {
          email,
          otp: code,
        });
        setResetToken(data.resetToken);
        setExpirySeed(data.expiresInSeconds);
        setStep("reset");
      } catch (err) {
        setOtp("");
        autoSubmittedFor.current = null;
        setError(readError(err, "Could not verify the code"));
      } finally {
        setSubmitting(false);
      }
    },
    [email],
  );

  // Submit as soon as the last digit lands, so the common case needs no extra click.
  useEffect(() => {
    if (step !== "verify" || submitting) return;
    if (otp.length !== otpLength) return;
    if (autoSubmittedFor.current === otp) return;
    autoSubmittedFor.current = otp;
    void verifyCode(otp);
  }, [otp, otpLength, step, submitting, verifyCode]);

  async function submitNewPassword(e: FormEvent) {
    e.preventDefault();
    if (passwordProblem) {
      setError(passwordProblem);
      return;
    }
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      await apiPost("/auth/reset-password", { resetToken, newPassword });
      setStep("done");
      setNotice(null);
    } catch (err) {
      setError(readError(err, "Could not reset the password"));
    } finally {
      setSubmitting(false);
    }
  }

  const shownError = (step === "reset" && passwordProblem) || error;

  return (
    <AuthLayout brand={brand}>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{w(TITLE[step])}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {step === "request" && w("Enter the email you sign in with. We will send a one-time code to it.")}
          {step === "verify" && (
            <>
              {w("We sent it to {{email}}.", { email: maskedEmail })}{" "}
              <span className="tabular-nums">{expiresIn > 0 ? w("It works for another {{time}}.", { time: formatCountdown(expiresIn) }) : w("It has expired. Send a new one to continue.")}</span>
            </>
          )}
          {step === "reset" &&
            w("Use at least 8 characters, with a letter and a number. Your other devices will be signed out.")}
          {step === "done" && w("Sign in with your new password. Your other devices have been signed out.")}
        </p>
      </div>

      {shownError ? (
        <Alert variant="destructive" className="mb-5">
          <CircleAlert />
          <AlertDescription>{w(shownError)}</AlertDescription>
        </Alert>
      ) : null}

      {step === "request" ? (
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(email, false);
          }}
        >
          <FormField label={w("Email address")} htmlFor="reset-email" error={fieldErrors.email}>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="reset-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                placeholder="name@school.edu.in"
                className="h-10 pl-9"
              />
            </div>
          </FormField>
          <Button type="submit" size="lg" disabled={submitting || !email} className="h-10 w-full">
            {submitting ? <Spinner data-icon="inline-start" /> : null}
            {submitting ? w("Sending…") : w("Send code")}
          </Button>
        </form>
      ) : null}

      {step === "verify" ? (
        <div className="grid gap-5">
          <InputOTP
            aria-label={w("One-time code")}
            maxLength={otpLength}
            value={otp}
            onChange={setOtp}
            disabled={submitting}
            autoFocus
          >
            <InputOTPGroup>
              {Array.from({ length: otpLength }, (_, i) => (
                <InputOTPSlot key={i} index={i} className="size-11 border-muted-foreground/50 text-base" />
              ))}
            </InputOTPGroup>
          </InputOTP>

          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {notice ? w(notice) : null}
          </p>

          <Button
            type="button"
            size="lg"
            className="h-10 w-full"
            disabled={submitting || otp.length !== otpLength}
            onClick={() => void verifyCode(otp)}
          >
            {submitting ? <Spinner data-icon="inline-start" /> : null}
            {submitting ? w("Checking…") : w("Check code")}
          </Button>

          <div className="flex items-center justify-between gap-3 text-sm">
            <button
              type="button"
              className="font-medium text-primary tabular-nums hover:underline disabled:text-muted-foreground disabled:no-underline"
              disabled={submitting || resendIn > 0}
              onClick={() => void sendCode(email, true)}
            >
              {resendIn > 0 ? w("Send a new code in {{time}}", { time: formatCountdown(resendIn) }) : w("Send a new code")}
            </button>
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => {
                setStep("request");
                setOtp("");
                setError(null);
                setNotice(null);
              }}
            >
              {w("Change email")}
            </button>
          </div>
        </div>
      ) : null}

      {step === "reset" ? (
        <form className="grid gap-5" onSubmit={submitNewPassword}>
          <FormField label={w("New password")} htmlFor="reset-new-password" error={fieldErrors.newPassword}>
            <PasswordInput
              id="reset-new-password"
              required
              autoFocus
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className="h-10"
            />
          </FormField>
          <FormField label={w("New password again")} htmlFor="reset-confirm-password">
            <PasswordInput
              id="reset-confirm-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="h-10"
            />
          </FormField>
          <Button
            type="submit"
            size="lg"
            className="h-10 w-full"
            disabled={submitting || !newPassword || !confirmPassword || Boolean(passwordProblem)}
          >
            {submitting ? <Spinner data-icon="inline-start" /> : null}
            {submitting ? w("Saving…") : w("Save password")}
          </Button>
        </form>
      ) : null}

      {step === "done" ? (
        <Button size="lg" className="h-10 w-full" onClick={() => navigate(loginPath, { replace: true })}>
          {w("Go to sign in")}
        </Button>
      ) : (
        <Link
          className="mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          to={loginPath}
        >
          <ArrowLeft className="size-4" />
          {w("Back to sign in")}
        </Link>
      )}
    </AuthLayout>
  );
}
