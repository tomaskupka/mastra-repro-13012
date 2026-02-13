import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

// Simple tool that simulates saving a note (triggers tool-call flow in generate)
export const saveNoteTool = createTool({
  id: 'save-note',
  description: 'Save a note to memory for later reference',
  inputSchema: z.object({
    content: z.string().describe('The note content to save'),
  }),
  outputSchema: z.object({
    saved: z.boolean(),
  }),
  execute: async (inputData) => {
    console.log('[save-note] Tool called with:', inputData.content.slice(0, 100));
    return { saved: true };
  },
});
