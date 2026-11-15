"use client";

import type { ReactNode } from "react";
import { categoryTodo } from "@/lib/attention";
import { useLiveAlerts, useLiveRequests, useNow } from "@/lib/live-store";
import type { Alert, Category, DataRequest } from "@/lib/types";
import { TodoCard } from "./todo-card";

/**
 * "To do today" of one category, kept up to date by the live store: resolved alerts leave,
 * the astronaut's new alerts join, completed requests leave (`request.updated`, or at once
 * when entered on this device). Same items as the category's sidebar badge.
 */
export function LiveTodoCard({
  category,
  alerts: initialAlerts,
  requests: initialRequests,
  astronautId,
  serverNow,
  empty,
  footer,
  hideWhenEmpty = false,
  includeAlerts = true,
  className,
}: {
  category: Category;
  alerts: Alert[];
  requests: DataRequest[];
  /** Code of the signed-in astronaut ("AX-01"): only their new alerts join. */
  astronautId: string;
  /** Server `clockNow()`, for "overdue by …". */
  serverNow: string;
  empty: string;
  footer?: ReactNode;
  /** Render nothing while nothing is asked (screens where the card is not part of the layout). */
  hideWhenEmpty?: boolean;
  /** false when the screen shows the category's alerts itself (Sleep & Mind's trend banners). */
  includeAlerts?: boolean;
  className?: string;
}) {
  const alerts = useLiveAlerts(initialAlerts, (a) => a.astronautId === astronautId, serverNow);
  const requests = useLiveRequests(initialRequests);
  const now = useNow(serverNow);
  const todo = categoryTodo(category, includeAlerts ? alerts : [], requests);
  if (hideWhenEmpty && todo.alerts.length + todo.requests.length === 0) return null;
  return <TodoCard todo={todo} now={now} empty={empty} footer={footer} className={className} />;
}
