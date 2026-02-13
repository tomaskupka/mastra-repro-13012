import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { reviewerAgent } from '../agents/reviewer-agent';

// Schema the agent should return via structuredOutput
const reviewSchema = z.object({
  title: z.string(),
  author: z.string(),
  rating: z.number().describe('Rating from 1 to 5'),
  themes: z.array(z.string()),
  summary: z.string(),
  recommendation: z.enum(['must-read', 'worth-reading', 'skip']),
});

// Workflow step that calls agent.generate() with structuredOutput
// This mirrors the real-world pattern: workflow step → agent.generate() with memory + structuredOutput
const reviewStep = createStep({
  id: 'review-book',
  description: 'Ask the agent to review a book and return structured JSON',
  inputSchema: z.object({
    bookTitle: z.string(),
    bookAuthor: z.string(),
  }),
  outputSchema: reviewSchema,
  execute: async ({ inputData }) => {
    const prompt = `Review the book "${inputData.bookTitle}" by ${inputData.bookAuthor}. Provide a structured review.`;

    console.log('[review-book] Calling agent.generate() with structuredOutput...');
    const start = Date.now();

    const result = await reviewerAgent.generate(
      [{ role: 'user', content: prompt }],
      {
        // BUG: structuredOutput + memory causes two issues:
        // 1. With default maxSteps (5) or maxSteps:2 → step 2 generates 10K+ garbage tokens
        // 2. With maxSteps:1 → result.object is undefined despite valid tool call in step 1
        structuredOutput: { schema: reviewSchema },
        memory: {
          resource: 'test-project',
          thread: `review-${Date.now()}`,
        },
        onStepFinish: (step) => {
          console.log(`  [step] finishReason=${step.finishReason}, ` +
            `toolCalls=${step.toolCalls?.length ?? 0}, ` +
            `textLength=${step.text?.length ?? 0}, ` +
            `elapsed=${Date.now() - start}ms`);
        },
      },
    );

    const elapsed = Date.now() - start;
    console.log(`[review-book] generate() completed in ${elapsed}ms`);
    console.log(`[review-book] result.object is: ${result.object === undefined ? 'UNDEFINED ← BUG' : 'defined ✓'}`);
    console.log(`[review-book] result.text length: ${result.text?.length ?? 0}`);

    if (!result.object) {
      throw new Error(`structuredOutput returned undefined result.object after ${elapsed}ms`);
    }

    return result.object as z.infer<typeof reviewSchema>;
  },
});

export const reviewWorkflow = createWorkflow({
  id: 'review-workflow',
  description: 'Workflow that calls agent.generate() with structuredOutput inside a step',
  inputSchema: z.object({
    bookTitle: z.string(),
    bookAuthor: z.string(),
  }),
  outputSchema: reviewSchema,
})
  .then(reviewStep);

reviewWorkflow.commit();
