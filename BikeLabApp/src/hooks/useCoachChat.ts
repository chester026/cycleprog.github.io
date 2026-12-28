// Chat state + orchestration for the AI Coach screen.
//
// Note on tool-call/tool-result matching: the backend SSE stream doesn't tag
// tool_call/tool_result events with a per-call id (see server/server.js),
// only a tool name. We match the most recent "running" call with that name,
// which is correct for the common case (each tool called once per turn) but
// could misattribute results if the model calls the same tool twice in one
// turn. Fine for v1 — flag as a follow-up if that ever shows up in practice.
//
// T-4.4 (audit S-31): the outgoing request no longer carries this
// conversation's history — the server loads it itself from coach_messages
// (see server/routes/coach.js and utils/coachSSE.ts's file header). This
// hook's job shrank to: track the *new* turn's text/hiddenContext/
// healthContext, and everything the stream sends back.
//
// T-5.x (wave 2): the conversation list moved to TanStack Query
// (useCoachConversations) instead of this hook's own apiFetch+useState, so
// it shares one cache/invalidation point with the rest of the app instead of
// going stale independently. Loading a single conversation's detail still
// happens on demand (a button tap, not at render time) via
// `queryClient.fetchQuery` against the exact same query the standalone
// `useCoachConversation` hook exposes — see coachConversationQuery.

import {useCallback, useEffect, useRef, useState} from 'react';
import {v4 as uuidv4} from 'uuid';
import {api, coach} from '../data/api';
import {streamChat} from '../utils/coachSSE';
import {queryClient} from '../data/queryClient';
import {queryKeys} from '../data/keys';
import {useCoachConversations} from '../data/hooks/useCoachConversations';
import {coachConversationQuery} from '../data/hooks/useCoachConversation';
import {
  AnalysisDetailType,
  ChatMessage,
  CoachConversationDetail,
  ConversationSummary,
  SuggestionItem,
  ToolCall,
} from '../types/coach';

const TOKEN_FLUSH_INTERVAL_MS = 50;

// Coach tools that add, change or remove calendar events (a plan scheduled
// by schedule_training_plan reaches the app as create_calendar_event calls).
const CALENDAR_WRITE_TOOLS = new Set(['create_calendar_event', 'update_calendar_event', 'delete_calendar_event']);

export function useCoachChat() {
  // Conversation list (shown on the coach's "home" screen)
  const conversationsQuery = useCoachConversations();
  const conversations: ConversationSummary[] = conversationsQuery.data ?? [];
  const loadingConversations = conversationsQuery.isLoading || conversationsQuery.isRefetching;

  // Active conversation
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const streamingTextRef = useRef('');
  const cancelRef = useRef<null | (() => void)>(null);
  const flushIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const assistantMessageIdRef = useRef<string | null>(null);

  // Mirrors `conversationId` for the same reason the old `messagesRef` used
  // to mirror `messages`: callers that fire `startNewConversation()`/
  // `openConversation()` immediately followed by `sendMessage()` in the same
  // tick (the home hero's quick-start chips do exactly this) would otherwise
  // have `sendMessage` close over the PREVIOUS render's `conversationId`,
  // since a state setter's effect isn't visible until the next render —
  // sending the new conversation's first message onto the old conversation
  // instead. Every place that changes the active conversation writes
  // through this ref synchronously, so `sendMessage` always sees the
  // current value.
  const conversationIdRef = useRef<string | null>(null);

  const refreshConversations = useCallback(async () => {
    await conversationsQuery.refetch();
  }, [conversationsQuery]);

  const stopFlushing = useCallback(() => {
    if (flushIntervalRef.current) {
      clearInterval(flushIntervalRef.current);
      flushIntervalRef.current = null;
    }
  }, []);

  const flushTokens = useCallback(() => {
    const assistantId = assistantMessageIdRef.current;
    if (!assistantId) return;
    setMessages(prev =>
      prev.map(m => (m.id === assistantId ? {...m, content: streamingTextRef.current} : m)),
    );
  }, []);

  const openConversation = useCallback(
    async (id: string) => {
      cancelRef.current?.();
      stopFlushing();
      setStreaming(false);
      setError(null);
      setLoadingConversation(true);
      try {
        const detail: CoachConversationDetail = await queryClient.fetchQuery(coachConversationQuery(id));
        conversationIdRef.current = detail.conversation.id;
        setConversationId(detail.conversation.id);
        setMessages(
          detail.messages.map(m => ({
            id: m.id,
            role: m.role,
            content: m.content,
            toolCalls: m.tool_calls || undefined,
            suggestions: m.suggestions || undefined,
            createdAt: m.created_at,
          })),
        );
        const last = detail.messages[detail.messages.length - 1];
        setSuggestions(last?.suggestions?.length ? last.suggestions : []);
      } catch (e: any) {
        setError(e?.message || 'Failed to load conversation');
      } finally {
        setLoadingConversation(false);
      }
    },
    [stopFlushing],
  );

  const startNewConversation = useCallback(() => {
    cancelRef.current?.();
    stopFlushing();
    conversationIdRef.current = null;
    setConversationId(null);
    setMessages([]);
    setSuggestions([]);
    setStreaming(false);
    setError(null);
  }, [stopFlushing]);

  const deleteConversation = useCallback(
    async (id: string) => {
      queryClient.setQueryData(
        queryKeys.coachConversations,
        (prev: ConversationSummary[] | undefined) => (prev ?? []).filter(c => c.id !== id),
      );
      if (conversationId === id) {
        startNewConversation();
      }
      try {
        await api.call(coach.deleteConversation, {params: {id}});
        queryClient.invalidateQueries({queryKey: queryKeys.coachConversations});
      } catch {
        // Non-critical — worst case it reappears on next refresh, which is
        // fine since the user already saw it disappear from the list.
        queryClient.invalidateQueries({queryKey: queryKeys.coachConversations});
      }
    },
    [conversationId, startNewConversation],
  );

  // Rename a conversation: the list shows the new title at once, the server
  // confirms it. Rejects when the server refuses, with the old title back.
  const renameConversation = useCallback(async (id: string, title: string) => {
    const previous = queryClient.getQueryData<ConversationSummary[]>(queryKeys.coachConversations);
    queryClient.setQueryData(queryKeys.coachConversations, (prev: ConversationSummary[] | undefined) =>
      (prev ?? []).map(c => (c.id === id ? {...c, title} : c)),
    );
    try {
      await api.call(coach.renameConversation, {params: {id}, body: {title}});
    } catch (renameError) {
      queryClient.setQueryData(queryKeys.coachConversations, previous);
      throw renameError;
    }
  }, []);

  const sendMessage = useCallback(
    async (
      text: string,
      options?: {
        hiddenContext?: string;
        revealDetail?: AnalysisDetailType;
        // Orthogonal to `hiddenContext` — see coachSSE.ts. Sent once as
        // `health_context` on this outgoing request only, never folded into
        // the displayed message or persisted history.
        healthContext?: Record<string, any>;
      },
    ) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      setError(null);
      const userMessage: ChatMessage = {
        id: uuidv4(),
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };
      const assistantId = uuidv4();
      assistantMessageIdRef.current = assistantId;
      // `revealDetail` is set only when this turn came from tapping a
      // specific detail chip (see SuggestedActions/CoachChatScreen) — it
      // never goes over the wire, just tags the reply we're about to stream
      // in so ChatMessageBubble knows to reveal exactly that one card
      // instead of every angle at once.
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        streaming: true,
        revealDetail: options?.revealDetail,
      };

      setMessages(prev => [...prev, userMessage, assistantMessage]);
      setSuggestions([]);
      setStreaming(true);
      streamingTextRef.current = '';

      flushIntervalRef.current = setInterval(flushTokens, TOKEN_FLUSH_INTERVAL_MS);

      const toolCalls: ToolCall[] = [];
      let calendarChanged = false;
      const applyToolCalls = () => {
        setMessages(prev =>
          prev.map(m => (m.id === assistantId ? {...m, toolCalls: [...toolCalls]} : m)),
        );
      };

      try {
        cancelRef.current = await streamChat(
          trimmed,
          conversationIdRef.current,
          {
            onToken: token => {
              streamingTextRef.current += token;
            },
            onToolCall: (name, args) => {
              toolCalls.push({name, args, status: 'running'});
              applyToolCalls();
            },
            onToolResult: (name, result) => {
              const call = [...toolCalls].reverse().find(tc => tc.name === name && tc.status === 'running');
              if (call) {
                call.status = 'done';
                call.result = result;
              }
              applyToolCalls();
              // The coach's checklist tools (server tools, T-6.x) change
              // /api/checklist server-side — invalidate so the Checklist
              // screen/Garage preview (both on `queryKeys.checklist`) pick
              // up the change instead of showing stale data until their
              // next unrelated refetch.
              if (name === 'add_checklist_items' || name === 'update_checklist_item') {
                queryClient.invalidateQueries({queryKey: queryKeys.checklist});
              }
              // Coach-memory tools (remember_about_rider/forget_about_rider
              // change coach_notes rows; update_rider_profile changes the
              // profile row) — invalidate so CoachMemoryScreen/
              // PersonalInfoScreen pick up the change instead of showing
              // stale data until their next unrelated refetch.
              if (name === 'remember_about_rider' || name === 'forget_about_rider') {
                queryClient.invalidateQueries({queryKey: queryKeys.coachNotes});
              }
              // complete_goal closes the goal and its sub-goals' progress
              // window server-side; update_goal/delete_goal change or drop
              // goal rows (sub-goal rename/remove, whole-goal delete).
              if (name === 'complete_goal' || name === 'update_goal' || name === 'delete_goal' || name === 'create_goal') {
                queryClient.invalidateQueries({queryKey: queryKeys.metaGoals});
                queryClient.invalidateQueries({queryKey: queryKeys.goals});
              }
              if (name === 'update_rider_profile') {
                queryClient.invalidateQueries({queryKey: queryKeys.profile});
              }
              if (CALENDAR_WRITE_TOOLS.has(name)) calendarChanged = true;
            },
            onSuggestions: items => setSuggestions(items),
            onDone: newConversationId => {
              stopFlushing();
              flushTokens();
              conversationIdRef.current = newConversationId;
              setConversationId(newConversationId);
              setMessages(prev =>
                prev.map(m => (m.id === assistantId ? {...m, streaming: false} : m)),
              );
              setStreaming(false);
              // The conversation list (title/updated_at/message_count) is
              // only known server-side — invalidate rather than patch it
              // in optimistically now that this turn actually landed.
              queryClient.invalidateQueries({queryKey: queryKeys.coachConversations});
              // Once for the whole turn, not per event: a plan arrives as
              // dozens of create_calendar_event results. Every calendar
              // query shares the 'calendar' prefix — the Calendar screen,
              // and the goal screen's plan card under this chat.
              if (calendarChanged) queryClient.invalidateQueries({queryKey: ['calendar']});
              // And this conversation's own messages: openConversation()
              // reads them through fetchQuery with a 5-minute staleTime, so
              // without this a back-and-reopen within five minutes showed
              // the snapshot from BEFORE this turn — the list already said
              // "20 messages" while the chat was missing the last two
              // (owner report, 07.10.2026).
              queryClient.invalidateQueries({queryKey: ['coachConversation', newConversationId]});
              // The reply counted against the month's messages, and a plan
              // it scheduled against the month's plans.
              queryClient.invalidateQueries({queryKey: queryKeys.accountPlan});
            },
            onRedirect: existingConversationId => {
              // The server discovered this brand-new conversation's first
              // analysis was for a ride already discussed elsewhere and
              // deleted it server-side — drop our local optimistic
              // user/assistant messages for it (they belong to a conversation
              // that no longer exists) and load the real one instead.
              stopFlushing();
              setStreaming(false);
              setMessages([]);
              conversationIdRef.current = null;
              setConversationId(null);
              openConversation(existingConversationId);
              queryClient.invalidateQueries({queryKey: queryKeys.coachConversations});
            },
            onError: message => {
              stopFlushing();
              setError(message);
              // A refusal for the month's messages means the plan the app
              // holds is out of date (used on another device, say).
              queryClient.invalidateQueries({queryKey: queryKeys.accountPlan});
              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantId
                    ? {...m, content: streamingTextRef.current || message, streaming: false, error: true}
                    : m,
                ),
              );
              setStreaming(false);
            },
          },
          {hiddenContext: options?.hiddenContext, healthContext: options?.healthContext},
        );
      } catch (e: any) {
        stopFlushing();
        setStreaming(false);
        setError(e?.message || 'Failed to reach the coach.');
        setMessages(prev =>
          prev.map(m => (m.id === assistantId ? {...m, streaming: false, error: true} : m)),
        );
      }
    },
    [streaming, flushTokens, stopFlushing, openConversation],
  );

  const cancelStream = useCallback(() => {
    cancelRef.current?.();
    stopFlushing();
    flushTokens();
    setStreaming(false);
    const assistantId = assistantMessageIdRef.current;
    if (assistantId) {
      setMessages(prev => prev.map(m => (m.id === assistantId ? {...m, streaming: false} : m)));
    }
  }, [flushTokens, stopFlushing]);

  useEffect(() => {
    return () => {
      cancelRef.current?.();
      stopFlushing();
    };
  }, [stopFlushing]);

  return {
    conversations,
    loadingConversations,
    refreshConversations,
    conversationId,
    loadingConversation,
    messages,
    streaming,
    suggestions,
    error,
    sendMessage,
    cancelStream,
    startNewConversation,
    openConversation,
    deleteConversation,
    renameConversation,
  };
}
