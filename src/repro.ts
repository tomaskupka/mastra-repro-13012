/**
 * Reproduction for: https://github.com/mastra-ai/mastra/issues/13012
 *
 * `structuredOutput` + `generate()` causes runaway token generation in step 2
 *
 * Bug 1: maxSteps:2 (or default 5) → step 2 generates 10K+ garbage tokens
 * Bug 2: maxSteps:1 → result.object is undefined despite valid tool call in step 1
 *
 * Run: npx tsx src/repro.ts
 * Requires: ANTHROPIC_API_KEY in .env
 */
import 'dotenv/config';
import { z } from 'zod';
import { reviewerAgent } from './mastra/agents/reviewer-agent';

const reviewSchema = z.object({
  title: z.string(),
  author: z.string(),
  rating: z.number().min(1).max(5),
  themes: z.array(z.string()),
  summary: z.string(),
  recommendation: z.enum(['must-read', 'worth-reading', 'skip']),
});

const prompt = `Review the book "Sapiens" by Yuval Noah Harari. Provide a structured review.`;

async function testCase(label: string, maxSteps: number) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`TEST: ${label} (maxSteps: ${maxSteps})`);
  console.log('='.repeat(60));

  const start = Date.now();

  try {
    const result = await reviewerAgent.generate(
      [{ role: 'user', content: prompt }],
      {
        maxSteps,
        structuredOutput: { schema: reviewSchema },
        onStepFinish: (step) => {
          const elapsed = Date.now() - start;
          console.log(`  [step] finishReason=${step.finishReason}, ` +
            `toolCalls=${step.toolCalls?.length ?? 0}, ` +
            `textLength=${step.text?.length ?? 0}, ` +
            `elapsed=${elapsed}ms`);
        },
      },
    );

    const elapsed = Date.now() - start;
    console.log(`\n  Completed in ${elapsed}ms`);
    console.log(`  result.object is: ${result.object === undefined ? 'UNDEFINED ← BUG' : 'defined ✓'}`);
    console.log(`  result.text length: ${result.text?.length ?? 0}`);

    if (result.object) {
      console.log(`  result.object.title: ${(result.object as z.infer<typeof reviewSchema>).title}`);
      console.log(`  result.object.rating: ${(result.object as z.infer<typeof reviewSchema>).rating}`);
    }
  } catch (err: unknown) {
    const elapsed = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    console.log(`\n  FAILED after ${elapsed}ms`);
    console.log(`  Error: ${message.slice(0, 300)}`);
  }
}

async function main() {
  console.log('Mastra structuredOutput + generate() reproduction');
  console.log(`@mastra/core version: see package.json`);
  console.log(`Model: claude-sonnet-4-5-20250929`);

  // Test 1: maxSteps:1 → result.object should be populated but is undefined
  await testCase('maxSteps:1 — result.object is undefined', 1);

  // Test 2: maxSteps:2 → step 2 generates massive garbage output
  // WARNING: This will be slow (~3-5 min) and expensive (~15K output tokens)
  // Uncomment to reproduce:
  // await testCase('maxSteps:2 — runaway token generation in step 2', 2);

  console.log('\n\nDone. See issue for full details.');
}

main().catch(console.error);
