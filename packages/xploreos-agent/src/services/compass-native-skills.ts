/**
 * XploreOS Native Grok Bot Skill Builder & Syncer (`gbot skills add` / `gbot skills remove`).
 *
 * Compiles the enabled `xploreos-compass` Markdown modules into 1–3 cleanly scoped,
 * YAML-frontmattered `SKILL.md` files and installs/updates them into Grok Bot's native
 * shared skill library. Every skill description is strictly scoped to `[XploreOS Compass ...]`
 * requests so personal/work bots on the same Grok Bot account ignore them cleanly.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CompassAiConfig, GrokbotSkill, SkillPackManifest } from '@xploreos/shared';

export const NATIVE_COMPASS_SKILL_PREFIX = 'xploreos-compass-';
export const NATIVE_TUTOR_SKILL_NAME = 'xploreos-compass-tutor';
export const NATIVE_VISUALS_SKILL_NAME = 'xploreos-compass-visuals';
export const NATIVE_PARENT_OPS_SKILL_NAME = 'xploreos-compass-parent-ops';

export interface CompiledNativeSkillFile {
  name: string;
  description: string;
  markdown: string;
}

export interface NativeSkillSyncResult {
  synced: GrokbotSkill[];
  removed: string[];
  errors: string[];
}

function yamlQuote(value: string): string {
  return `"${String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim()}"`;
}

function buildSkillDocument(name: string, description: string, sections: string[]): string {
  const body = sections
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n---\n\n');
  return [
    '---',
    `name: ${name}`,
    `description: ${yamlQuote(description)}`,
    '---',
    '',
    body,
    '',
  ].join('\n');
}

/**
 * Compiles enabled Compass modules into concise, XploreOS-scoped native `SKILL.md` bundles:
 *  1. `xploreos-compass-tutor`      — Core safety rails, Socratic pedagogy, canvas/desk/PDF/edu modules + family rules
 *  2. `xploreos-compass-visuals`    — Visual diagram & on-demand PDF authoring spec (when module 08 enabled)
 *  3. `xploreos-compass-parent-ops` — Parent scheduling/store co-pilot (when module 05 enabled)
 */
export function buildNativeCompassSkillFiles(
  config: CompassAiConfig,
  manifest: SkillPackManifest,
  skillPackDir?: string
): CompiledNativeSkillFile[] {
  const enabledSet = new Set(config.enabledSkillModules);
  const files: CompiledNativeSkillFile[] = [];

  // 1. Core Kid Tutor Skill (`xploreos-compass-tutor`)
  const tutorSections: string[] = [
    `# XploreOS ${config.displayAlias} Kid Tutor (${manifest.id}@${manifest.version})`,
    '> **Scope Guard:** Activate ONLY when the user prompt begins with `[XploreOS` and targets `Plane: mcp:kid_tutor` (or `[XploreOS ... Kid-Safe Guide]`). Ignore completely for non-XploreOS personal or work chats.',
  ];

  for (const mod of manifest.modules) {
    if (!enabledSet.has(mod.id)) continue;
    if (mod.id === '05-parent-ops-and-scheduling' || mod.id === '08-visual-explanations-and-pdfs') continue;
    if (mod.markdown?.trim()) {
      tutorSections.push(mod.markdown.trim());
    }
  }

  // Include supplementary `06-fillable-pdf-tutor.md` when present on disk
  if (skillPackDir) {
    const pdfTutorPath = path.join(skillPackDir, '06-fillable-pdf-tutor.md');
    if (existsSync(pdfTutorPath)) {
      const md = readFileSync(pdfTutorPath, 'utf8').trim();
      if (md) tutorSections.push(md);
    }
  }

  if (config.customFamilyRules.length > 0) {
    tutorSections.push(
      `## Custom Family Rules\n${config.customFamilyRules.map((r) => `- ${r}`).join('\n')}`
    );
  }

  files.push({
    name: NATIVE_TUTOR_SKILL_NAME,
    description:
      'Use ONLY when responding to an XploreOS Compass kid-tutor prompt (prefixed with [XploreOS ...]). Enforces kid safety rails, warm teacher coaching (clear answers + brief how/why + deeper follow-ups), age-tier voice, and creative desk guidance; ignore for non-XploreOS chats.',
    markdown: buildSkillDocument(
      NATIVE_TUTOR_SKILL_NAME,
      'Use ONLY when responding to an XploreOS Compass kid-tutor prompt (prefixed with [XploreOS ...]). Enforces kid safety rails, warm teacher coaching (clear answers + brief how/why + deeper follow-ups), age-tier voice, and creative desk guidance; ignore for non-XploreOS chats.',
      tutorSections
    ),
  });

  // 2. Visual Diagrams, Drawings & On-Demand PDFs (`xploreos-compass-visuals`)
  const visualMod = manifest.modules.find((m) => m.id === '08-visual-explanations-and-pdfs');
  if (visualMod && enabledSet.has(visualMod.id) && visualMod.markdown?.trim()) {
    const desc =
      'Use ONLY when responding to an [XploreOS ...] Compass prompt asking to show math, spelling, drawings, diagrams, coloring pages, or printable/fillable PDFs. Outputs structured xplore-visual and xplore-pdf blocks with clear visual teaching; ignore for non-XploreOS chats.';
    files.push({
      name: NATIVE_VISUALS_SKILL_NAME,
      description: desc,
      markdown: buildSkillDocument(NATIVE_VISUALS_SKILL_NAME, desc, [
        '> **Scope Guard:** Activate ONLY on XploreOS Compass prompts (`[XploreOS ...]`). Do not emit `xplore-visual` or `xplore-pdf` blocks in unrelated non-XploreOS chats.',
        visualMod.markdown.trim(),
      ]),
    });
  }

  // 3. Parent Operations & Curriculum Scheduling (`xploreos-compass-parent-ops`)
  const parentMod = manifest.modules.find((m) => m.id === '05-parent-ops-and-scheduling');
  if (parentMod && enabledSet.has(parentMod.id) && parentMod.markdown?.trim()) {
    const desc =
      'Use ONLY when responding to an [XploreOS ... Plane: mcp:parent_store] parent scheduling or curriculum command. Stages ScheduleMutationDiff previews for explicit Apply confirmation; ignore for kid prompts and non-XploreOS chats.';
    files.push({
      name: NATIVE_PARENT_OPS_SKILL_NAME,
      description: desc,
      markdown: buildSkillDocument(NATIVE_PARENT_OPS_SKILL_NAME, desc, [
        '> **Scope Guard:** Activate ONLY on XploreOS Parent Gateway prompts (`Plane: mcp:parent_store`). NEVER activate on kid prompts.',
        parentMod.markdown.trim(),
      ]),
    });
  }

  return files;
}

export function writeNativeCompassSkillFiles(
  nativeSkillsDir: string,
  skills: CompiledNativeSkillFile[]
): Array<{ skill: CompiledNativeSkillFile; filePath: string; dirPath: string }> {
  mkdirSync(nativeSkillsDir, { recursive: true, mode: 0o700 });
  const written: Array<{ skill: CompiledNativeSkillFile; filePath: string; dirPath: string }> = [];

  for (const skill of skills) {
    const dirPath = path.join(nativeSkillsDir, skill.name);
    mkdirSync(dirPath, { recursive: true, mode: 0o700 });
    const filePath = path.join(dirPath, 'SKILL.md');
    writeFileSync(filePath, skill.markdown, { encoding: 'utf8', mode: 0o600 });
    if (process.platform !== 'win32') {
      try {
        chmodSync(filePath, 0o600);
      } catch {
        // ignore
      }
    }
    written.push({ skill, filePath, dirPath });
  }

  return written;
}

export interface NativeSkillSyncOps {
  nativeSkillsDir: string;
  skills: CompiledNativeSkillFile[];
  listSkills: () => Promise<GrokbotSkill[]>;
  addSkill: (skillPath: string) => Promise<GrokbotSkill>;
  removeSkill: (skillRef: string) => Promise<GrokbotSkill>;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
}

/**
 * Idempotently installs/updates XploreOS Compass `SKILL.md` files into Grok Bot's native
 * skill library and removes any disabled/stale `xploreos-compass-*` workflow skills.
 */
export async function syncNativeCompassSkills(ops: NativeSkillSyncOps): Promise<NativeSkillSyncResult> {
  const written = writeNativeCompassSkillFiles(ops.nativeSkillsDir, ops.skills);
  const synced: GrokbotSkill[] = [];
  const removed: string[] = [];
  const errors: string[] = [];

  let existing: GrokbotSkill[] = [];
  try {
    existing = await ops.listSkills();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`listSkills: ${msg}`);
  }

  const managedExisting = existing.filter(
    (s) =>
      s.source === 'workflow' &&
      (s.name.toLowerCase().startsWith(NATIVE_COMPASS_SKILL_PREFIX) ||
        s.id.toLowerCase().startsWith(NATIVE_COMPASS_SKILL_PREFIX))
  );

  // Remove old versions of managed XploreOS skills first so re-imports stay duplicate-free
  for (const old of managedExisting) {
    try {
      await ops.removeSkill(old.id);
      removed.push(old.name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`removeSkill(${old.name}): ${msg}`);
    }
  }

  for (const item of written) {
    try {
      const added = await ops.addSkill(item.filePath);
      synced.push(added);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`addSkill(${item.skill.name}): ${msg}`);
    }
  }

  if (synced.length > 0) {
    ops.recordLog?.(
      'compass-skill-pack',
      'info',
      `Installed ${synced.length} native Grok Bot SKILL.md files: ${synced.map((s) => s.name).join(', ')}`
    );
  } else if (errors.length > 0) {
    ops.recordLog?.('compass-skill-pack', 'warn', `Native skill sync skipped/partial: ${errors[0]}`);
  }

  return { synced, removed, errors };
}

export async function removeNativeCompassSkills(ops: {
  keepNames?: Set<string>;
  listSkills: () => Promise<GrokbotSkill[]>;
  removeSkill: (skillRef: string) => Promise<GrokbotSkill>;
}): Promise<string[]> {
  const removed: string[] = [];
  try {
    const existing = await ops.listSkills();
    for (const s of existing) {
      if (s.source !== 'workflow') continue;
      if (!s.name.toLowerCase().startsWith(NATIVE_COMPASS_SKILL_PREFIX)) continue;
      if (ops.keepNames?.has(s.name)) continue;
      await ops.removeSkill(s.id).catch(() => {});
      removed.push(s.name);
    }
  } catch {
    // Non-fatal on restore
  }
  return removed;
}
