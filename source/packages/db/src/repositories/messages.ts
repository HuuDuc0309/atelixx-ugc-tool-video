import { MessageSchema, type Message, type MessageRole } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { newId } from '../util.js';

export type InsertMessageInput = {
  projectId: string;
  role: MessageRole;
  text: string;
  runId?: string | null;
};

export function createMessagesRepo(c: DbCollections) {
  const col = c.messages;
  return {
    async insert(input: InsertMessageInput): Promise<Message> {
      const doc = MessageSchema.parse({
        _id: newId(),
        projectId: input.projectId,
        role: input.role,
        text: input.text,
        runId: input.runId ?? null,
        createdAt: new Date(),
      } satisfies Message);
      await col.insertOne(doc);
      return doc;
    },

    /** Oldest first. */
    listByProject(projectId: string): Promise<Message[]> {
      return col.find({ projectId }).sort({ createdAt: 1, _id: 1 }).toArray();
    },
  };
}

export type MessagesRepo = ReturnType<typeof createMessagesRepo>;
