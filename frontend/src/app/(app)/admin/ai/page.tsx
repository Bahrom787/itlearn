"use client";

import { Bot, BotOff, CheckCircle2, RefreshCw, ScrollText, XCircle } from "lucide-react";
import * as React from "react";

import { AdminPage } from "@/components/admin/admin-nav";
import { useAdminResource } from "@/components/admin/admin-api";
import { featureLabel, formatDateTime, TableSkeleton } from "@/components/admin/shared";
import { EmptyState } from "@/components/blocks/empty-state";
import { ErrorAlert } from "@/components/blocks/error-alert";
import { PageHeader } from "@/components/layout/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AIUsageReport } from "@/lib/admin-types";
import { formatNumber } from "@/lib/utils";

const ALL = "all";

export default function AdminAIPage() {
  const report = useAdminResource<AIUsageReport>("/ai-usage");
  const [feature, setFeature] = React.useState(ALL);
  const [status, setStatus] = React.useState(ALL);
  const r = report.data;

  const recent = (r?.recent ?? []).filter((x) => (feature === ALL || x.feature === feature) && (status === ALL || (status === "error" ? x.status === "error" : x.status !== "error")));
  const features = [...new Set((r?.recent ?? []).map((x) => x.feature).concat((r?.features ?? []).map((f) => f.feature)))].sort();
  const totals = (r?.features ?? []).reduce(
    (t, f) => ({ calls: t.calls + f.calls, errors: t.errors + f.errors, tokens: t.tokens + f.prompt_tokens + f.completion_tokens }),
    { calls: 0, errors: 0, tokens: 0 },
  );

  return (
    <AdminPage>
      <PageHeader
        title="ИИ-преподаватель"
        description="Настройка модели и журнал запросов: функции, токены, задержка и ошибки."
        actions={
          <Button variant="outline" onClick={report.reload} disabled={report.loading}>
            <RefreshCw className={report.loading ? "animate-spin" : undefined} />
            Обновить
          </Button>
        }
      />

      {report.error && !r ? (
        <ErrorAlert message={report.error} onRetry={report.reload} />
      ) : !r ? (
        <TableSkeleton rows={8} />
      ) : (
        <div className="space-y-5">
          {r.status.configured ? (
            <Alert>
              <Bot />
              <AlertTitle>ИИ подключён</AlertTitle>
              <AlertDescription>
                Модель <span className="font-mono">{r.status.model ?? "—"}</span>, {r.status.provider ?? "OpenRouter"}. За 30 дней: {formatNumber(totals.calls)} запросов,{" "}
                {formatNumber(totals.tokens)} токенов, ошибок: {formatNumber(totals.errors)}.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <BotOff />
              <AlertTitle>ИИ не настроен</AlertTitle>
              <AlertDescription>
                {r.status.error ?? "ИИ не настроен на сервере"}. Чат с преподавателем, подсказки, разбор кода и черновики уроков недоступны, пока на сервере не задан
                OPENROUTER_API_KEY или AI_PROVIDER с локальной моделью.
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle>По функциям за 30 дней</CardTitle>
              <CardDescription>Сколько запросов делает каждая функция и во что они обходятся</CardDescription>
            </CardHeader>
            <CardContent>
              {r.features.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">За последние 30 дней запросов не было.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Функция</TableHead>
                      <TableHead className="text-right">Запросы</TableHead>
                      <TableHead className="text-right">Ошибки</TableHead>
                      <TableHead className="text-right">Токены запроса</TableHead>
                      <TableHead className="text-right">Токены ответа</TableHead>
                      <TableHead className="text-right">Средняя задержка</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...r.features]
                      .sort((a, b) => b.calls - a.calls)
                      .map((f) => (
                        <TableRow key={f.feature}>
                          <TableCell>
                            <div className="font-medium">{featureLabel(f.feature)}</div>
                            <div className="font-mono text-xs text-muted-foreground">{f.feature}</div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{formatNumber(f.calls)}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {f.errors ? <span className="text-destructive">{formatNumber(f.errors)}</span> : 0}
                            {f.calls > 0 && f.errors > 0 && <span className="ml-1 text-xs text-muted-foreground">({Math.round((f.errors / f.calls) * 100)}%)</span>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{formatNumber(f.prompt_tokens)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatNumber(f.completion_tokens)}</TableCell>
                          <TableCell className="text-right tabular-nums">{(f.avg_latency_ms / 1000).toFixed(1)} с</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-end gap-3">
              <div className="mr-auto">
                <CardTitle>Последние запросы</CardTitle>
                <CardDescription>50 последних обращений к модели</CardDescription>
              </div>
              <Select value={feature} onValueChange={setFeature}>
                <SelectTrigger className="w-48" aria-label="Функция">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Все функции</SelectItem>
                  {features.map((f) => (
                    <SelectItem key={f} value={f}>
                      {featureLabel(f)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-36" aria-label="Статус">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Любой статус</SelectItem>
                  <SelectItem value="ok">Успешные</SelectItem>
                  <SelectItem value="error">Ошибки</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent>
              {r.recent.length === 0 ? (
                <EmptyState icon={ScrollText} title="Журнал пуст" description={r.status.configured ? "Запросы к ИИ появятся здесь." : "ИИ не настроен, поэтому запросов нет."} />
              ) : recent.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Под фильтры не попал ни один запрос.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Время</TableHead>
                      <TableHead>Функция</TableHead>
                      <TableHead>Пользователь</TableHead>
                      <TableHead>Модель</TableHead>
                      <TableHead>Статус</TableHead>
                      <TableHead className="text-right">Токены</TableHead>
                      <TableHead className="text-right">Задержка</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recent.map((x, i) => (
                      <TableRow key={`${x.created_at}-${i}`}>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatDateTime(x.created_at)}</TableCell>
                        <TableCell>{featureLabel(x.feature)}</TableCell>
                        <TableCell className="max-w-48 truncate text-sm">{x.user ?? <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="max-w-48 truncate font-mono text-xs">{x.model ?? "—"}</TableCell>
                        <TableCell>
                          {x.status === "error" ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge variant="destructive" className="gap-1">
                                  <XCircle className="size-3" />
                                  ошибка
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-80 break-words">{x.error ?? "Без описания"}</TooltipContent>
                            </Tooltip>
                          ) : (
                            <Badge variant="success" className="gap-1">
                              <CheckCircle2 className="size-3" />
                              {x.status}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatNumber(x.tokens)}</TableCell>
                        <TableCell className="text-right tabular-nums">{x.latency_ms != null ? `${formatNumber(x.latency_ms)} мс` : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </AdminPage>
  );
}
