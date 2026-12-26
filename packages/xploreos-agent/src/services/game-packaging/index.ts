export { CONSOLE_META, type PackageSynthesisHints } from './types.js';
export {
  BUILTIN_GAME_PACKAGES,
  attachPackageSpec,
  detectMediaType,
  synthesizeGamePackage,
} from './manifest-parser.js';
export { computeAllGameProgress, computeGameProgress, GameSaveSlotStore } from './cover-sanitizer.js';
