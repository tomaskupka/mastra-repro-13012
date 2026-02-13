# Reproduction: `structuredOutput` + `generate()` — `result.object` undefined & unnecessary second API roundtrip

**Issue**: https://github.com/mastra-ai/mastra/issues/13012

## Setup

- Agent with `Memory` (workingMemory enabled) — this injects the `updateWorkingMemory` tool automatically
- `agent.generate()` called with `structuredOutput` option from inside a workflow step
- **No custom tools** — only the framework-injected `updateWorkingMemory`
- Model: `claude-sonnet-4-5-20250929`

**Critical**: Requires `@ai-sdk/anthropic@3.0.9` (not latest). Newer versions use Anthropic's native `output_format` which bypasses the tool-call code path entirely and doesn't trigger the bug.

## The Bugs

### Bug 1: `maxSteps: 1` — `result.object` is `undefined`

The model correctly calls the structuredOutput tool in step 1 (valid JSON in tool call args, `finishReason: 'tool-calls'`), but `result.object` is `undefined`. The framework doesn't extract the structured data from the completed tool call.

### Bug 2: `maxSteps: 2` (or default 5) — unnecessary second API roundtrip

Step 1 captures the valid structured output via tool call (~3s). Then Mastra sends the tool results back to the model for step 2, which generates another ~1.4K tokens of text (~8s). The structured data was already captured — step 2 is wasted time and tokens.

**Note**: With simple prompts, step 2 generates ~1K tokens. With complex prompts (long agent instructions + large input context), step 2 can generate **10K-13K+ garbage tokens** (3-5 minutes), stuffing thousands of random keywords into fields, causing client disconnects or validation errors.

## Reproduce

```bash
git clone https://github.com/tomaskupka/mastra-repro-13012.git
cd mastra-repro-13012
npm install
cp .env.example .env   # add ANTHROPIC_API_KEY
npx tsx src/repro.ts
```

You can also test via Mastra Studio: `npm run dev` → open the workflow → run with `{ "bookTitle": "Sapiens", "bookAuthor": "Yuval Noah Harari" }`.

### Actual output

```
TEST: maxSteps:1 — result.object is undefined (maxSteps: 1)
  [step] finishReason=tool-calls, toolCalls=1, textLength=0, elapsed=2983ms
  result.object is: UNDEFINED ← BUG

TEST: maxSteps:2 — unnecessary second API roundtrip (maxSteps: 2)
  [step] finishReason=tool-calls, toolCalls=1, textLength=0, elapsed=3453ms
  [step] finishReason=stop, toolCalls=0, textLength=1432, elapsed=11280ms
  result.object is: defined ✓
```

## Expected Behavior

- `maxSteps: 1` should populate `result.object` from the tool call args when the structured output tool call completed successfully in step 1. No second LLM call should be needed.
- If step 2 is required, it should be constrained — the structured data was already captured via the tool call in step 1.

## Workaround

Drop `structuredOutput`, use `maxSteps: 1`, ask the model to return JSON in a code block, and parse from `result.text` with Zod validation.

## Environment

- `@mastra/core`: 1.3.0
- `@mastra/memory`: 1.2.0
- `@ai-sdk/anthropic`: 3.0.9 (critical — newer versions use native output_format, different code path)
- Node.js 22+
