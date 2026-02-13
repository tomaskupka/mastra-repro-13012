import { Mastra } from '@mastra/core/mastra';
import { reviewerAgent, reviewerMemory } from './agents/reviewer-agent';
import { reviewWorkflow } from './workflows/review-workflow';

export const mastra = new Mastra({
  agents: {
    'reviewer-agent': reviewerAgent,
  },
  workflows: {
    'review-workflow': reviewWorkflow,
  },
  memory: {
    'reviewer-memory': reviewerMemory,
  },
});
