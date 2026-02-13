import { Agent } from '@mastra/core/agent';
import { anthropic } from '@ai-sdk/anthropic';
import { saveNoteTool } from '../tools/note-tool';

export const reviewerAgent = new Agent({
  id: 'reviewer-agent',
  name: 'Book Reviewer',
  instructions: `You are a book reviewer. When asked to review a book, provide a structured analysis.
Always save important observations using the save-note tool.`,
  model: anthropic('claude-sonnet-4-5-20250929'),
  tools: {
    'save-note': saveNoteTool,
  },
});
