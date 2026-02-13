import { Mastra } from '@mastra/core/mastra';
import { reviewerAgent } from './agents/reviewer-agent';

export const mastra = new Mastra({
  agents: {
    'reviewer-agent': reviewerAgent,
  },
});
