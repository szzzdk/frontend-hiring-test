import React, { useState, useCallback } from "react";
import { ItemContent, Virtuoso } from "react-virtuoso";
import cn from "clsx";
import { MessageSender, type Message } from "../__generated__/resolvers-types";
import css from "./chat.module.css";
import { gql, useQuery, useMutation, useSubscription } from "@apollo/client";

type MessageEdge = { node: Message; cursor: string };

const MESSAGES_QUERY = gql`
  query Messages($first: Int, $after: MessagesCursor) {
    messages(first: $first, after: $after) {
      edges {
        node {
          id
          text
          status
          updatedAt
          sender
        }
        cursor
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const SEND_MESSAGE_MUTATION = gql`
  mutation SendMessage($text: String!) {
    sendMessage(text: $text) {
      id
      text
      status
      updatedAt
      sender
    }
  }
`;

const MESSAGE_ADDED_SUBSCRIPTION = gql`
  subscription MessageAdded {
    messageAdded {
      id
      text
      status
      updatedAt
      sender
    }
  }
`;

const MESSAGE_UPDATED_SUBSCRIPTION = gql`
  subscription MessageUpdated {
    messageUpdated {
      id
      text
      status
      updatedAt
      sender
    }
  }
`;

const Item: React.FC<Message> = ({ text, sender }) => (
  <div className={css.item}>
    <div
      className={cn(
        css.message,
        sender === MessageSender.Admin ? css.out : css.in
      )}
    >
      {text}
    </div>
  </div>
);

const getItem: ItemContent<Message, unknown> = (_, data) => <Item {...data} />;

export const Chat: React.FC = () => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [after, setAfter] = useState<string | null>(null);

  const { data, fetchMore } = useQuery(MESSAGES_QUERY, {
    variables: { first: 30, ...(after ? { after } : {}) },
    fetchPolicy: "cache-and-network",
  });

  React.useEffect(() => {
    if (!data?.messages?.edges) return;

    setMessages((prev) => {
      const incoming = data.messages.edges.map((e: MessageEdge) => e.node);

      const map = new Map<string, Message>();
      [...prev, ...incoming].forEach((m) => map.set(m.id, m));

      return [...map.values()].sort(
        (a, b) =>
          new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
      );
    });
  }, [data]);

  const [sendMessage, { loading: sending }] = useMutation(
    SEND_MESSAGE_MUTATION
  );

  useSubscription(MESSAGE_ADDED_SUBSCRIPTION, {
    onData: ({ data }) => {
      const newMsg = data.data?.messageAdded;
      if (!newMsg) return;
      setMessages((msgs) =>
        msgs.some((m) => m.id === newMsg.id) ? msgs : [...msgs, newMsg]
      );
    },
  });

  useSubscription(MESSAGE_UPDATED_SUBSCRIPTION, {
    onData: ({ data }) => {
      const updated = data.data?.messageUpdated;
      if (!updated) return;
      setMessages((msgs) => msgs.map((m) => (m.id === updated.id ? updated : m)));
    },
  });

  const handleSend = useCallback(async () => {
    if (!input.trim()) return;
    await sendMessage({ variables: { text: input } });
    setInput("");
  }, [input, sendMessage]);

  const loadMore = useCallback(() => {
    const pageInfo = data?.messages?.pageInfo;
    if (!pageInfo?.hasNextPage) return;

    const next = pageInfo.endCursor;
    fetchMore({ variables: { after: next } });
    setAfter(next);
  }, [data, fetchMore]);

  return (
    <div className={css.root}>
      <div className={css.container}>
        <Virtuoso
          data={messages}
          itemContent={getItem}
          computeItemKey={(_, m) => m.id}   
          endReached={loadMore}
          increaseViewportBy={200}           
          followOutput="smooth"         
        />
      </div>
      <div className={css.footer}>
        <input
          type="text"
          className={css.textInput}
          placeholder="Message text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSend();
          }}
        />
        <button onClick={handleSend} disabled={sending || !input.trim()}>
          Send
        </button>
      </div>
    </div>
  );
};