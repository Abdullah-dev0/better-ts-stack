"use client";

import { memo, useEffect, useRef, useState } from "react";

import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";

import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// The model's Markdown, without raw HTML or images: an image URL written by a
// model could send conversation data to another server. memo() keeps earlier
// replies from being parsed again on every keystroke and streamed word
const Reply = memo(function Reply({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 wrap-break-word [&_a]:underline [&_code]:font-mono [&_code]:text-sm [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:bg-background [&_pre]:p-3 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img"]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
});

// Sends the conversation to /api/chat and shows the reply as it streams in.
// Stop aborts the request, and the route handler stops the model call
export function Chat() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, isLoading, stop, error } = useChat({
    connection: fetchServerSentEvents("/api/chat"),
    // Ties the requests of one conversation together on the server
    threadId: "chat",
  });
  // Dots until the first words of the reply arrive, as the model may take a
  // while to start
  const last = messages.at(-1);
  const isThinking =
    isLoading &&
    !(
      last?.role === "assistant" &&
      last.parts.some((part) => part.type === "text" && part.content !== "")
    );

  // Follows the reply as it grows, until the user scrolls up
  const listRef = useRef<HTMLUListElement>(null);
  const isAtBottom = useRef(true);
  useEffect(() => {
    const list = listRef.current;
    if (list && isAtBottom.current) list.scrollTop = list.scrollHeight;
  }, [messages, isThinking]);

  return (
    <div className="flex flex-col gap-4">
      <ul
        ref={listRef}
        className="flex max-h-[60svh] flex-col gap-3 overflow-y-auto"
        aria-live="polite"
        onScroll={(event) => {
          const list = event.currentTarget;
          isAtBottom.current =
            list.scrollHeight - list.scrollTop - list.clientHeight < 40;
        }}
      >
        {messages.map((message) => (
          <li
            key={message.id}
            className={
              message.role === "user"
                ? "bg-primary text-primary-foreground max-w-[85%] self-end rounded-lg px-3 py-2"
                : "bg-muted max-w-[85%] self-start rounded-lg px-3 py-2"
            }
          >
            {message.parts.map((part, index) => {
              if (part.type !== "text") return null;
              return message.role === "user" ? (
                <p key={index} className="whitespace-pre-wrap">
                  {part.content}
                </p>
              ) : (
                <Reply key={index} text={part.content} />
              );
            })}
          </li>
        ))}
        {isThinking ? (
          <li
            role="status"
            className="bg-muted flex items-center gap-1 self-start rounded-lg px-3 py-3.5"
          >
            <span className="sr-only">Thinking</span>
            <span className="bg-muted-foreground size-1.5 rounded-full motion-safe:animate-bounce" />
            <span className="bg-muted-foreground size-1.5 rounded-full motion-safe:animate-bounce motion-safe:[animation-delay:150ms]" />
            <span className="bg-muted-foreground size-1.5 rounded-full motion-safe:animate-bounce motion-safe:[animation-delay:300ms]" />
          </li>
        ) : null}
      </ul>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter submits the form even while Stop has replaced Send
          if (isLoading || input.trim() === "") return;
          isAtBottom.current = true;
          void sendMessage(input);
          setInput("");
        }}
      >
        <Input
          aria-label="Message"
          placeholder="Ask anything"
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        {isLoading ? (
          <Button type="button" variant="outline" onClick={stop}>
            Stop
          </Button>
        ) : (
          <Button type="submit">Send</Button>
        )}
      </form>
    </div>
  );
}
