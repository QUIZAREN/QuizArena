import { Languages } from "lucide-react";

import { useI18n, type Locale } from "@/lib/i18n/i18n-context";
import { cn } from "@/lib/utils";

export function LanguageToggle({
  variant = "compact",
  className,
}: {
  variant?: "compact" | "row";
  className?: string;
}) {
  const { locale, setLocale, dict } = useI18n();
  const options: Locale[] = ["fr", "en"];

  if (variant === "row") {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5",
          className,
        )}
        role="group"
        aria-label={dict.common.switchLanguage}
      >
        <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Languages className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{dict.common.language}</span>
        </span>
        <div className="inline-flex rounded-lg border bg-background p-0.5">
          {options.map((code) => {
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                data-locale={code}
                aria-pressed={active}
                onClick={() => setLocale(code)}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide uppercase transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {code.toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex h-9 shrink-0 items-center rounded-[10px] border bg-card p-0.5",
        className,
      )}
      role="group"
      aria-label={dict.common.switchLanguage}
    >
      <Languages
        className="mx-1.5 hidden size-3.5 text-muted-foreground sm:block"
        strokeWidth={1.75}
      />
      {options.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            data-locale={code}
            aria-pressed={active}
            onClick={() => setLocale(code)}
            className={cn(
              "h-full cursor-pointer rounded-[7px] px-2.5 text-xs font-semibold tracking-wide uppercase transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
