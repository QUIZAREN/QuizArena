import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/contexts/theme-context";
import { useI18n } from "@/lib/i18n/i18n-context";
import { cn } from "@/lib/utils";

export function ThemeToggle({
  variant = "icon",
  className,
}: {
  variant?: "icon" | "row";
  className?: string;
}) {
  const { isDark, toggleTheme } = useTheme();
  const { dict } = useI18n();
  const label = isDark ? dict.common.switchToLight : dict.common.switchToDark;

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          className,
        )}
      >
        {isDark ? (
          <Sun className="size-4 shrink-0" strokeWidth={1.75} />
        ) : (
          <Moon className="size-4 shrink-0" strokeWidth={1.75} />
        )}
        <span>{isDark ? dict.common.lightMode : dict.common.darkMode}</span>
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn("size-9 shrink-0 rounded-[10px]", className)}
    >
      {isDark ? (
        <Sun className="size-4" strokeWidth={1.75} />
      ) : (
        <Moon className="size-4" strokeWidth={1.75} />
      )}
    </Button>
  );
}
