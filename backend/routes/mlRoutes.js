import { Router } from 'express';
import { mlClassifyRequestSchema } from '../schemas/mlSchemas.js';
import { validateBody } from '../middleware/validateRequest.js';
import { handleClassifyRequirement } from '../controllers/mlController.js';

const router = Router();

router.post('/classify', validateBody(mlClassifyRequestSchema), handleClassifyRequirement);

export default router;
