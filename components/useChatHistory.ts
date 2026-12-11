"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type Letter = { id: string; content: string; mine: boolean; createdAt: string };
type History = { id: string; messages?: Letter[]; error?: string };
type ChatSession = { id: string; refresh: () => Promise<void> };

const reconnectInterval = 5_000;

export function useChatHistory(id: string | undefined, supabase: SupabaseClient | null) {
  const [history, setHistory] = useState<History>();
  const session = useRef<ChatSession>(null);
  const channelRemoval = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!id) return;

    const chatId = id;
    const controller = new AbortController();
    let fetching = false;
    let refreshPending = false;
    let channel: RealtimeChannel | undefined;
    let polling: number | undefined;
    let retry: number | undefined;

    async function refresh(): Promise<void> {
      if (controller.signal.aborted) return;
      if (fetching) {
        refreshPending = true;
        return;
      }

      fetching = true;
      try {
        const response = await fetch(`/api/chat/${chatId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load messages.");
        if (!controller.signal.aborted) setHistory({ id: chatId, messages: data.messages ?? [] });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "Unable to load messages.";
          setHistory(previous => ({
            id: chatId,
            messages: previous?.id === chatId ? previous?.messages : undefined,
            error: message,
          }));
        }
      } finally {
        fetching = false;
        if (refreshPending) {
          refreshPending = false;
          void refresh();
        }
      }
    }

    function startPolling() {
      if (polling === undefined) polling = window.setInterval(refresh, reconnectInterval);
    }

    function removeChannel() {
      if (!channel || !supabase) return;
      const previous = channel;
      channel = undefined;
      // The SDK reuses channels with the same topic until removal finishes.
      channelRemoval.current = supabase.removeChannel(previous).catch(() => undefined);
    }

    function retryConnection() {
      startPolling();
      if (retry !== undefined) return;
      retry = window.setTimeout(() => {
        retry = undefined;
        removeChannel();
        void connect();
      }, reconnectInterval);
    }

    async function connect() {
      if (!supabase) return;
      try {
        await channelRemoval.current;
        if (controller.signal.aborted) return;
        await supabase.realtime.setAuth();
        if (controller.signal.aborted) return;
        const next = supabase.channel(`hk15-chat:${chatId}`, { config: { private: true } });
        channel = next;
        next.on("broadcast", { event: "message_added" }, () => {
          if (channel === next) void refresh();
        }).subscribe(status => {
          if (controller.signal.aborted || channel !== next) return;
          if (status === "SUBSCRIBED") {
            window.clearInterval(polling);
            window.clearTimeout(retry);
            polling = undefined;
            retry = undefined;
            void refresh();
          } else {
            retryConnection();
          }
        });
      } catch {
        if (!controller.signal.aborted) retryConnection();
      }
    }

    session.current = { id: chatId, refresh };
    void refresh();
    startPolling();
    void connect();
    window.addEventListener("online", refresh);

    return () => {
      controller.abort();
      session.current = null;
      window.clearInterval(polling);
      window.clearTimeout(retry);
      window.removeEventListener("online", refresh);
      removeChannel();
    };
  }, [id, supabase]);

  const current = id && history?.id === id ? history : undefined;
  return { messages: current?.messages, historyError: current?.error, session };
}
