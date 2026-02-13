# Reproduction: `structuredOutput` + `generate()` causes runaway token generation

**Issue**: https://github.com/mastra-ai/mastra/issues/13012

## The Bugs

### Bug 1: `maxSteps: 1` — `result.object` is `undefined`

When using `agent.generate()` with `structuredOutput` and `maxSteps: 1`, the model correctly calls the structured output tool in step 1 (valid JSON in tool call args), but `result.object` is `undefined`. The framework doesn't extract the structured data from the completed tool call.

### Bug 2: `maxSteps: 2` (or default 5) — step 2 generates 10K+ garbage tokens

Step 1 completes correctly (~35s, ~1.5K output tokens, `finishReason: 'tool-calls'`). Then Mastra sends the tool results back to the model for step 2. Instead of a brief acknowledgment, the model generates **10K-13K+ output tokens** of garbage, stuffing thousands of random keywords into JSON fields. This takes 3-5 minutes and often causes client disconnects.

### Bug 3: `maxSteps: 2` + `maxOutputTokens: 2048` — truncated JSON validation error

Capping output tokens on step 2 truncates the response mid-JSON, causing `STRUCEMA_VALIDATION_FAILED` because required fields are missing.

## Environment

- `@mastra/core`: 1.4.0
- `@ai-sdk/anthropic`: latest
- Model: `claude-sonnet-4-5-20250929`
- Agent has one tool (`save-note`)
- Node.js 22+

## Reproduce

```bash
# 1. Clone and install
git clone <this-repo>
cd mastra-repro-13012
npm install

# 2. Set API key
cp .env.example .env
# Edit .env with your ANTHROPIC_API_KEY

# 3. Run reproduction (Bug 1: maxSteps:1 — result.object undefined)
npx tsx src/repro.ts
```

To also reproduce Bug 2 (runaway tokens), uncomment the second test case in `src/repro.ts`. **Warning**: this will generate ~15K output tokens (~$0.20) and take 3-5 minutes.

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
