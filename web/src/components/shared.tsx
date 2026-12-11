import type { ReactElement, ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex h-full flex-col overflow-hidden" aria-label={title}>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-9 py-8 @max-md:px-4 @max-md:py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="shrink-0">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-16 text-center text-muted-foreground">{children}</div>;
}

export function Bar({ value }: { value: number }) {
  return (
    <Progress
      value={Math.round(value)}
      className="**:data-[slot=progress-track]:h-1.5 **:data-[slot=progress-indicator]:bg-kleio"
    />
  );
}

export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
}: {
  trigger: ReactElement;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// The server sends the URL as title when a page has none; shorten that.
export function displayTitle({ title, url }: { title: string; url: string }) {
  if (title && title !== url) return title;
  try {
    const { host, pathname, searchParams } = new URL(url);
    const path = host.replace(/^www\./, "") + (pathname === "/" ? "" : pathname);
    const query = searchParams.get("q");
    return query ? `${path}: ${query}` : path;
  } catch {
    return url;
  }
}

// Same domain, same color, everywhere.
export const domainHue = (domain: string) =>
  [...domain.replace(/^www\./, "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);

// Colored initial instead of a favicon, so no domain is sent to a third party.
export function LetterIcon({ domain }: { domain: string }) {
  const name = domain.replace(/^www\./, "");
  const hue = domainHue(domain);
  return (
    <span
      aria-hidden="true"
      className="flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold uppercase"
      style={{ backgroundColor: `hsl(${hue} 45% 28%)`, color: `hsl(${hue} 70% 85%)` }}
    >
      {name[0]}
    </span>
  );
}
