# Reproduction: `structuredOutput` + `generate()` with Memory

**Issue**: https://github.com/mastra-ai/mastra/issues/13012

## Setup

- Agent with `Memory` (`workingMemory` enabled) — injects `updateWorkingMemory` tool automatically
- `agent.generate()` called with `structuredOutput` option
- **No custom tools** — only the framework-injected `updateWorkingMemory`
- Model: `claude-sonnet-4-5-20250929`

**Critical**: Requires `@ai-sdk/anthropic@3.0.9` (pinned). Newer versions use Anthropic's native `output_format` which bypasses the tool-call code path entirely and doesn't trigger the bug.

## The Bugs

When `structuredOutput` is used with an agent that has tools (including framework-injected `updateWorkingMemory`), Mastra simulates structured output via a tool call. The model calls this tool in step 1, which captures the valid structured JSON. However:

### Bug 1: `result.object` is `undefined` with `maxSteps: 1`

The model correctly calls the structuredOutput tool in step 1 (`finishReason: 'tool-calls'`, valid JSON in tool call args), but `result.object` is `undefined`. The framework doesn't extract the structured data from the completed tool call when no further steps are allowed.

**100% reproducible.**

### Bug 2: Unnecessary second API roundtrip

With `maxSteps: 2` (or the default), step 1 captures the structured output. Then Mastra sends the tool results back to the model for step 2, which generates unnecessary text output. The structured data was already captured — step 2 is pure waste.

**100% reproducible.**

### Bug 3: Step 2 generates up to 64K tokens (silent billing)

Step 2 doesn't just generate a small amount of text — Anthropic API logs show the model generates **up to 64,000 output tokens** on step 2. The framework only surfaces ~3K characters to the caller, but Anthropic bills for all tokens generated server-side.

With complex prompts (long agent instructions + populated working memory + analytical input data), this means:
- **64K output tokens billed** on the unnecessary step 2
- The caller sees ~3K chars in `result.text` — the rest is silently discarded
- Occasionally the full generation streams through, causing 10+ minute hangs

**Anthropic API log evidence** (stress test run):

```
Step 1: 8,441 input / 727 output    — structuredOutput tool call (useful work)
Step 2: 8,655 input / 64,000 output — runaway generation (wasted tokens)
```

The script reports `textLength=2826` for step 2, but Anthropic logged 64K output tokens for that request. The model generates far more than what the framework captures.

**Note**: The 64K runaway doesn't occur on every run — sometimes it takes 2-3 attempts to trigger. When it doesn't trigger, step 2 still generates unnecessary output (~3K chars) but at normal token counts. Delete `mastra.db` between runs for a clean state.

## Reproduce

```bash
git clone https://github.com/tomaskupka/mastra-repro-13012.git
cd mastra-repro-13012
npm install
cp .env.example .env   # add ANTHROPIC_API_KEY
```

### Bug 1 + Bug 2 (simple prompt, fast)

```bash
npx tsx src/repro.ts
```

```
TEST: maxSteps:1 — result.object is undefined (maxSteps: 1)
  [step] finishReason=tool-calls, toolCalls=1, textLength=0, elapsed=2983ms
  result.object is: UNDEFINED <- BUG

TEST: maxSteps:2 — unnecessary second API roundtrip (maxSteps: 2)
  [step] finishReason=tool-calls, toolCalls=1, textLength=0, elapsed=3453ms
  [step] finishReason=stop, toolCalls=0, textLength=1432, elapsed=11280ms
  result.object is: defined
```

### Bug 3 (stress test — check Anthropic API logs)

```bash
npx tsx src/repro.ts --stress
```

This populates working memory with 3 warmup calls (simulating prior agent usage), then runs `generate()` with `structuredOutput` + a complex analytical prompt. The script will complete in ~45-60s, but check your [Anthropic API logs](https://console.anthropic.com/logs) — the last request (step 2) will show ~64K output tokens billed.

Occasionally step 2 streams the full generation through instead of truncating, causing 10+ minute hangs and 791s+ latency on the API request.

## Workflow

The repo also includes a workflow step (`src/mastra/workflows/review-workflow.ts`) that calls `agent.generate()` with `structuredOutput` inside a step — matching the original pattern where this was discovered. Test via Mastra Studio: `npm run dev`.

## Expected Behavior

1. `result.object` should be populated from the tool call args when the structuredOutput tool call completes in step 1. No second LLM call should be needed.
2. If step 2 must happen (e.g. to process tool results), it should not trigger unconstrained text generation — the structured data is already captured.
3. The model should never generate 64K tokens on an unnecessary follow-up step.

## Workaround

Drop `structuredOutput`, use `maxSteps: 1`, ask the model to return JSON in a code block, and parse from `result.text` with Zod validation.

## Environment

- `@mastra/core`: 1.3.0
- `@mastra/memory`: 1.2.0
- `@ai-sdk/anthropic`: 3.0.9 (critical — newer versions use native `output_format`, different code path)
- `ai`: 5.0.116
- `zod`: 3.25.76
- Node.js 22+

## Anthropic API Logs

| Test 1 | Test 2 |
| --- | --- |
| <img width="1264" height="675" alt="Screenshot 2026-02-13 at 13 01 38" src="https://github.com/user-attachments/assets/8ff13f5f-cf30-4db0-a2f6-b7d72c58cd80" /> | <img width="1269" height="680" alt="Screenshot 2026-02-13 at 13 02 27" src="https://github.com/user-attachments/assets/4e9eb2c4-90af-4647-a4dd-48a19809f6d1" /> |


