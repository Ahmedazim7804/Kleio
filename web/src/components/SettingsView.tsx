import { useState, type FormEvent } from "react";
import { Copy } from "lucide-react";

import { api, type Client } from "@/api";
import { Bar, ConfirmDialog, Page, Section } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberField } from "@/components/ui/number-field";
import { Separator } from "@/components/ui/separator";
import { useKleio } from "@/context/KleioContext";
import { useFetch } from "@/hooks/useFetch";
import { formatBytes, formatTimestamp } from "@/utils/format";

function clientStatus(c: Client) {
  if (c.revoked_at) return `Revoked ${formatTimestamp(c.revoked_at)}`;
  if (c.last_seen_at) return `Last sync ${formatTimestamp(c.last_seen_at)}`;
  return `Created ${formatTimestamp(c.created_at)}`;
}

function Browsers() {
  const { notify, bumpDataVersion } = useKleio();
  const { data: clients, reload } = useFetch(api.listClients, []);
  const [name, setName] = useState("");
  const [token, setToken] = useState("");

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const created = await api.createClient(name.trim());
    setToken(created.token);
    setName("");
    reload();
  };

  const revoke = async (id: string, purge: boolean) => {
    await api.revokeClient(id, purge);
    reload();
    if (purge) bumpDataVersion();
    notify(purge ? "Browser data removed" : "Token revoked");
  };

  return (
    <Section title="Browsers">
      <form className="flex gap-2.5" onSubmit={create}>
        <Input
          className="h-9 flex-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Browser name"
          aria-label="Browser name"
        />
        <Button type="submit" size="lg" className="h-9" disabled={!name.trim()}>
          New token
        </Button>
      </form>

      {token && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-kleio/50 bg-secondary px-3.5 py-2.5">
          <code className="text-sm break-all">{token}</code>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(token);
              notify("Token copied");
            }}
          >
            <Copy className="size-3.5" />
            Copy
          </Button>
        </div>
      )}

      {clients?.length === 0 && <p className="text-sm text-muted-foreground">No paired browsers.</p>}

      <div className="flex flex-col divide-y">
        {clients?.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[15px] font-medium">{c.name}</span>
                <Badge variant={c.revoked_at ? "outline" : "secondary"}>{c.revoked_at ? "Revoked" : "Active"}</Badge>
              </div>
              <span className="text-[13px] text-muted-foreground">{clientStatus(c)}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {!c.revoked_at && (
                <Button variant="secondary" size="sm" onClick={() => revoke(c.id, false)}>
                  Revoke
                </Button>
              )}
              <ConfirmDialog
                trigger={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                  >
                    Delete data
                  </Button>
                }
                title={`Delete ${c.name}?`}
                description="Removes this browser and all visits synced from it."
                confirmLabel="Delete data"
                onConfirm={() => revoke(c.id, true)}
              />
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Storage() {
  const { notify, dataVersion, bumpDataVersion } = useKleio();
  const { data: storage } = useFetch(api.getStorageStats, [dataVersion]);
  const [days, setDays] = useState<number | null>(30);

  const prune = async () => {
    if (!days) return;
    const res = await api.pruneMedia(days);
    bumpDataVersion();
    notify(`Removed ${res.deleted_screenshots} screenshots, ${res.deleted_doms} snapshots`);
  };

  const rows = storage
    ? ([
        ["Database", `${storage.visits_count} visits`, storage.db_bytes],
        ["Screenshots", `${storage.screenshots_count} files`, storage.screenshots_bytes],
        ["HTML snapshots", `${storage.dom_count} files`, storage.dom_bytes],
      ] as const)
    : [];
  const totalBytes = rows.reduce((sum, [, , bytes]) => sum + bytes, 0);

  return (
    <Section
      title="Storage"
      action={
        storage && (
          <Badge variant="secondary" className="tabular-nums">
            {formatBytes(totalBytes)}
          </Badge>
        )
      }
    >
      {rows.map(([label, count, bytes]) => (
        <div key={label} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-4 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-medium">{label}</span>
              <span className="text-xs text-muted-foreground">{count}</span>
            </div>
            <span className="font-medium tabular-nums">{formatBytes(bytes)}</span>
          </div>
          <Bar value={totalBytes ? (bytes / totalBytes) * 100 : 0} />
        </div>
      ))}

      <Separator />

      <div className="flex flex-wrap items-center gap-2.5">
        <NumberField min={1} value={days} onValueChange={setDays} aria-label="Days" />
        <Button variant="secondary" size="lg" className="h-9" onClick={prune} disabled={!days}>
          Prune media older than {days ?? 0} days
        </Button>
      </div>
    </Section>
  );
}

function Password() {
  const [message, setMessage] = useState({ ok: true, text: "" });

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { current, next } = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setMessage({ ok: true, text: "" });
    if (!current) return setMessage({ ok: false, text: "Enter your current password." });
    if (next.length < 8) return setMessage({ ok: false, text: "New password needs at least 8 characters." });
    try {
      await api.changePassword(current, next);
      form.reset();
      setMessage({ ok: true, text: "Password updated." });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  };

  return (
    <Section title="Password">
      <form className="flex flex-col items-start gap-4" onSubmit={submit}>
        <div className="flex w-full flex-col gap-1.5">
          <Label htmlFor="current">Current password</Label>
          <Input id="current" name="current" type="password" className="h-9" />
        </div>
        <div className="flex w-full flex-col gap-1.5">
          <Label htmlFor="next">New password</Label>
          <Input id="next" name="next" type="password" className="h-9" />
        </div>
        {message.text && (
          <p className={message.ok ? "text-sm text-chart-2" : "text-sm text-destructive"}>{message.text}</p>
        )}
        <Button type="submit" size="lg" className="h-9">
          Update password
        </Button>
      </form>
    </Section>
  );
}

export function SettingsView() {
  return (
    <Page title="Settings">
      <div className="flex max-w-2xl flex-col gap-5">
        <Browsers />
        <Storage />
        <Password />
      </div>
    </Page>
  );
}
