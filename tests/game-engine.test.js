const assert = require('node:assert/strict');
const test = require('node:test');
const Engine = require('../game-engine.js');

function create(role = 'seer') {
  return Engine.createGame({ humanRole: role, random: () => 0.42 });
}

test('creates a six-player classic role deck and gives the player the requested role', () => {
  const state = create('wolf');
  const roles = state.players.map((player) => player.role);

  assert.equal(state.players.length, 6);
  assert.equal(state.human().role, 'wolf');
  assert.equal(roles.filter((role) => role === 'wolf').length, 2);
  assert.equal(roles.filter((role) => role === 'seer').length, 1);
  assert.equal(roles.filter((role) => role === 'villager').length, 3);
  assert.equal(state.phase, 'night');
});

test('prevents werewolves from attacking a wolf or a dead player', () => {
  const state = create('wolf');
  const wolves = state.alivePlayers().filter((player) => player.role === 'wolf');

  assert.throws(() => state.submitHumanNightAction(wolves[1].id), /狼人不能袭击同伴/);
  wolves[1].alive = false;
  assert.throws(() => state.submitHumanNightAction(wolves[1].id), /目标已离席/);
});

test('AI wolves choose night targets from suspicion rather than hidden role knowledge', () => {
  const state = create('villager');
  const wolf = state.alivePlayers().find((player) => player.role === 'wolf');
  const seer = state.alivePlayers().find((player) => player.role === 'seer');
  const preferred = state.alivePlayers().find((player) => player.role === 'villager' && player.id !== state.humanId);

  Object.keys(state.suspicion[wolf.id]).forEach((id) => { state.suspicion[wolf.id][id] = 0; });
  state.suspicion[wolf.id][preferred.id] = 4;
  state.advanceNight();

  assert.notEqual(preferred.id, seer.id);
  assert.equal(state.nightVictimId, preferred.id);
});

test('protects a good-aligned human from an immediate first-night AI elimination', () => {
  const state = create('villager');

  state.advanceNight();

  assert.notEqual(state.nightVictimId, state.humanId);
});

test('allows a seer to inspect an alive player and returns their actual camp', () => {
  const state = create('seer');
  const wolf = state.alivePlayers().find((player) => player.role === 'wolf');

  const result = state.submitHumanNightAction(wolf.id);

  assert.deepEqual(result, { targetId: wolf.id, camp: 'wolf' });
  assert.equal(state.privateClues.length, 1);
  assert.equal(state.phase, 'dawn');
});

test('prevents a seer from inspecting a dead player', () => {
  const state = create('seer');
  const target = state.alivePlayers().find((player) => player.id !== state.humanId);
  target.alive = false;

  assert.throws(() => state.submitHumanNightAction(target.id), /目标已离席/);
});

test('resolves a tied vote without eliminating anyone', () => {
  const state = create('villager');
  const alive = state.alivePlayers();
  const [first, second] = alive;
  const votes = new Map([
    [alive[0].id, second.id],
    [alive[1].id, first.id],
    [alive[2].id, first.id],
    [alive[3].id, first.id],
    [alive[4].id, second.id],
    [alive[5].id, second.id],
  ]);

  const result = state.resolveVote(votes);

  assert.equal(result.eliminatedId, null);
  assert.equal(alive.every((player) => player.alive), true);
});

test('retains the finished vote day after advancing to the next night', () => {
  const state = create('villager');
  const target = state.alivePlayers().find((player) => player.id !== state.humanId);
  const votes = new Map(state.alivePlayers().map((player) => [player.id, target.id]));

  state.resolveVote(votes);

  assert.equal(state.day, 2);
  assert.equal(state.lastVoteDay, 1);
});

test('eliminates the highest-voted living player and ends the game when all wolves are gone', () => {
  const state = create('villager');
  const wolf = state.alivePlayers().find((player) => player.role === 'wolf');
  state.players.forEach((player) => {
    if (player.role === 'wolf' && player.id !== wolf.id) player.alive = false;
  });
  const votes = new Map(state.alivePlayers().map((player) => [player.id, wolf.id]));

  const result = state.resolveVote(votes);

  assert.equal(result.eliminatedId, wolf.id);
  assert.equal(wolf.alive, false);
  assert.equal(state.winner, 'good');
  assert.equal(state.phase, 'result');
});

test('declares wolves victorious when living wolves are at least as numerous as living good players', () => {
  const state = create('villager');
  const wolf = state.alivePlayers().find((player) => player.role === 'wolf');
  state.players.forEach((player) => {
    if (player.id !== wolf.id && player.role !== 'wolf') player.alive = false;
  });

  const winner = state.checkWinner();

  assert.equal(winner, 'wolf');
  assert.equal(state.phase, 'result');
});

test('prevents a dead human player from voting', () => {
  const state = create('villager');
  state.human().alive = false;
  state.phase = 'vote';
  const target = state.alivePlayers()[0];

  assert.throws(() => state.submitHumanVote(target.id), /离席者不能投票/);
});

test('AI votes only for a living eligible player and never for itself', () => {
  const state = create('villager');
  const ai = state.alivePlayers().find((player) => player.id !== state.humanId);
  const target = state.aiVote(ai.id);

  assert.notEqual(target, ai.id);
  assert.equal(state.getPlayer(target).alive, true);
});
