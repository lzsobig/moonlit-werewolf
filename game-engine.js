(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MoonlitWerewolfEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ROLE_LABELS = {
    wolf: '狼人',
    seer: '预言家',
    villager: '平民',
  };

  const NAMES = [
    ['沈砚', '谨慎的书生'],
    ['陆昭', '寡言的将军'],
    ['谢蘅', '善察的乐师'],
    ['唐绾', '直率的画师'],
    ['裴烬', '冷静的商人'],
  ];

  function shuffle(items, random) {
    const output = [...items];
    for (let index = output.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [output[index], output[swapIndex]] = [output[swapIndex], output[index]];
    }
    return output;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  class GameState {
    constructor(data) {
      Object.assign(this, data);
    }

    human() {
      return this.getPlayer(this.humanId);
    }

    getPlayer(id) {
      return this.players.find((player) => player.id === id);
    }

    alivePlayers() {
      return this.players.filter((player) => player.alive);
    }

    aliveByRole(role) {
      return this.alivePlayers().filter((player) => player.role === role);
    }

    addLog(kind, text, options = {}) {
      this.log.push({
        id: `${this.log.length + 1}-${kind}`,
        day: this.day,
        kind,
        text,
        public: options.public !== false,
      });
    }

    addPrivateClue(targetId, camp) {
      const target = this.getPlayer(targetId);
      const clue = { day: this.day, targetId, camp, text: `${target.name} 的身份为：${camp === 'wolf' ? '狼人' : '好人'}。` };
      this.privateClues.push(clue);
      return clue;
    }

    assertAliveTarget(targetId) {
      const target = this.getPlayer(targetId);
      if (!target || !target.alive) throw new Error('目标已离席');
      return target;
    }

    submitHumanNightAction(targetId) {
      if (this.phase !== 'night') throw new Error('当前不是夜晚行动阶段');
      const human = this.human();
      const target = this.assertAliveTarget(targetId);

      if (human.role === 'wolf') {
        if (target.role === 'wolf') throw new Error('狼人不能袭击同伴');
        if (target.id === human.id) throw new Error('狼人不能袭击自己');
        this.humanNightTarget = target.id;
        this.resolveNight();
        return { targetId: target.id, camp: 'attack' };
      }

      if (human.role === 'seer') {
        if (target.id === human.id) throw new Error('预言家不能查验自己');
        const camp = target.role === 'wolf' ? 'wolf' : 'good';
        this.humanSeerTarget = target.id;
        this.addPrivateClue(target.id, camp);
        this.resolveNight();
        return { targetId: target.id, camp };
      }

      throw new Error('平民在夜晚没有行动');
    }

    advanceNight() {
      if (this.phase !== 'night') throw new Error('当前不是夜晚行动阶段');
      if (this.human().role !== 'villager') throw new Error('请先完成你的夜晚行动');
      this.resolveNight();
      return { targetId: this.nightVictimId, camp: 'attack' };
    }

    aiWolfTarget() {
      const wolves = this.aliveByRole('wolf');
      let candidates = this.alivePlayers().filter((player) => player.role !== 'wolf');
      if (!candidates.length || !wolves.length) return null;

      if (this.day === 1 && this.human().alive && this.human().role !== 'wolf') {
        const nonHumanCandidates = candidates.filter((player) => player.id !== this.humanId);
        if (nonHumanCandidates.length) candidates = nonHumanCandidates;
      }

      const chosenByWolf = wolves[0];
      return candidates
        .map((candidate) => ({
          candidate,
          score: this.suspicion[chosenByWolf.id][candidate.id] || 0,
        }))
        .sort((left, right) => right.score - left.score || left.candidate.seat - right.candidate.seat)[0].candidate.id;
    }

    aiSeerAction() {
      const seer = this.aliveByRole('seer')[0];
      if (!seer || seer.id === this.humanId) return null;
      const candidates = this.alivePlayers().filter((player) => player.id !== seer.id && !this.aiSeerChecks.some((check) => check.seerId === seer.id && check.targetId === player.id));
      if (!candidates.length) return null;
      const target = candidates.sort((left, right) => (this.suspicion[seer.id][right.id] || 0) - (this.suspicion[seer.id][left.id] || 0))[0];
      const camp = target.role === 'wolf' ? 'wolf' : 'good';
      this.aiSeerChecks.push({ seerId: seer.id, targetId: target.id, camp, day: this.day });
      if (camp === 'wolf') {
        this.suspicion[seer.id][target.id] = 100;
      }
      return { seerId: seer.id, targetId: target.id, camp };
    }

    resolveNight() {
      if (this.phase !== 'night') throw new Error('当前不是夜晚行动阶段');
      const wolves = this.aliveByRole('wolf');
      if (!wolves.length) {
        this.checkWinner();
        return;
      }

      const human = this.human();
      if (human.alive && human.role === 'seer' && !this.humanSeerTarget) {
        throw new Error('请先完成你的夜晚行动');
      }
      if (human.alive && human.role === 'wolf' && !this.humanNightTarget) {
        throw new Error('请先完成你的夜晚行动');
      }

      this.aiSeerAction();
      const victimId = this.humanNightTarget || this.aiWolfTarget();
      if (victimId) {
        const victim = this.assertAliveTarget(victimId);
        victim.alive = false;
        victim.eliminatedBy = 'night';
        this.nightVictimId = victim.id;
      }

      this.phase = 'dawn';
      this.humanNightTarget = null;
      this.humanSeerTarget = null;
      this.checkWinner();
    }

    revealDawn() {
      if (this.phase !== 'dawn') throw new Error('尚未迎来天明');
      const victim = this.nightVictimId ? this.getPlayer(this.nightVictimId) : null;
      if (victim) this.addLog('dawn', `天明，${victim.name} 离席。`, { public: true });
      else this.addLog('dawn', '长夜无事，所有宾客都还在席上。', { public: true });
      this.phase = 'discussion';
      this.discussionOrder = this.alivePlayers().filter((player) => player.id !== this.humanId).map((player) => player.id);
      this.discussionIndex = 0;
      return victim;
    }

    nextAiSpeech() {
      if (this.phase !== 'discussion') throw new Error('当前不是陈词阶段');
      const speakerId = this.discussionOrder[this.discussionIndex];
      if (!speakerId) {
        this.phase = 'vote';
        return null;
      }
      const speaker = this.getPlayer(speakerId);
      this.discussionIndex += 1;
      if (!speaker || !speaker.alive) return this.nextAiSpeech();
      const speech = this.aiSpeech(speaker.id);
      this.addLog('speech', `${speaker.name}：${speech}`, { public: true });
      return { speaker, speech, isLast: this.discussionIndex >= this.discussionOrder.length };
    }

    aiSpeech(aiId) {
      const ai = this.getPlayer(aiId);
      const targetId = this.aiVote(aiId);
      const target = this.getPlayer(targetId);
      const knownWolf = this.aiSeerChecks.find((check) => check.seerId === aiId && check.camp === 'wolf' && this.getPlayer(check.targetId).alive);
      const hasBeenAccused = this.publicVotes.some((vote) => vote.targetId === aiId);
      const openers = {
        cautious: '我不急着落印，先把昨夜的细节理清。',
        bold: '我不信巧合，席间一定有人在借夜色藏身。',
        observant: '方才诸位的措辞，我都记下了。',
        reserved: '话不必多，疑点总会留下痕迹。',
        warm: '我愿意听完每个人的理由，再做判断。',
      };
      const opener = openers[ai.trait] || openers.cautious;

      if (knownWolf) {
        return `${opener} 我查到的线索都指向 ${this.getPlayer(knownWolf.targetId).name}，此人不能再留。`;
      }
      if (ai.role === 'wolf' && target.role !== 'wolf') {
        return `${opener} ${target.name} 的解释太过周全，反而像提前备好的说辞；我暂且怀疑此人。`;
      }
      if (hasBeenAccused) {
        return `${opener} 若有人想把矛头转向我，请先拿出能经得起推敲的证据。至于 ${target.name}，我仍有保留。`;
      }
      return `${opener} ${target.name} 在这一轮的反应最让我不安，我会关注此人的下一句。`;
    }

    submitHumanVote(targetId) {
      if (this.phase !== 'vote') throw new Error('当前不是投票阶段');
      if (!this.human().alive) throw new Error('离席者不能投票');
      const target = this.assertAliveTarget(targetId);
      if (target.id === this.humanId) throw new Error('不能投票给自己');
      this.votes.set(this.humanId, target.id);
      this.publicVotes.push({ voterId: this.humanId, targetId: target.id, day: this.day });
      return target;
    }

    aiVote(aiId) {
      const ai = this.getPlayer(aiId);
      if (!ai || !ai.alive) throw new Error('该宾客不能投票');
      const candidates = this.alivePlayers().filter((player) => player.id !== aiId);
      const knownWolf = this.aiSeerChecks.find((check) => check.seerId === aiId && check.camp === 'wolf' && this.getPlayer(check.targetId).alive);
      if (knownWolf) return knownWolf.targetId;

      const ranked = candidates.map((candidate) => {
        let score = this.suspicion[aiId][candidate.id] || 0;
        if (ai.role === 'wolf') {
          score += candidate.role === 'wolf' ? -80 : 12;
          if (candidate.id === this.humanId && this.human().role !== 'wolf') score += 4;
        }
        if (candidate.id === this.humanId && this.publicVotes.some((vote) => vote.voterId === this.humanId && vote.targetId === aiId)) score += 7;
        return { id: candidate.id, score };
      });
      ranked.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id));
      return ranked[0].id;
    }

    completeAiVotes() {
      if (this.phase !== 'vote') throw new Error('当前不是投票阶段');
      this.alivePlayers().filter((player) => player.id !== this.humanId).forEach((ai) => {
        const targetId = this.aiVote(ai.id);
        this.votes.set(ai.id, targetId);
        this.publicVotes.push({ voterId: ai.id, targetId, day: this.day });
        this.adjustSuspicionAfterVote(ai.id, targetId);
      });
      return this.resolveVote(this.votes);
    }

    adjustSuspicionAfterVote(voterId, targetId) {
      const voter = this.getPlayer(voterId);
      const target = this.getPlayer(targetId);
      if (!voter || !target) return;
      this.alivePlayers().forEach((observer) => {
        if (observer.id === voterId) return;
        const delta = voter.role === 'wolf' && target.role !== 'wolf' ? 5 : target.role === 'wolf' ? -3 : 1;
        this.suspicion[observer.id][voterId] = clamp((this.suspicion[observer.id][voterId] || 0) + delta, 0, 100);
      });
    }

    resolveVote(votes) {
      const tallies = new Map();
      for (const [voterId, targetId] of votes.entries()) {
        const voter = this.getPlayer(voterId);
        const target = this.getPlayer(targetId);
        if (!voter || !target || !voter.alive || !target.alive || voterId === targetId) continue;
        tallies.set(targetId, (tallies.get(targetId) || 0) + 1);
      }
      this.lastTallies = Object.fromEntries(tallies.entries());
      const highest = Math.max(0, ...tallies.values());
      const leaders = [...tallies.entries()].filter(([, count]) => count === highest).map(([id]) => id);
      let eliminatedId = null;

      if (highest > 0 && leaders.length === 1) {
        eliminatedId = leaders[0];
        const eliminated = this.getPlayer(eliminatedId);
        eliminated.alive = false;
        eliminated.eliminatedBy = 'vote';
        this.addLog('vote', `裁决落定，${eliminated.name} 被请离夜宴。`, { public: true });
      } else {
        this.addLog('vote', '众人意见相持，今夜无人被请离夜宴。', { public: true });
      }

      this.lastVoteDay = this.day;
      this.votes = new Map();
      const winner = this.checkWinner();
      if (!winner) {
        this.day += 1;
        this.phase = 'night';
        this.nightVictimId = null;
      }
      return { eliminatedId, tallies: this.lastTallies, winner: this.winner };
    }

    checkWinner() {
      const wolves = this.aliveByRole('wolf').length;
      const good = this.alivePlayers().length - wolves;
      if (wolves === 0) {
        this.winner = 'good';
        this.phase = 'result';
      } else if (wolves >= good) {
        this.winner = 'wolf';
        this.phase = 'result';
      }
      return this.winner;
    }

    toSnapshot() {
      return {
        ...this,
        votes: [...this.votes.entries()],
      };
    }
  }

  function createPlayers(humanRole, random) {
    const remainingRoles = ['wolf', 'wolf', 'seer', 'villager', 'villager', 'villager'];
    const humanRoleIndex = remainingRoles.indexOf(humanRole);
    if (humanRoleIndex === -1) throw new Error('未知身份');
    remainingRoles.splice(humanRoleIndex, 1);
    const roles = shuffle(remainingRoles, random);
    const traits = ['cautious', 'bold', 'observant', 'reserved', 'warm'];
    const players = [{ id: 'you', name: '你', role: humanRole, alive: true, human: true, seat: 0, trait: 'human' }];
    NAMES.forEach(([name, title], index) => {
      players.push({
        id: `ai-${index + 1}`,
        name,
        title,
        role: roles[index],
        alive: true,
        human: false,
        seat: index + 1,
        trait: traits[index],
      });
    });
    return players;
  }

  function createSuspicion(players, random) {
    const suspicion = {};
    players.forEach((observer) => {
      suspicion[observer.id] = {};
      players.forEach((target) => {
        if (observer.id !== target.id) suspicion[observer.id][target.id] = Math.floor(random() * 12);
      });
    });
    return suspicion;
  }

  function createGame(options = {}) {
    const random = options.random || Math.random;
    const humanRole = options.humanRole || 'villager';
    const players = createPlayers(humanRole, random);
    const state = new GameState({
      version: 1,
      humanId: 'you',
      players,
      phase: 'night',
      day: 1,
      winner: null,
      nightVictimId: null,
      humanNightTarget: null,
      humanSeerTarget: null,
      privateClues: [],
      aiSeerChecks: [],
      publicVotes: [],
      votes: new Map(),
      lastTallies: {},
      lastVoteDay: null,
      log: [{ id: '0-start', day: 1, kind: 'host', text: '玄月升起，夜宴开始。', public: true }],
      suspicion: createSuspicion(players, random),
      discussionOrder: [],
      discussionIndex: 0,
    });
    return state;
  }

  function hydrate(snapshot) {
    const state = new GameState({ ...snapshot, votes: new Map(snapshot.votes || []) });
    return state;
  }

  return { createGame, hydrate, ROLE_LABELS };
});
