import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import {
  extractCompassDirectives,
  materializeCompassArtifacts,
  parseSpokenOrDigitArithmetic,
  sanitizeCompassSvg,
  splitWordIntoSyllables,
  stripCompassArtifactBlocks,
} from './compass-visuals/index.js';
import { ChrootedDeskFs } from './desk-fs.js';
import { ensureCurriculumSchema } from './curriculum-store.js';
import { ensureEducationCenterSchema } from './education-catalog.js';
import { ensureHomeschoolSchema } from './homeschool.js';
import { ensureLearningSchema } from './learning-store.js';
import { WorksheetStoreService, ensureWorksheetSchema } from './worksheet-store.js';
import { GrokbotSkillInjector, VISUAL_PDF_SKILL_MODULE_ID } from './grokbot-skill-injector.js';

test('parseSpokenOrDigitArithmetic handles spoken numbers ("nine plus eight") and digits', () => {
  assert.deepEqual(parseSpokenOrDigitArithmetic('Show me how to add nine plus eight.'), { a: 9, b: 8, op: '+' });
  assert.deepEqual(parseSpokenOrDigitArithmetic('Help with 9 + 8'), { a: 9, b: 8, op: '+' });
  assert.deepEqual(parseSpokenOrDigitArithmetic('What is twenty-seven plus fifteen?'), { a: 27, b: 15, op: '+' });
  assert.deepEqual(parseSpokenOrDigitArithmetic('How do I do 15 minus 7?'), { a: 15, b: 7, op: '-' });
});

test('splitWordIntoSyllables splits arachnids and common multi-syllable words cleanly', () => {
  assert.deepEqual(splitWordIntoSyllables('arachnids'), ['a', 'rach', 'nids']);
  assert.deepEqual(splitWordIntoSyllables('dinosaur'), ['di', 'no', 'saur']);
  assert.deepEqual(splitWordIntoSyllables('explorer'), ['ex', 'plor', 'er']);
});

test('buildContextualTutorReplies returns math, spelling, and drawing follow-up chips instead of generic welcome chips', async () => {
  const { buildContextualTutorReplies } = await import('./compass-visuals/index.js');
  const mathChips = buildContextualTutorReplies('Show me how to add nine plus eight.', 'Use make-ten!', [
    { type: 'image', kind: 'diagram', filename: 'ten.webp', localUrl: '/media/grokbot/a.webp' },
  ]);
  assert.equal(mathChips.length, 3);
  assert.match(mathChips[0], /number line/i);
  assert.match(mathChips[2], /practice worksheet PDF/i);

  const subChips = buildContextualTutorReplies('Show me 15 - 7 on a number line', 'Hop back to 10!', [
    { type: 'image', kind: 'diagram', filename: 'nl.webp', localUrl: '/media/grokbot/b.webp' },
  ]);
  assert.match(subChips[0], /ten-frames/i);

  const spellChips = buildContextualTutorReplies('How do I spell arachnids?', 'a-rach-nids', []);
  assert.match(spellChips[0], /arachnids/i);

  const artChips = buildContextualTutorReplies('Draw me a rocket!', 'Here is your rocket!', [
    { type: 'pdf', kind: 'coloring_pdf', filename: 'rocket.pdf', localUrl: '/x.pdf' },
  ]);
  assert.match(artChips[0], /story/i);
});

test('stripCompassArtifactBlocks strips both complete and streaming partial blocks', () => {
  const full = 'Look at the ten-frames!\n```xplore-visual\n{"kind":"ten_frame_pair","firstCount":9,"secondCount":8}\n```\nHow many are left?';
  assert.equal(stripCompassArtifactBlocks(full), 'Look at the ten-frames!\n\nHow many are left?');

  const partial = 'Let me draw that for you!\n```xplore-visual\n{"kind":"custom_svg","svgMarkup":"<svg>';
  assert.equal(stripCompassArtifactBlocks(partial), 'Let me draw that for you!');
});

test('sanitizeCompassSvg strips scripts, handlers, and external links while keeping safe vector shapes', () => {
  const dirty =
    '<svg viewBox="0 0 100 100"><script>alert(1)</script><rect x="5" y="5" width="90" height="90" fill="#FAF7F0" onclick="evil()"/><a href="https://evil.example"><circle cx="50" cy="50" r="20" fill="#1D4ED8"/></a></svg>';
  const clean = sanitizeCompassSvg(dirty);
  assert.ok(!/<script/i.test(clean));
  assert.ok(!/onclick=/i.test(clean));
  assert.ok(!/evil\.example/i.test(clean));
  assert.ok(!/<a\b/i.test(clean));
  assert.ok(/<rect\b/i.test(clean));
});

test('materializeCompassArtifacts auto-generates Socratic ten-frame for "Show me how to add nine plus eight." and saves to Desk/My Art', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-visuals-98-'));
  const mediaDir = path.join(tmpDir, 'media');
  const deskFs = new ChrootedDeskFs(path.join(tmpDir, 'desk'), path.join(tmpDir, 'backups'), path.join(tmpDir, 'profiles'));

  try {
    const res = await materializeCompassArtifacts(
      {
        profileId: 'child-explorer',
        userText: 'Show me how to add nine plus eight.',
        rawBotText: 'Let us use the make-ten trick! How many dots fill the first ten-frame?',
      },
      { mediaDir, deskFs }
    );

    assert.equal(res.attachments.length, 1);
    const att = res.attachments[0];
    assert.equal(att.type, 'image');
    assert.equal(att.kind, 'diagram');
    assert.match(att.caption ?? '', /9 \+ 8/);
    assert.ok(!/\b17\b/.test(att.caption ?? ''), 'diagram caption must never spoil 17');
    assert.ok(att.deskPath?.startsWith('My Art/Compass/'), `expected auto-save in My Art/Compass, got ${att.deskPath}`);

    const webpPath = path.join(mediaDir, path.basename(att.localUrl));
    assert.equal(fs.existsSync(webpPath), true);
    assert.ok(fs.statSync(webpPath).size > 500);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('materializeCompassArtifacts handles explicit custom_svg + guide_pdf + fillable practice_pdf', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-visuals-pdf-'));
  const mediaDir = path.join(tmpDir, 'media');
  const deskFs = new ChrootedDeskFs(path.join(tmpDir, 'desk'), path.join(tmpDir, 'backups'), path.join(tmpDir, 'profiles'));
  const sqlite = new Database(':memory:');
  ensureLearningSchema(sqlite);
  ensureHomeschoolSchema(sqlite);
  ensureCurriculumSchema(sqlite);
  ensureWorksheetSchema(sqlite);
  ensureEducationCenterSchema(sqlite);

  const worksheetService = new WorksheetStoreService({
    sqlite,
    worksheetsRootDir: path.join(tmpDir, 'worksheets'),
    deskFs,
    broadcastShellEvent: () => {},
  });

  try {
    // 1. Explicit custom_svg + guide_pdf from LLM
    const botReplyWithBlocks = [
      'Here is a rocket drawing and printable guide!',
      '```xplore-visual',
      JSON.stringify({
        kind: 'custom_svg',
        title: 'Star Hopper Rocket',
        style: 'coloring',
        svgMarkup: '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="60" fill="#FFFFFF" stroke="#111111" stroke-width="4"/></svg>',
      }),
      '```',
      '```xplore-pdf',
      JSON.stringify({
        kind: 'guide_pdf',
        title: 'Make-10 Study Guide',
        steps: ['Start with 9 blue dots.', 'Move 1 red dot to fill 10.', 'Count how many red dots are left!'],
        visual: { kind: 'ten_frame_pair', firstCount: 9, secondCount: 8 },
      }),
      '```',
    ].join('\n');

    const parsed = extractCompassDirectives(botReplyWithBlocks);
    assert.equal(parsed.cleanText, 'Here is a rocket drawing and printable guide!');
    assert.equal(parsed.visuals.length, 1);
    assert.equal(parsed.pdfs.length, 1);

    const guideRes = await materializeCompassArtifacts(
      {
        profileId: 'child-explorer',
        userText: 'Draw a rocket and make a PDF guide',
        rawBotText: botReplyWithBlocks,
      },
      { mediaDir, deskFs, sqlite, worksheetService, getChildFirstName: () => 'Maximilian' }
    );

    assert.equal(guideRes.attachments.length, 2);
    const imgAtt = guideRes.attachments.find((a) => a.type === 'image')!;
    const pdfAtt = guideRes.attachments.find((a) => a.type === 'pdf')!;
    assert.equal(imgAtt.kind, 'illustration');
    assert.equal(pdfAtt.kind, 'guide_pdf');
    assert.ok(pdfAtt.previewUrl?.startsWith('/media/grokbot/'));
    assert.ok(pdfAtt.deskPath?.startsWith('School/Compass Guides/'));
    const savedPdfBytes = fs.readFileSync(
      path.join(deskFs.getProfileDeskRoot('child-explorer'), pdfAtt.deskPath!)
    );
    assert.equal(savedPdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');

    // 2. Fillable practice worksheet PDF on demand
    const practiceRes = await materializeCompassArtifacts(
      {
        profileId: 'child-explorer',
        userText: 'Make me a practice worksheet for 9 + 8!',
        rawBotText: 'Here is a fresh Make-10 practice sheet you can fill out in XplorePreview!',
      },
      { mediaDir, deskFs, sqlite, worksheetService, getChildFirstName: () => 'Maximilian' }
    );

    const practicePdf = practiceRes.attachments.find((a) => a.type === 'pdf' && a.kind === 'practice_pdf');
    assert.ok(practicePdf, 'expected fillable practice_pdf attachment');
    assert.ok(practicePdf.worksheetId, 'expected real worksheetId for XplorePreview');
    assert.ok(practicePdf.previewUrl?.startsWith('/media/grokbot/'));
    assert.ok(practicePdf.deskPath?.startsWith('School/Practice/'));
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GrokbotSkillInjector loads 08-visual-explanations-and-pdfs and injects visual/PDF guidance into kid runtime envelope', () => {
  const sqlite = new Database(':memory:');
  try {
    const injector = new GrokbotSkillInjector({ sqlite });
    const manifest = injector.loadManifest(true);
    const visMod = manifest.modules.find((m) => m.id === VISUAL_PDF_SKILL_MODULE_ID);
    assert.ok(visMod, 'expected 08-visual-explanations-and-pdfs in manifest');
    assert.equal(visMod.enabled, true);
    assert.match(visMod.markdown ?? '', /xplore-visual/);
    assert.match(visMod.markdown ?? '', /xplore-pdf/);

    const env = injector.buildRuntimeEnvelope({
      plane: 'mcp:kid_tutor',
      ageTheme: 'explorers',
      childFirstName: 'Maximilian',
      userText: 'Show me how to add nine plus eight.',
    });
    assert.match(env, /08-visual-explanations-and-pdfs/);
    assert.match(env, /xplore-visual/);
    assert.match(env, /ten_frame_pair/);
  } finally {
    sqlite.close();
  }
});

test('provisionBot, updateSkillPack, and restoreOriginalBot install, update, and clean up native SKILL.md files in Grok Bot library', async () => {
  const { drizzle } = await import('drizzle-orm/better-sqlite3');
  const schema = await import('../db/schema.js');
  const { GrokbotBridgeService } = await import('./grokbot-bridge.js');
  const {
    NATIVE_TUTOR_SKILL_NAME,
    NATIVE_VISUALS_SKILL_NAME,
    NATIVE_PARENT_OPS_SKILL_NAME,
  } = await import('./compass-native-skills.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xplore-native-skills-'));
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE grokbot_config (
      id TEXT PRIMARY KEY DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'mock',
      allowed_agent_id TEXT NOT NULL DEFAULT 'bot-sparky-tutor',
      display_name TEXT NOT NULL DEFAULT 'Compass',
      avatar_url TEXT NOT NULL DEFAULT '/assets/avatar-grokbot-pal.jpg',
      economy_tier TEXT NOT NULL DEFAULT 'learn',
      max_messages_per_hour INTEGER NOT NULL DEFAULT 20,
      earn_coins_per_quest INTEGER NOT NULL DEFAULT 5,
      api_base TEXT NOT NULL DEFAULT 'https://api2.cursor.sh',
      access_token TEXT NOT NULL DEFAULT '',
      refresh_token TEXT NOT NULL DEFAULT '',
      cloud_hardening_json TEXT NOT NULL DEFAULT '{"noVaultPayments":false,"noPersonalConnectors":false,"noLocalExec":false,"kidSafePrompt":false}',
      last_error TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE grokbot_messages (
      id TEXT PRIMARY KEY,
      remote_entry_id TEXT,
      role TEXT NOT NULL,
      text_sanitized TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      suggested_replies_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'complete',
      coins_awarded INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL DEFAULT 'child-explorer'
    );
  `);
  const db = drizzle(sqlite, { schema });

  try {
    const bridge = new GrokbotBridgeService({
      db,
      mediaDir: path.join(tmpDir, 'media'),
      envFilePath: path.join(tmpDir, 'grokbot.env'),
      getPolicies: () => ({
        bedtimeStart: '23:59',
        bedtimeEnd: '00:00',
        maxVolumePercent: 75,
        dailyScreenLimitMinutes: 90,
        freeExploreMode: false,
        bedtimeOverrideUntilMs: 0,
        dictationHotkey: 'right_cmd',
        dictationMode: 'both',
        macKeyboardMode: true,
      }),
      getPiggyBankBalance: () => 25,
      addLedgerEntry: () => 25,
      broadcastShellEvent: () => {},
    });
    await bridge.init();

    const injector = new GrokbotSkillInjector({
      sqlite,
      grokbotBridge: bridge,
      backupDir: path.join(tmpDir, 'backups'),
    });

    // 1. Provision reuse installs all 3 scoped native SKILL.md files into Grok Bot library
    const provisioned = await injector.provisionBot({
      mode: 'reuse',
      existingBotId: 'bot-hoot-stories',
      backupOriginal: true,
    });
    assert.deepEqual(provisioned.nativeSkillsSynced, [
      NATIVE_TUTOR_SKILL_NAME,
      NATIVE_VISUALS_SKILL_NAME,
      NATIVE_PARENT_OPS_SKILL_NAME,
    ]);

    const afterProvision = (await bridge.listRemoteSkills()).skills;
    assert.ok(afterProvision.some((s) => s.name === NATIVE_TUTOR_SKILL_NAME));
    assert.ok(afterProvision.some((s) => s.name === NATIVE_VISUALS_SKILL_NAME));
    assert.ok(afterProvision.some((s) => s.name === NATIVE_PARENT_OPS_SKILL_NAME));

    // Verify real YAML frontmatter SKILL.md was written to workspace
    const visualsSkillMd = path.join(
      tmpDir,
      'backups',
      'injected-workspaces',
      'bot-hoot-stories',
      'native-skills',
      NATIVE_VISUALS_SKILL_NAME,
      'SKILL.md'
    );
    const mdText = fs.readFileSync(visualsSkillMd, 'utf8');
    assert.match(mdText, /^---\nname: xploreos-compass-visuals\ndescription:/);
    assert.match(mdText, /xplore-visual/);

    // 2. Disabling module 08 & 05 removes visuals & parent-ops skills cleanly without duplicating tutor
    const updated = await injector.updateSkillPack({
      enabledSkillModules: ['00-core-identity-and-rails', '01-socratic-pedagogy'],
    });
    assert.deepEqual(updated.nativeSkillsSynced, [NATIVE_TUTOR_SKILL_NAME]);
    const afterUpdate = (await bridge.listRemoteSkills()).skills;
    assert.equal(afterUpdate.filter((s) => s.name === NATIVE_TUTOR_SKILL_NAME).length, 1);
    assert.equal(afterUpdate.some((s) => s.name === NATIVE_VISUALS_SKILL_NAME), false);
    assert.equal(afterUpdate.some((s) => s.name === NATIVE_PARENT_OPS_SKILL_NAME), false);

    // 3. Restoring original bot removes XploreOS-installed skills while preserving original mock skills
    await injector.restoreOriginalBot('bot-hoot-stories');
    const afterRestore = (await bridge.listRemoteSkills()).skills;
    assert.equal(afterRestore.some((s) => s.name.startsWith('xploreos-compass-')), false);
    assert.ok(afterRestore.some((s) => s.name === 'kid-safe-tutor'));
  } finally {
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
