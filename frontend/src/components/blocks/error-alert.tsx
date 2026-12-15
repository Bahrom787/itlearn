import { AlertTriangle, RotateCw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Error banner for failed loads, with an optional retry button. */
export function ErrorAlert({ message, onRetry, title = "Не удалось загрузить данные" }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <Alert variant="destructive" className="items-center">
      <AlertTriangle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RotateCw />
            Повторить
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
