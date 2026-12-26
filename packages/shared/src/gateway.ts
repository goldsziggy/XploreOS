import { z } from 'zod';
import { GATEWAY_CANONICAL_TILE_KEYS } from './constants/gateway.js';

export * from './constants/gateway.js';

export const GatewayCanonicalTileKeySchema = z.enum(GATEWAY_CANONICAL_TILE_KEYS);
export const AddGameWizardStepSchema = z.union([z.literal(1), z.literal(2)]);
export const WorksheetLabStepSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const WorksheetLabCreationDoorSchema = z.enum(['generate', 'snap_upload']);
