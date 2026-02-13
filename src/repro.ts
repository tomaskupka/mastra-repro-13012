/**
 * Reproduction for: https://github.com/mastra-ai/mastra/issues/13012
 *
 * `structuredOutput` + `agent.generate()` with memory causes:
 *   Bug 1: maxSteps:1 → result.object is undefined despite valid tool call in step 1
 *   Bug 2: maxSteps:2 (or default 5) → step 2 generates unnecessary output
 *   Bug 3: With complex prompts, step 2 generates 10K+ garbage tokens (runaway)
 *
 * Setup: Agent has Memory with workingMemory enabled (injects updateWorkingMemory tool).
 *        No custom tools — only the framework-injected updateWorkingMemory tool.
 *
 * Run: npx tsx src/repro.ts           # Bug 1 + Bug 2 (simple prompt)
 *      npx tsx src/repro.ts --stress  # Bug 3 (complex prompt, runaway generation)
 *
 * Requires: ANTHROPIC_API_KEY in .env
 */
import 'dotenv/config';
import { z } from 'zod';
import { reviewerAgent } from './mastra/agents/reviewer-agent';

// --- Simple schema (for Bug 1 + Bug 2) ---
const reviewSchema = z.object({
  title: z.string(),
  author: z.string(),
  rating: z.number().describe('Rating from 1 to 5'),
  themes: z.array(z.string()),
  summary: z.string(),
  recommendation: z.enum(['must-read', 'worth-reading', 'skip']),
});

// --- Complex schema (for Bug 3 / runaway stress test) ---
// Matches the real-world schema structure: nested objects, arrays, .nullish() enums
const workflowParamsSchema = z.object({
  sourceTargets: z.array(z.string()).optional(),
  limit: z.number().optional(),
  sortBy: z.enum(['hot', 'new', 'top', 'rising']).nullish(),
  timeFilter: z.enum(['hour', 'day', 'week', 'month', 'year']).nullish(),
  query: z.string().optional(),
});

const analysisSchema = z.object({
  decisions: z.array(z.object({
    strategy: z.enum(['broaden', 'deepen', 'challenge', 'wait']),
    mode: z.enum(['explore', 'search']),
    workflow_params: workflowParamsSchema,
    rationale: z.string(),
    estimated_budget: z.number(),
  })),
  total_budget: z.number(),
  cycle_rationale: z.string(),
});

const simplePrompt = `Review the book "Sapiens" by Yuval Noah Harari. Provide a structured review.`;

// Large prompt with data context — triggers runaway generation in step 2
function buildStressPrompt(): string {
  // Simulate a complex analytical prompt with lots of input data
  const clusters = Array.from({ length: 15 }, (_, i) => ({
    id: i + 1,
    confidence: ['stable', 'emerging', 'weak'][i % 3],
    avg_silhouette: +(0.2 + Math.random() * 0.5).toFixed(3),
    frequency: Math.floor(3 + Math.random() * 20),
    effective_count: +(2 + Math.random() * 15).toFixed(1),
    sample_signals: [
      `Users report difficulty with ${['authentication', 'onboarding', 'billing', 'performance', 'integrations'][i % 5]}`,
      `Pain point around ${['developer experience', 'documentation', 'pricing', 'reliability', 'migration'][i % 5]}`,
    ],
    source_diversity: {
      unique_sources: Math.floor(2 + Math.random() * 8),
      dominant_source: ['r/webdev', 'r/programming', 'r/startups', 'r/saas', 'r/devops'][i % 5],
      dominant_ratio: +(0.3 + Math.random() * 0.5).toFixed(2),
    },
  }));

  const coverage = [
    'r/webdev', 'r/programming', 'r/startups', 'r/saas', 'r/devops',
    'r/entrepreneur', 'r/smallbusiness', 'r/reactjs', 'r/nodejs', 'r/typescript',
  ].map(sub => ({
    source: 'reddit',
    source_target: sub,
    sources_count: Math.floor(10 + Math.random() * 50),
    signals_count: Math.floor(3 + Math.random() * 20),
    last_fetched: new Date(Date.now() - Math.random() * 7 * 86400000).toISOString(),
  }));

  return `You are a research strategist deciding what data to collect next.

## Current State

### Clusters (${clusters.length} total)
${JSON.stringify(clusters, null, 2)}

### Coverage Stats
${JSON.stringify(coverage, null, 2)}

### Last Cycle
The previous cycle ran 2 days ago. It broadened into r/devops and r/typescript,
yielding 12 new signals. Two emerging clusters gained momentum. One stable cluster
showed signs of saturation with no new signals in the last 3 cycles.

### Budget
Maximum 50 API calls this cycle. Each action costs approximately its limit parameter.

## Your Task

Analyze the cluster state, coverage gaps, and recent momentum. Decide which research
actions to take. Consider:
- Which clusters need validation (emerging → stable)?
- Which sources are saturated vs untapped?
- Where are the coverage gaps?
- Should you broaden into new territory or deepen existing clusters?

Output your decisions as structured JSON.

## Working Memory
After deciding, update your working memory to reflect what you learned and what you plan to do next.`;
}

async function testCase(
  label: string,
  maxSteps: number | undefined,
  schema: z.ZodType,
  prompt: string,
  resource: string = 'test-project',
) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`TEST: ${label} (maxSteps: ${maxSteps ?? 'default'})`);
  console.log('='.repeat(60));

  const start = Date.now();

  try {
    const result = await reviewerAgent.generate(
      [{ role: 'user', content: prompt }],
      {
        ...(maxSteps !== undefined && { maxSteps }),
        structuredOutput: { schema },
        memory: {
          resource,
          thread: `test-${Date.now()}`,
        },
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
  } catch (err: unknown) {
    const elapsed = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    console.log(`\n  FAILED after ${elapsed}ms`);
    console.log(`  Error: ${message.slice(0, 500)}`);
  }
}

async function main() {
  const stressMode = process.argv.includes('--stress');

  console.log('Mastra structuredOutput + generate() reproduction');
  console.log('https://github.com/mastra-ai/mastra/issues/13012');
  console.log('');
  console.log('Setup: Agent with Memory (workingMemory enabled)');
  console.log('       structuredOutput passed to generate()');
  console.log('       No custom tools — only framework-injected updateWorkingMemory');
  console.log(`Mode:  ${stressMode ? 'STRESS (complex prompt — may take 3-5 min)' : 'NORMAL (simple prompt)'}`);
  console.log('');

  if (stressMode) {
    // Populate working memory with multiple calls (no structuredOutput)
    // This simulates prior successful cycles that accumulated working memory
    // before structuredOutput was added (each cycle updated memory).
    const runId = Date.now();
    const warmupResource = `stress-${runId}`;

    console.log('Warmup 1/3: Seeding working memory (initial strategy)...');
    let warmupStart = Date.now();
    await reviewerAgent.generate(
      [{ role: 'user', content: `You are starting research on developer tools and authentication.
Set up your working memory with:
- reading_mode: "discovery"
- topics_of_interest: ["authentication", "developer experience", "API design", "onboarding", "pricing models"]
- active_strategy: Focus on identifying pain points across developer tool categories. Look for patterns in authentication friction, onboarding complexity, and pricing confusion.
- open_questions: ["Are auth and onboarding the same problem from different angles?", "Is API rate limiting a real pain point or just noise?", "Which sources are echo chambers vs genuine signal?", "Do pricing complaints correlate with company size?", "Is there a gap between open-source and paid tool pain points?"]
Update your working memory now.` }],
      { memory: { resource: warmupResource, thread: `warmup-1-${runId}` } },
    );
    console.log(`  Done in ${Date.now() - warmupStart}ms`);

    console.log('Warmup 2/3: Adding book intelligence and genre analysis...');
    warmupStart = Date.now();
    await reviewerAgent.generate(
      [{ role: 'user', content: `Based on your research so far, update your working memory with these findings:
- book_intelligence: Record notes on these sources you've analyzed:
  1. "r/webdev authentication threads" — High signal. OAuth2 and SSO setup dominates complaints. Multi-tenant auth is an unsolved pain point for indie devs.
  2. "r/programming API discussions" — Mixed signal. Rate limiting complaints exist but most are from hobby projects, not paying customers.
  3. "r/startups onboarding posts" — Strong signal. First-time user experience is consistently cited as churn driver. Activation metrics are poorly understood.
  4. "r/saas pricing threads" — Moderate signal. Per-seat pricing backlash growing. Usage-based pricing creates anxiety.
  5. "r/devops infrastructure posts" — Low relevance for current focus, but infrastructure pain correlates with scaling teams.
  6. "HackerNews developer tools" — High signal but echo chamber risk. Same 3-4 commenters drive most discussions.
- genre_analysis: Record patterns:
  1. Authentication: strong confidence. Pain is real, diverse sources confirm. OAuth/SSO setup takes 2-4 weeks for most teams.
  2. Onboarding: moderate confidence. Clear pattern but solutions vary wildly by product category.
  3. Pricing: moderate confidence. Growing backlash against per-seat but no clear alternative winning.
  4. API Design: weak confidence. Complaints exist but fragmented across too many subcategories.
- insights: ["Auth pain concentrates in the 1-10 employee range — bigger teams have dedicated infra", "Onboarding and pricing complaints often co-occur — suggests activation is the real issue", "r/webdev and r/programming have 60% topic overlap — treat as partial echo chamber", "Search mode yields higher quality signals than explore for specific problem validation", "Emerging clusters that don't grow within 2 cycles usually decay — prune aggressively"]
Update all of this in your working memory.` }],
      { memory: { resource: warmupResource, thread: `warmup-2-${runId}` } },
    );
    console.log(`  Done in ${Date.now() - warmupStart}ms`);

    console.log('Warmup 3/3: Updating strategy based on findings...');
    warmupStart = Date.now();
    await reviewerAgent.generate(
      [{ role: 'user', content: `Update your working memory strategy based on accumulated findings:
- active_strategy: Shift from broad discovery to targeted validation. Focus on authentication cluster (strongest evidence) and onboarding cluster (highest business impact). Deprioritize API design (too fragmented). Challenge pricing cluster — need evidence from outside Reddit to confirm it's not an echo chamber.
- Add to open_questions: Replace stale questions with: "Can we triangulate auth pain points from non-Reddit sources?", "Is the onboarding-pricing correlation causal or coincidental?", "Which specific auth flows cause the most friction?", "Are there successful solutions already in market that users aren't finding?", "What's the conversion rate from problem-aware to solution-seeking users?"
Update your working memory.` }],
      { memory: { resource: warmupResource, thread: `warmup-3-${runId}` } },
    );
    console.log(`  Done in ${Date.now() - warmupStart}ms\n`);

    // Now: Run with structuredOutput — working memory is populated (larger system prompt)
    const stressPrompt = buildStressPrompt();
    console.log(`Stress prompt length: ${stressPrompt.length} chars`);
    // No maxSteps — use framework default (matches original bug scenario)
    await testCase('STRESS default maxSteps — runaway generation', undefined, analysisSchema, stressPrompt, warmupResource);
  } else {
    // Bug 1: maxSteps:1 → result.object undefined
    await testCase('maxSteps:1 — result.object is undefined', 1, reviewSchema, simplePrompt);

    // Bug 2: maxSteps:2 → unnecessary second API roundtrip
    await testCase('maxSteps:2 — unnecessary second API roundtrip', 2, reviewSchema, simplePrompt);
  }

  console.log('\n\nDone.');
}

main().catch(console.error);
