import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';

// Memory with working memory enabled — this injects `updateWorkingMemory` tool
// into the agent automatically. No custom tools needed to trigger the bug.
export const reviewerMemory = new Memory({
  storage: new LibSQLStore({
    id: 'repro-memory',
    url: 'file:./mastra.db',
  }),
  options: {
    lastMessages: 10,
    workingMemory: {
      enabled: true,
      scope: 'resource',
    },
  },
});

export const reviewerAgent = new Agent({
  id: 'reviewer-agent',
  name: 'Book Reviewer',
  instructions: `You are a book reviewer. When asked to review a book, provide a structured analysis.`,
  model: anthropic('claude-sonnet-4-5-20250929'),
  memory: reviewerMemory,
});
