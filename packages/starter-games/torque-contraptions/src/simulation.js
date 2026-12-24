/**
 * Torque & Trail Contraptions — Simulation Execution, Scoring & Hints
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import {
  checkRuleEquivalence,
  evaluateAirlockRule,
  formatRuleLabel,
  simulateGears,
  simulateLever,
  simulateRamp,
} from './physics.js';
import { buildDraftRule, currentMediumCost } from './rail-hud.js';

export function createSimulationController({ slug, milestoneEvery, state, setFeedback, renderRailUi, updateStatsBar }) {
  async function awardVictory(message, earnedParStar = false) {
    state.roundSolved = true;
    const firstTry = !state.hadMistake;
    state.director.recordOutcome(firstTry);
    state.solvedCount += 1;
    state.streak = firstTry ? state.streak + 1 : 1;
    if (earnedParStar) {
      state.parEarned = true;
      state.parStarsTotal += 1;
    }

    sdk.sfx('coin-chime');
    const attempt = {
      skillId: `science.contraptions.${state.round.tier}`,
      itemId: state.round.signature,
      correct: true,
      firstTry,
      hints: state.hintsUsed,
      ms: Math.max(300, Date.now() - state.roundStartMs),
      at: Date.now(),
    };
    const payload = { game: slug, roundId: `${slug}-${Date.now()}`, attempts: [attempt] };
    sdk.queue(payload);
    const res = await sdk.report(payload);
    if (typeof res?.balance === 'number') state.ctx.coins = res.balance;
    else if (res?.awarded) state.ctx.coins = (state.ctx.coins ?? 0) + res.awarded;

    let fullMsg = message;
    if (state.solvedCount % milestoneEvery === 0) {
      await sdk.completeMilestone(slug, 15, `Master Engineer ${state.solvedCount}-Contraption Streak!`);
      state.ctx.coins = (state.ctx.coins ?? 0) + 15;
      fullMsg = `★ ENGINEER MILESTONE! +15 Coins added! ${message}`;
    }
    setFeedback(fullMsg, 'ok');
    renderRailUi();
    updateStatsBar();
    void sdk.speak(
      state.solvedCount % milestoneEvery === 0
        ? 'Master engineer milestone! Fifteen coins earned!'
        : 'Contraption complete! Brilliant engineering!'
    );
  }

  function finishSimulation() {
    state.simRunning = false;
    const round = state.round;
    if (!round) return;

    if (round.tier === 'core' && round.machine === 'ramp') {
      const sim = state.simData;
      const hit = Math.abs(sim.landX - round.ramp.padX) <= round.ramp.padWidth / 2;
      if (hit) {
        state.circuitActive = true;
        void awardVictory(`Bullseye! ${state.angleDeg}° launched cleanly onto target pad x=${round.ramp.padX}!`);
      } else {
        state.hadMistake = true;
        state.streak = 0;
        state.ghost = { type: 'ramp', points: sim.points, landX: sim.landX, angleDeg: state.angleDeg };
        sdk.sfx('lock-rattle');
        const dir = sim.landX < round.ramp.padX ? 'short — raise the angle!' : 'overshot — lower the angle!';
        setFeedback(`Landed at x=${Math.round(sim.landX)} (${dir}) Follow the Amber ghost arc!`, 'warn');
        renderRailUi();
        updateStatsBar();
      }
      return;
    }

    if (round.tier === 'core' && round.machine === 'lever') {
      const sim = state.simData;
      if (sim.balanced) {
        state.circuitActive = true;
        void awardVictory(`Perfect equilibrium! ${round.lever.w1} × ${sim.d1} = ${round.lever.w2} × ${sim.d2} = ${sim.leftTorque} N·m!`);
      } else {
        state.hadMistake = true;
        state.streak = 0;
        state.ghost = { type: 'lever', fulcrum: state.fulcrum, tipAngle: sim.tipAngle };
        sdk.sfx('lock-rattle');
        const side = sim.leftTorque > sim.rightTorque ? 'Left side is heavier — slide fulcrum LEFT!' : 'Right side is heavier — slide fulcrum RIGHT!';
        setFeedback(`Unbalanced (${sim.leftTorque} vs ${sim.rightTorque}). ${side}`, 'warn');
        renderRailUi();
        updateStatsBar();
      }
      return;
    }

    if (round.tier === 'core' && round.machine === 'gears') {
      const sim = state.simData;
      if (sim.exact) {
        state.circuitActive = true;
        void awardVictory(`Smooth mesh! ${round.gears.z1}T → ${state.selectedZ2}T hit exactly ${round.gears.targetRpm} RPM!`);
      } else {
        state.hadMistake = true;
        state.streak = 0;
        state.ghost = { type: 'gears', z2: state.selectedZ2, offsetPx: sim.offsetPx };
        sdk.sfx('lock-rattle');
        const tip = sim.outputRpm > round.gears.targetRpm ? 'Too fast! Pick a LARGER gear (more teeth).' : 'Too slow! Pick a SMALLER gear (fewer teeth).';
        setFeedback(`Output was ${sim.outputRpm} RPM (needed ${round.gears.targetRpm} RPM). ${tip}`, 'warn');
        renderRailUi();
        updateStatsBar();
      }
      return;
    }

    if (round.tier === 'medium') {
      const { switchHit, points, landX } = state.simData;
      const part = round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
      const enoughPower = state.coilPower >= round.stage2.requiredCoil;
      if (!switchHit) {
        state.hadMistake = true;
        state.streak = 0;
        state.ghost = { type: 'medium', points, landX };
        sdk.sfx('lock-rattle');
        const tip = landX < round.stage1.switchX ? 'Raise the ramp angle to hit the Contact Switch!' : 'Lower the ramp angle to hit the Contact Switch!';
        setFeedback(`Marble missed the Contact Switch! ${tip}`, 'warn');
        renderRailUi();
        updateStatsBar();
        return;
      }
      if (!part?.conductive) {
        state.hadMistake = true;
        state.streak = 0;
        state.circuitBlockedAtGap = true;
        sdk.sfx('lock-rattle');
        setFeedback(`Switch closed, but ${part.name} is an INSULATOR — electricity cannot cross! Pick a metal conductor!`, 'warn');
        renderRailUi();
        updateStatsBar();
        return;
      }
      if (!enoughPower) {
        state.hadMistake = true;
        state.streak = 0;
        sdk.sfx('lock-rattle');
        setFeedback(`Circuit energized with ${part.name}, but the Heavy Crate needs the ⚡⚡ Turbo Coil!`, 'warn');
        renderRailUi();
        updateStatsBar();
        return;
      }

      const cost = currentMediumCost(state);
      const parHit = cost <= round.stage2.parBudget;
      const parText = parHit
        ? ` ★ EMERALD PAR STAR earned (${cost}/${round.stage2.parBudget} pts)!`
        : ` Solved using ${cost} pts (Par is ${round.stage2.parBudget} pts — try a cheaper conductor next time!).`;
      void awardVictory(`Chain complete! ${part.name} closed the circuit and hoisted the cargo!${parText}`, parHit);
      return;
    }

    if (round.tier === 'hard') {
      const { pod, pass } = state.simData;
      state.telemetry.push({ pod: { ...pod }, pass });
      state.ghost = { type: 'airlock', pod: { ...pod }, pass };
      sdk.sfx(pass ? 'window-snap' : 'lock-rattle');
      setFeedback(
        `Test #${state.telemetry.length}: ${pod.color} ${pod.weight} ${pod.material} ${pod.shape} (${pod.stripe}) → ${pass ? 'PASS ✓' : 'REJECT ✕'}!`,
        pass ? 'ok' : 'warn'
      );
      renderRailUi();
    }
  }

  function triggerRun() {
    if (state.simRunning || !state.round) return;
    if (state.roundSolved && state.round.tier !== 'hard') return;

    sdk.sfx('press-detent');
    state.runToken += 1;
    const myRun = state.runToken;
    state.circuitActive = false;
    state.circuitBlockedAtGap = false;
    state.simStart = performance.now();
    state.simRunning = true;

    const round = state.round;
    if (round.tier === 'core' && round.machine === 'ramp') {
      const sim = simulateRamp({
        angleDeg: state.angleDeg,
        rampLength: round.ramp.rampLength,
        shelfHeight: round.ramp.shelfHeight,
        launchX: round.ramp.launchX,
      });
      state.simData = sim;
      state.simDuration = Math.max(0.7, sim.totalTime);
    } else if (round.tier === 'core' && round.machine === 'lever') {
      state.simData = simulateLever({
        w1: round.lever.w1,
        x1: round.lever.x1,
        w2: round.lever.w2,
        x2: round.lever.x2,
        fulcrum: state.fulcrum,
      });
      state.simDuration = 0.85;
    } else if (round.tier === 'core' && round.machine === 'gears') {
      state.simData = simulateGears({
        z1: round.gears.z1,
        driveRpm: round.gears.driveRpm,
        z2: state.selectedZ2,
        targetRpm: round.gears.targetRpm,
      });
      state.simDuration = 1.15;
    } else if (round.tier === 'medium') {
      const sim = simulateRamp({
        angleDeg: state.angleDeg,
        rampLength: round.stage1.rampLength,
        shelfHeight: round.stage1.shelfHeight,
        launchX: round.stage1.launchX,
      });
      const switchHit = Math.abs(sim.landX - round.stage1.switchX) <= round.stage1.switchWidth / 2;
      const part = round.stage2.bridgeChoices.find((b) => b.id === state.selectedBridgeId);
      state.simData = { ...sim, switchHit, rampTotalTime: sim.totalTime };
      if (switchHit && part?.conductive) {
        window.setTimeout(() => {
          if (state.runToken === myRun) {
            state.circuitActive = true;
            sdk.sfx('window-snap');
          }
        }, Math.round(sim.totalTime * 1000));
        state.simDuration = sim.totalTime + 0.95;
      } else if (switchHit && !part?.conductive) {
        window.setTimeout(() => {
          if (state.runToken === myRun) state.circuitBlockedAtGap = true;
        }, Math.round(sim.totalTime * 1000));
        state.simDuration = sim.totalTime + 0.35;
      } else {
        state.simDuration = sim.totalTime;
      }
    } else if (round.tier === 'hard') {
      const pod = { ...state.testPod };
      const pass = evaluateAirlockRule(round.airlock.hiddenRule, pod);
      state.simData = { pod, pass };
      state.simDuration = 1.05;
    }

    renderRailUi();
  }

  function handleUnlockAirlock() {
    if (state.roundSolved || state.round?.tier !== 'hard') return;
    const playerRule = buildDraftRule(state.ruleDraft);
    const [c0, c1] = playerRule.clauses;
    if (c0.attr === c1.attr) {
      sdk.sfx('lock-rattle');
      setFeedback('Pick TWO different attributes in your rule tag (for example, material and weight)!', 'warn');
      return;
    }

    const check = checkRuleEquivalence(playerRule, state.round.airlock.hiddenRule);
    if (check.equivalent) {
      void awardVictory(
        `Airlock UNLOCKED! Your rule (${formatRuleLabel(playerRule)}) matches all 32 pods!`,
        state.telemetry.length <= 5
      );
      return;
    }

    state.hadMistake = true;
    state.streak = 0;
    sdk.sfx('lock-rattle');
    const cx = check.counterexample;
    setFeedback(
      `Not quite! Test a ${cx.color} ${cx.weight} ${cx.material} ${cx.shape} (${cx.stripe}) pod — your rule says ${check.playerSays ? 'PASS' : 'REJECT'}, but the Airlock says ${check.airlockSays ? 'PASS' : 'REJECT'}!`,
      'warn'
    );
    updateStatsBar();
  }

  function handleHint() {
    if (!state.round || state.roundSolved) return;
    state.hintsUsed += 1;
    sdk.sfx('press-detent');
    const r = state.round;
    if (r.tier === 'core') {
      if (r.machine === 'ramp') {
        setFeedback(`💡 Hint: Try aiming near ${r.ramp.targetAngle}° — remember steeper angles launch farther!`, 'warn');
      } else if (r.machine === 'lever') {
        const side = r.lever.w1 > r.lever.w2 ? 'closer to the heavier left crate' : 'closer to the heavier right crate';
        setFeedback(`💡 Hint: Slide the fulcrum ${side} so W₁ × d₁ equals W₂ × d₂!`, 'warn');
      } else {
        setFeedback(`💡 Hint: Multiply ${r.gears.driveRpm} × ${r.gears.z1} = ${r.gears.driveRpm * r.gears.z1}, then divide by ${r.gears.targetRpm}!`, 'warn');
      }
    } else if (r.tier === 'medium') {
      setFeedback(
        `💡 Hint: Metals (Copper, Steel, Brass, Gold) conduct electricity; Rubber, Wood, Glass, and Plastic insulate! Try angle near ${r.stage1.targetAngle}°.`,
        'warn'
      );
    } else {
      const cl0 = r.airlock.hiddenRule.clauses[0];
      setFeedback(
        `💡 Logic Hint: Look closely at the "${cl0.attr}" attribute — and notice the gate uses "${r.airlock.hiddenRule.op}"! Change ONE attribute at a time when testing pods!`,
        'warn'
      );
    }
  }

  return { finishSimulation, triggerRun, handleUnlockAirlock, handleHint };
}
