"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type Letter = { id: string; content: string; mine: boolean; createdAt: string };
type History = { id: string; messages?: Letter[]; error?: string };
type ChatSession = { id: string; addSentMessage: (message: Letter) => void };

const reconnectInterval = 5_000;

export function useChatHistory(id: string | undefined, supabase: SupabaseClient | null) {
  const [history, setHistory] = useState<History>();
  const session = useRef<ChatSession>(null);
  const channelRemoval = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!id || !supabase) return;

    const chatId = id;
    const client = supabase;
    const controller = new AbortController();
    let fetching = false;
    let refreshPending = false;
    let sentVersion = 0;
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
      const version = sentVersion;
      try {
        const { data, error } = await client
          .rpc("chat_history", { p_chat: chatId })
          .abortSignal(controller.signal);
        if (controller.signal.aborted || version !== sentVersion) return;
        if (error) throw new Error(error.message || "Unable to load messages.");
        setHistory({ id: chatId, messages: data ?? [] });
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

    function addSentMessage(message: Letter) {
      if (controller.signal.aborted) return;
      // A read that started before the receipt may not contain this message yet.
      sentVersion++;
      if (fetching) refreshPending = true;
      setHistory(previous => {
        const existing = previous?.id === chatId ? previous.messages ?? [] : [];
        if (existing.some(letter => letter.id === message.id)) return previous;
        const messages = [...existing, message].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        return { id: chatId, messages };
      });
    }

    function startPolling() {
      if (polling === undefined) polling = window.setInterval(refresh, reconnectInterval);
    }

    function removeChannel() {
      if (!channel) return;
      const previous = channel;
      channel = undefined;
      // The SDK reuses channels with the same topic until removal finishes.
      channelRemoval.current = client.removeChannel(previous).catch(() => undefined);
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
      try {
        await channelRemoval.current;
        if (controller.signal.aborted) return;
        await client.realtime.setAuth();
        if (controller.signal.aborted) return;
        const next = client.channel(`hk15-chat:${chatId}`, { config: { private: true } });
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

    session.current = { id: chatId, addSentMessage };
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
