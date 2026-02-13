# Reproduction: `structuredOutput` + `generate()` causes runaway token generation

**Issue**: https://github.com/mastra-ai/mastra/issues/13012

## Setup

- Agent with `Memory` (workingMemory enabled) — this injects the `updateWorkingMemory` tool automatically
- `agent.generate()` called with `structuredOutput` option from inside a workflow step
- **No custom tools** — only the framework-injected `updateWorkingMemory`
- Model: `claude-sonnet-4-5-20250929`

## The Bugs

### Bug 1: `maxSteps: 1` — `result.object` is `undefined`

The model correctly calls the structuredOutput tool in step 1 (valid JSON in tool call args, `finishReason: 'tool-calls'`), but `result.object` is `undefined`. The framework doesn't extract the structured data from the completed tool call.

### Bug 2: `maxSteps: 2` (or default 5) — step 2 generates 10K+ garbage tokens

Step 1 completes correctly (~35s, ~1.5K output tokens, `finishReason: 'tool-calls'`). Then Mastra sends the tool results back to the model for step 2. Instead of a brief acknowledgment, the model generates **10K-13K+ output tokens** of garbage, stuffing thousands of random keywords into JSON fields. This takes 3-5 minutes and often causes client disconnects.

### Bug 3: `maxSteps: 2` + `maxOutputTokens: 2048` — truncated JSON validation error

Capping output tokens on step 2 truncates the response mid-JSON, causing `STRUCEMA_VALIDATION_FAILED` because required fields are missing.

## Reproduce

```bash
git clone https://github.com/tomaskupka/mastra-repro-13012.git
cd mastra-repro-13012
npm install
cp .env.example .env   # add ANTHROPIC_API_KEY
npx tsx src/repro.ts    # runs Bug 1 by default
```

To also reproduce Bug 2 (runaway tokens), uncomment the second test case in `src/repro.ts`.
**Warning**: generates ~15K output tokens and takes 3-5 minutes.

You can also test via Mastra Studio: `npm run dev` → open the workflow → run with `{ "bookTitle": "Sapiens", "bookAuthor": "Yuval Noah Harari" }`.

### Expected output

Bug 1 (`maxSteps: 1`):
```
  [step] finishReason=tool-calls, toolCalls=1, textLength=..., elapsed=~35000ms
  result.object is: UNDEFINED <-- BUG
```

Bug 2 (`maxSteps: 2`, uncommented):
```
  [step] finishReason=tool-calls, toolCalls=1, textLength=..., elapsed=~35000ms
  [step] finishReason=stop, toolCalls=0, textLength=13000+, elapsed=~300000ms
```

## Expected Behavior

- `maxSteps: 1` should populate `result.object` from the tool call args when the structured output tool call completed successfully in step 1.
- If step 2 is needed, it should be constrained. The structured data was already captured via the tool call.

## Workaround

Drop `structuredOutput`, use `maxSteps: 1`, ask the model to return JSON in a code block, and parse from `result.text` with Zod validation.

## Environment

- `@mastra/core`: 1.4.0
- `@mastra/memory`: 1.3.0
- `@ai-sdk/anthropic`: latest
- Node.js 22+
