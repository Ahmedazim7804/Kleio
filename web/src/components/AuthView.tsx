import { useState, type FormEvent } from "react";

import { api } from "@/api";
import logoUrl from "@/assets/logo.svg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useKleio } from "@/context/KleioContext";

function PasswordField({ name, label }: { name: string; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type="password" className="h-10" autoFocus={name === "password"} />
    </div>
  );
}

export function AuthView() {
  const { auth, refreshAuth } = useKleio();
  const configured = auth?.configured ?? true;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { password, confirm } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setError("");
    if (password.length < 8) return setError("Password needs at least 8 characters.");
    if (!configured && password !== confirm) return setError("Passwords do not match.");

    setSubmitting(true);
    try {
      await (configured ? api.login(password) : api.setup(password));
      await refreshAuth();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader className="flex items-center gap-2.5 pb-4">
          <img src={logoUrl} alt="Kleio" className="size-7 rounded-md" />
          <span className="text-lg font-semibold tracking-tight">Kleio</span>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <PasswordField name="password" label="Password" />
            {!configured && <PasswordField name="confirm" label="Confirm password" />}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="lg" className="h-10 w-full" disabled={submitting}>
              {submitting ? "Please wait…" : configured ? "Sign in" : "Set password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
