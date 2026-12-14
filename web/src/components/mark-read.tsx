"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Marks notifications read once they've been seen (the header count updates on refresh). */
export function MarkRead({ unread }: { unread: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!unread) return;
    fetch("/api/notifications/read", { method: "POST" }).then(() => router.refresh());
  }, [unread, router]);
  return null;
}
