import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractWeekNumbers,
  getJumpSuggestions,
  parseGatewayCommand,
  type CommandContext,
} from './command-parser';

const BASE_CONTEXT: CommandContext = {
  activeChildId: 'child-leo',
  activeChildName: 'Leo',
  children: [
    {
      id: 'child-leo',
      displayName: 'Leo',
      balance: 45,
      dailyLimitMinutes: 90,
      screenTime: { remainingMinutes: 40, extensionMinutes: 0 },
    },
    {
      id: 'child-maya',
      displayName: 'Maya',
      balance: 80,
      dailyLimitMinutes: 60,
      screenTime: { remainingMinutes: 25, extensionMinutes: 15 },
    },
  ],
  balance: 45,
  freeExploreMode: false,
  thermalProfile: 'balanced',
  compassEnabled: true,
  volumePercent: 65,
  muted: false,
  dailyExtensionMinutes: 0,
};

describe('command-parser natural-language diffs & jump suggestions', () => {
  it('parses coin grant commands with child matching and before/after diff', () => {
    const res = parseGatewayCommand('Give Leo 15 coins', BASE_CONTEXT);
    assert.ok(res && res.kind === 'mutation');
    assert.equal(res.action.type, 'adjust_coins');
    assert.equal(res.action.delta, 15);
    assert.equal(res.action.profileId, 'child-leo');
    assert.equal(res.diff.before, '45');
    assert.equal(res.diff.after, '60');

    const mayaRes = parseGatewayCommand('Give Maya 20 coins', BASE_CONTEXT);
    assert.ok(mayaRes && mayaRes.kind === 'mutation');
    assert.equal(mayaRes.action.type, 'adjust_coins');
    assert.equal(mayaRes.action.profileId, 'child-maya');
    assert.equal(mayaRes.diff.before, '80');
    assert.equal(mayaRes.diff.after, '100');

    const shorthand = parseGatewayCommand('+20 coins', BASE_CONTEXT);
    assert.ok(shorthand && shorthand.kind === 'mutation');
    assert.equal(shorthand.action.type, 'adjust_coins');
    assert.equal(shorthand.action.delta, 20);
    assert.equal(shorthand.diff.before, '45');
    assert.equal(shorthand.diff.after, '65');
  });

  it('parses Free Explore on/off commands', () => {
    const onRes = parseGatewayCommand('Turn on Free Explore', BASE_CONTEXT);
    assert.ok(onRes && onRes.kind === 'mutation');
    assert.equal(onRes.action.type, 'set_free_explore');
    assert.equal(onRes.action.enabled, true);
    assert.equal(onRes.diff.before, 'OFF');
    assert.equal(onRes.diff.after, 'ON');

    const offRes = parseGatewayCommand('Free Explore off', {
      ...BASE_CONTEXT,
      freeExploreMode: true,
    });
    assert.ok(offRes && offRes.kind === 'mutation');
    assert.equal(offRes.action.type, 'set_free_explore');
    assert.equal(offRes.action.enabled, false);
    assert.equal(offRes.diff.before, 'ON');
    assert.equal(offRes.diff.after, 'OFF');
  });

  it('parses fan / thermal profile commands', () => {
    const quietRes = parseGatewayCommand('Set fan to quiet', BASE_CONTEXT);
    assert.ok(quietRes && quietRes.kind === 'mutation');
    assert.equal(quietRes.action.type, 'set_thermal_profile');
    assert.equal(quietRes.action.profile, 'quiet');
    assert.equal(quietRes.diff.before, 'Balanced');
    assert.equal(quietRes.diff.after, 'Quiet');

    const coolRes = parseGatewayCommand('fan max cool', BASE_CONTEXT);
    assert.ok(coolRes && coolRes.kind === 'mutation');
    assert.equal(coolRes.action.type, 'set_thermal_profile');
    assert.equal(coolRes.action.profile, 'cool');
    assert.equal(coolRes.diff.after, 'Max Cool');
  });

  it('parses Pause / Resume Ask Compass commands (and legacy Sparky phrasing)', () => {
    const pauseRes = parseGatewayCommand('Pause Compass', BASE_CONTEXT);
    assert.ok(pauseRes && pauseRes.kind === 'mutation');
    assert.equal(pauseRes.action.type, 'set_compass_enabled');
    assert.equal(pauseRes.action.enabled, false);
    assert.equal(pauseRes.diff.field, 'Ask Compass');
    assert.equal(pauseRes.diff.before, 'Active');
    assert.equal(pauseRes.diff.after, 'Paused');

    const resumeRes = parseGatewayCommand('Resume Compass', {
      ...BASE_CONTEXT,
      compassEnabled: false,
    });
    assert.ok(resumeRes && resumeRes.kind === 'mutation');
    assert.equal(resumeRes.action.type, 'set_compass_enabled');
    assert.equal(resumeRes.action.enabled, true);
    assert.equal(resumeRes.diff.before, 'Paused');
    assert.equal(resumeRes.diff.after, 'Active');

    // Legacy phrasing still maps cleanly to Ask Compass
    const legacyPause = parseGatewayCommand('Pause Sparky', BASE_CONTEXT);
    assert.ok(legacyPause && legacyPause.kind === 'mutation');
    assert.equal(legacyPause.action.type, 'set_compass_enabled');
    assert.equal(legacyPause.diff.field, 'Ask Compass');
  });

  it('parses screen time extensions and volume commands', () => {
    const add15 = parseGatewayCommand('Add 15 minutes', BASE_CONTEXT);
    assert.ok(add15 && add15.kind === 'mutation');
    assert.equal(add15.action.type, 'extend_screen_time');
    assert.equal(add15.action.kind, 'plus_15');
    assert.equal(add15.diff.before, '+0m');
    assert.equal(add15.diff.after, '+15m');

    const add30 = parseGatewayCommand('+30m screen time', BASE_CONTEXT);
    assert.ok(add30 && add30.kind === 'mutation');
    assert.equal(add30.action.type, 'extend_screen_time');
    assert.equal(add30.action.kind, 'plus_30');
    assert.equal(add30.diff.after, '+30m');

    const vol50 = parseGatewayCommand('Set volume to 50%', BASE_CONTEXT);
    assert.ok(vol50 && vol50.kind === 'mutation');
    assert.equal(vol50.action.type, 'set_volume');
    assert.equal(vol50.action.volumePercent, 50);
    assert.equal(vol50.diff.before, '65%');
    assert.equal(vol50.diff.after, '50%');

    const mute = parseGatewayCommand('Mute audio', BASE_CONTEXT);
    assert.ok(mute && mute.kind === 'mutation');
    assert.equal(mute.action.type, 'set_volume');
    assert.equal(mute.action.muted, true);
    assert.equal(mute.diff.after, 'Muted');
  });

  it('routes Open GrokBot login to Ask Compass safety_skills modal and finds jump suggestions', () => {
    const login = parseGatewayCommand('Open Grokbot login', BASE_CONTEXT);
    assert.ok(login && login.kind === 'navigate');
    assert.equal(login.tileId, 'ask-compass');
    assert.equal(login.tab, 'safety_skills');
    assert.equal(login.openGrokbotAuth, true);

    const suggestions = getJumpSuggestions('tailscale');
    assert.ok(suggestions.some((s) => s.tileId === 'mac-tailscale'));

    const compassSuggestions = getJumpSuggestions('compass');
    assert.ok(compassSuggestions.some((s) => s.tileId === 'ask-compass' && s.tab === 'safety_skills'));

    const skillPackSuggestions = getJumpSuggestions('skill pack');
    assert.ok(skillPackSuggestions.some((s) => s.tileId === 'ask-compass' && s.tab === 'safety_skills'));
  });

  it('stages curriculum & schedule MCP commands (Plane B parent_store)', () => {
    const breakRes = parseGatewayCommand('Make weeks 17 and 18 vacation break', BASE_CONTEXT);
    assert.ok(breakRes && breakRes.kind === 'curriculum');
    assert.equal(breakRes.toolName, 'schedule.set_break');
    assert.deepEqual(breakRes.args.weeks, [17, 18]);
    assert.equal(breakRes.args.isBreakWeek, true);
    assert.equal(breakRes.mcpPreview, 'schedule.set_break(weeks=[17, 18])');
    assert.equal(breakRes.profileId, 'child-leo');

    const rangeRes = parseGatewayCommand('Maya weeks 17-19 off', BASE_CONTEXT);
    assert.ok(rangeRes && rangeRes.kind === 'curriculum');
    assert.deepEqual(rangeRes.args.weeks, [17, 18, 19]);
    assert.equal(rangeRes.profileId, 'child-maya');

    const undoRes = parseGatewayCommand('Remove the break from week 17', BASE_CONTEXT);
    assert.ok(undoRes && undoRes.kind === 'curriculum');
    assert.equal(undoRes.args.isBreakWeek, false);

    const balance = parseGatewayCommand('Balance daily tasks', BASE_CONTEXT);
    assert.ok(balance && balance.kind === 'curriculum');
    assert.equal(balance.toolName, 'schedule.balance_days');
    assert.match(balance.mcpPreview, /^schedule\.balance_days\(/);

    const kit = parseGatewayCommand('Enroll in First Grade Kit', BASE_CONTEXT);
    assert.ok(kit && kit.kind === 'curriculum');
    assert.equal(kit.toolName, 'store.enroll');
    assert.equal(kit.args.kitId, 'kit-first-grade-2026');

    const course = parseGatewayCommand('Enroll Maya in Math-U-See Alpha', BASE_CONTEXT);
    assert.ok(course && course.kind === 'curriculum');
    assert.equal(course.toolName, 'store.enroll');
    assert.equal(course.args.courseQuery, 'Math-U-See Alpha');
    assert.equal(course.profileId, 'child-maya');

    // Existing commands must not be hijacked by the curriculum parser.
    const fan = parseGatewayCommand('Set fan to balanced', BASE_CONTEXT);
    assert.ok(fan && fan.kind === 'mutation');
    assert.equal(fan.action.type, 'set_thermal_profile');

    assert.deepEqual(extractWeekNumbers('weeks 3, 5 and 7 to 8'), [3, 5, 7, 8]);
    assert.deepEqual(extractWeekNumbers('no week numbers here'), []);

    const storeJump = getJumpSuggestions('curriculum store');
    assert.ok(storeJump.some((s) => s.tileId === 'today-school' && s.tab === 'catalog_compass'));
    const pacingJump = getJumpSuggestions('pacing');
    assert.ok(pacingJump.some((s) => s.tileId === 'today-school' && s.tab === 'catalog_compass'));
    const wsJump = getJumpSuggestions('worksheet');
    assert.ok(wsJump.some((s) => s.tileId === 'today-school' && s.tab === 'worksheet_lab'));
  });

  it('parses Education Center curation & Compass rule commands (Mock 36 Right)', () => {
    const unlockSci = parseGatewayCommand(
      'Unlock Grade 2 Science for Leo and tell Compass to add diagram labels',
      BASE_CONTEXT
    );
    assert.ok(unlockSci && unlockSci.kind === 'education_curation');
    assert.equal(unlockSci.profileId, 'child-leo');
    assert.equal(unlockSci.childName, 'Leo');
    assert.equal(unlockSci.toolName, 'education.curate');

    const enableSci = parseGatewayCommand('enable grade 2 science', BASE_CONTEXT);
    assert.ok(enableSci && enableSci.kind === 'education_curation');

    const tellCompass = parseGatewayCommand(
      'tell compass to use ten-frames for Maya',
      BASE_CONTEXT
    );
    assert.ok(tellCompass && tellCompass.kind === 'education_curation');
    assert.equal(tellCompass.profileId, 'child-maya');
  });

  it('parses prompt-to-worksheet generation commands for Mock 29 fast-track', () => {
    const gen = parseGatewayCommand(
      'Make Leo a 10-question dinosaur bridging-ten worksheet',
      BASE_CONTEXT
    );
    assert.ok(gen && gen.kind === 'worksheet_generate');
    assert.equal(gen.childId, 'child-leo');
    assert.equal(gen.childName, 'Leo');
    assert.equal(gen.length, 10);
    assert.equal(gen.visualModel, 'ten_frame');
  });

  it('parses natural-language adaptive worksheet follow-up commands across all 3 tiers (easier, same_challenge, harder)', () => {
    // Tier 1: easier
    const easierGeo = parseGatewayCommand(
      'Make an easier version of the geography worksheet',
      BASE_CONTEXT
    );
    assert.ok(easierGeo && easierGeo.kind === 'worksheet_followup');
    assert.equal(easierGeo.mode, 'easier');
    assert.equal(easierGeo.profileId, 'child-leo');
    assert.match(easierGeo.mcpPreview, /mode="easier"/);

    const easierMath = parseGatewayCommand(
      'Give Leo a simpler scaffolded math sheet',
      BASE_CONTEXT
    );
    assert.ok(easierMath && easierMath.kind === 'worksheet_followup');
    assert.equal(easierMath.mode, 'easier');
    assert.equal(easierMath.childName, 'Leo');

    const stepDown = parseGatewayCommand(
      'Step down the vocabulary worksheet',
      BASE_CONTEXT
    );
    assert.ok(stepDown && stepDown.kind === 'worksheet_followup');
    assert.equal(stepDown.mode, 'easier');

    // Tier 2: same_challenge
    const twinSheet = parseGatewayCommand(
      'Make another math sheet just like 15D',
      BASE_CONTEXT
    );
    assert.ok(twinSheet && twinSheet.kind === 'worksheet_followup');
    assert.equal(twinSheet.mode, 'same_challenge');

    const moreLike = parseGatewayCommand('More like this worksheet', BASE_CONTEXT);
    assert.ok(moreLike && moreLike.kind === 'worksheet_followup');
    assert.equal(moreLike.mode, 'same_challenge');

    const reinforceShort = parseGatewayCommand('Reinforce 8+7', BASE_CONTEXT);
    assert.ok(reinforceShort && reinforceShort.kind === 'worksheet_followup');
    assert.equal(reinforceShort.mode, 'same_challenge');

    const sameCmd = parseGatewayCommand(
      'Give Maya another worksheet at the same level reinforcing 8+7',
      BASE_CONTEXT
    );
    assert.ok(sameCmd && sameCmd.kind === 'worksheet_followup');
    assert.equal(sameCmd.mode, 'same_challenge');
    assert.equal(sameCmd.profileId, 'child-maya');
    assert.equal(sameCmd.childName, 'Maya');

    // Tier 3: harder (including legacy "next challenge" & "level up" phrasing)
    const harderVocab = parseGatewayCommand(
      "Generate a harder version of Leo's vocabulary worksheet",
      BASE_CONTEXT
    );
    assert.ok(harderVocab && harderVocab.kind === 'worksheet_followup');
    assert.equal(harderVocab.mode, 'harder');
    assert.equal(harderVocab.profileId, 'child-leo');
    assert.match(harderVocab.mcpPreview, /mode="harder"/);

    const nextPdf = parseGatewayCommand('Make a next challenge math PDF', BASE_CONTEXT);
    assert.ok(nextPdf && nextPdf.kind === 'worksheet_followup');
    assert.equal(nextPdf.mode, 'harder');

    const levelUp = parseGatewayCommand("Level up today's worksheet", BASE_CONTEXT);
    assert.ok(levelUp && levelUp.kind === 'worksheet_followup');
    assert.equal(levelUp.mode, 'harder');

    const nextCmd = parseGatewayCommand(
      "Make Leo a Next Challenge PDF from today's math sheet",
      BASE_CONTEXT
    );
    assert.ok(nextCmd && nextCmd.kind === 'worksheet_followup');
    assert.equal(nextCmd.mode, 'harder');
    assert.equal(nextCmd.profileId, 'child-leo');
    assert.equal(nextCmd.childName, 'Leo');
    assert.match(nextCmd.mcpPreview, /worksheet\.generate_followup/);

    // Non-create navigation / import phrases must NOT trigger follow-up generation
    const openWs = parseGatewayCommand('Open worksheets', BASE_CONTEXT);
    assert.equal(openWs, null);
  });
});
