import { classifyRequirementText } from '../services/mlClassifierService.js';

/**
 * POST /api/ml/classify
 * Independent two-stage ML requirement classifier endpoint.
 */
export async function handleClassifyRequirement(req, res, next) {
  try {
    const { text } = req.validatedBody;
    const classification = await classifyRequirementText(text);

    return res.status(200).json({
      success: true,
      data: classification,
    });
  } catch (error) {
    return next(error);
  }
}
