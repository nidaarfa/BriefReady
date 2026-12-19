import { z } from 'zod';

/**
 * Incoming request validation for POST /api/ml/classify.
 * Accepts either `text` (preferred) or `requirementText`.
 */
export const mlClassifyRequestSchema = z.preprocess(
  (val) => {
    if (
      val &&
      typeof val === 'object' &&
      val.text === undefined &&
      val.requirementText !== undefined
    ) {
      return { ...val, text: val.requirementText };
    }
    return val;
  },
  z.object({
    text: z
      .string({ required_error: 'Please enter requirement text to classify.' })
      .trim()
      .min(5, 'Please enter at least 5 characters of requirement text.')
      .max(4000, 'Please keep requirement text under 4,000 characters.'),
  })
);
