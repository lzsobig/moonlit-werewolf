(() => {
  const Engine = window.MoonlitWerewolfEngine;
  const STORAGE_KEY = 'moonlit-werewolf-game-v1';
  const ROLE_META = {
    wolf: { glyph: '狼', label: '狼人', detail: '你的同伴与目标只在夜色中可见。' },
    seer: { glyph: '卜', label: '预言家', detail: '每夜可查验一名存活宾客。' },
    villager: { glyph: '民', label: '平民', detail: '用观察与投票，守住这张夜宴长席。' },
  };

  const elements = {
    setup: document.querySelector('#setup-screen'),
    resume: document.querySelector('#resume-screen'),
    game: document.querySelector('#game-screen'),
    result: document.querySelector('#result-screen'),
    dayLabel: document.querySelector('#day-label'),
    roundNumber: document.querySelector('#round-number'),
    phaseGlyph: document.querySelector('#phase-glyph'),
    phaseName: document.querySelector('#phase-name'),
    phaseTitle: document.querySelector('#game-title'),
    phaseInstruction: document.querySelector('#phase-instruction'),
    seats: document.querySelector('#player-seats'),
    seatTemplate: document.querySelector('#seat-template'),
    privateRole: document.querySelector('#private-role'),
    privateHint: document.querySelector('#private-hint'),
    eventLog: document.querySelector('#event-log'),
    actionContent: document.querySelector('#action-content'),
    actionStatus: document.querySelector('#action-status'),
    primaryAction: document.querySelector('#primary-action'),
    speechPanel: document.querySelector('#speech-panel'),
    speakerSeal: document.querySelector('#speaker-seal'),
    speakerName: document.querySelector('#speaker-name'),
    speakerTitle: document.querySelector('#speaker-title'),
    speechText: document.querySelector('#speech-text'),
    resumeDescription: document.querySelector('#resume-description'),
    resultEyebrow: document.querySelector('#result-eyebrow'),
    resultTitle: document.querySelector('#result-title'),
    resultCopy: document.querySelector('#result-copy'),
    resultRoles: document.querySelector('#result-roles'),
  };

  let state = null;
  let selectedTargetId = null;
  let lastSeerReveal = null;

  function chineseNumber(value) {
    return ['零', '一', '二', '三', '四', '五', '六'][value] || String(value);
  }

  function saveGame() {
    try {
      if (!state || state.phase === 'result') {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.toSnapshot()));
    } catch {
      // 存储不可用（隐私模式或配额已满）时跳过存档，游戏继续运行
    }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? Engine.hydrate(JSON.parse(raw)) : null;
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
  }

  function showOnly(name) {
    [elements.setup, elements.resume, elements.game, elements.result].forEach((screen) => screen.classList.add('hidden'));
    elements[name].classList.remove('hidden');
  }

  function startGame(role) {
    state = Engine.createGame({ humanRole: role });
    selectedTargetId = null;
    showOnly('game');
    renderGame();
    presentNight();
  }

  function resetGame() {
    localStorage.removeItem(STORAGE_KEY);
    state = null;
    selectedTargetId = null;
    showOnly('setup');
  }

  function roleMeta(player) {
    return ROLE_META[player.role] || { glyph: '？', label: '未知', detail: '' };
  }

  function publicSeatState(player) {
    if (!player.alive) return `离席 · ${player.eliminatedBy === 'night' ? '夜幕' : '裁决'}`;
    if (player.id === state.humanId) return '你';
    return '在席';
  }

  function renderSeats() {
    elements.seats.innerHTML = '';
    state.players.forEach((player, index) => {
      const fragment = elements.seatTemplate.content.cloneNode(true);
      const seat = fragment.querySelector('.seat');
      seat.dataset.playerId = player.id;
      seat.dataset.role = player.role;
      seat.querySelector('.seat-index').textContent = `席 ${index + 1}`;
      seat.querySelector('.seat-seal').textContent = player.name.slice(0, 1);
      seat.querySelector('.seat-name').textContent = player.name;
      seat.querySelector('.seat-state').textContent = publicSeatState(player);
      seat.classList.toggle('human', player.id === state.humanId);
      seat.classList.toggle('dead', !player.alive);
      seat.disabled = !player.alive;
      elements.seats.appendChild(fragment);
    });
  }

  function renderPrivateCard() {
    const human = state.human();
    const meta = roleMeta(human);
    elements.privateRole.innerHTML = `<span>${meta.glyph}</span><b>${meta.label}</b>`;
    const clue = state.privateClues.at(-1);
    const teammate = human.role === 'wolf'
      ? state.players.find((player) => player.role === 'wolf' && player.id !== human.id)
      : null;
    if (clue) {
      elements.privateHint.textContent = clue.text;
    } else if (teammate) {
      elements.privateHint.textContent = `你的同伴是 ${teammate.name}。${meta.detail}`;
    } else {
      elements.privateHint.textContent = meta.detail;
    }
  }

  function renderLog() {
    const publicLogs = state.log.filter((item) => item.public).slice(-7);
    elements.eventLog.innerHTML = publicLogs.map((item) => `<p data-kind="${item.kind}">${item.text}</p>`).join('');
  }

  function phaseDetails() {
    const human = state.human();
    const phase = state.phase;
    if (phase === 'night') return { glyph: '夜', name: '夜幕', title: `第 ${chineseNumber(state.day)} 夜`, instruction: human.alive ? '灯火熄灭，夜色中的选择将改变明日的座次。' : '你已离席，只能静观夜色流转。' };
    if (phase === 'dawn') return { glyph: '晓', name: '天明', title: '晨钟将鸣', instruction: '长夜已尽，掌灯人将宣读昨夜的结果。' };
    if (phase === 'discussion') return { glyph: '言', name: '陈词', title: '席间陈词', instruction: '每位宾客依次开口。留心谁在回避，谁又说得太满。' };
    if (phase === 'vote') return { glyph: '印', name: '裁决', title: '落印裁决', instruction: human.alive ? '请选择一位存活宾客盖下你的印。' : '你已离席，静候众人的裁决。' };
    return { glyph: '月', name: '夜宴', title: '真相已明', instruction: '此局已落幕。' };
  }

  function renderGame() {
    if (!state) return;
    const phase = phaseDetails();
    elements.dayLabel.textContent = `第 ${chineseNumber(state.day)} ${state.phase === 'night' ? '夜' : '日'}`;
    elements.roundNumber.textContent = chineseNumber(state.day);
    elements.phaseGlyph.textContent = phase.glyph;
    elements.phaseName.textContent = phase.name;
    elements.phaseTitle.textContent = phase.title;
    elements.phaseInstruction.textContent = phase.instruction;
    renderSeats();
    renderPrivateCard();
    renderLog();
  }

  function setAction({ content, status, buttonText, disabled = false, onClick }) {
    elements.actionContent.innerHTML = content;
    elements.actionStatus.textContent = status;
    elements.primaryAction.textContent = buttonText;
    elements.primaryAction.disabled = disabled;
    elements.primaryAction.onclick = onClick || null;
  }

  function getValidTargets(filter) {
    return state.alivePlayers().filter(filter);
  }

  function buildTargetGrid(targets, label) {
    if (!targets.length) return '<p>暂无可选择的目标。</p>';
    return `<div class="target-grid">${targets.map((player) => `<button class="target-button ${selectedTargetId === player.id ? 'selected' : ''}" type="button" data-target-id="${player.id}"><small>${label}</small><b>${player.name}</b></button>`).join('')}</div>`;
  }

  function selectTarget(targetId) {
    if (!state || !state.getPlayer(targetId)?.alive) return;
    selectedTargetId = targetId;
    if (state.phase === 'night') presentNight();
    if (state.phase === 'vote') presentVote();
    renderSeats();
    const seat = elements.seats.querySelector(`[data-player-id="${targetId}"]`);
    if (seat) seat.classList.add('selected');
  }

  function presentNight() {
    if (selectedTargetId && !state.getPlayer(selectedTargetId)?.alive) selectedTargetId = null;
    renderGame();
    elements.speechPanel.classList.add('hidden');
    const human = state.human();

    if (!human.alive) {
      setAction({
        content: '<p>你已离席。夜色仍会前行，请静待天明。</p>',
        status: '离席者不可行动。',
        buttonText: '静待天明',
        onClick: () => resolvePassiveNight(),
      });
      return;
    }

    if (human.role === 'villager') {
      setAction({
        content: '<p>你没有夜间能力。请闭目聆听风声，等待掌灯人唤醒长安。</p>',
        status: '平民在夜间没有行动。',
        buttonText: '静待天明',
        onClick: () => resolvePassiveNight(),
      });
      return;
    }

    const isWolf = human.role === 'wolf';
    const targets = getValidTargets((player) => isWolf ? player.role !== 'wolf' : player.id !== human.id);
    setAction({
      content: `${isWolf ? '<p>请在夜色中选定一名非狼宾客。你的 AI 同伴会默认协助这次袭击。</p>' : '<p>请选定一名宾客查验。你的结果只会记录在私密卷轴中。</p>'}${buildTargetGrid(targets, isWolf ? '袭击目标' : '查验目标')}`,
      status: selectedTargetId ? `已选定 ${state.getPlayer(selectedTargetId).name}。` : '请先选定一名目标。',
      buttonText: isWolf ? '落下狼印' : '观星查验',
      disabled: !selectedTargetId,
      onClick: () => submitNightChoice(),
    });
  }

  function resolvePassiveNight() {
    try {
      state.resolveNight();
      saveGame();
      if (state.winner) showResult();
      else presentDawn();
    } catch (error) {
      elements.actionStatus.textContent = error.message;
    }
  }

  function submitNightChoice() {
    try {
      const result = state.submitHumanNightAction(selectedTargetId);
      saveGame();
      if (state.winner) {
        showResult();
        return;
      }
      if (state.human().role === 'seer') {
        const target = state.getPlayer(result.targetId);
        lastSeerReveal = `星象已显：${target.name} 的阵营为${result.camp === 'wolf' ? '狼人' : '好人'}。`;
      }
      presentDawn();
    } catch (error) {
      elements.actionStatus.textContent = error.message;
    }
  }

  function presentDawn() {
    renderGame();
    elements.speechPanel.classList.add('hidden');
    const victim = state.nightVictimId ? state.getPlayer(state.nightVictimId) : null;
    setAction({
      content: `<p>${victim ? `晨钟响起，${victim.name} 的座位已空。` : '晨钟响起，昨夜无人离席。'} 掌灯人请所有幸存者睁眼。</p>`,
      status: [lastSeerReveal, victim ? '夜幕带走了一位宾客。' : '所有人暂时安全。'].filter(Boolean).join(' '),
      buttonText: '听取陈词',
      onClick: () => {
        state.revealDawn();
        lastSeerReveal = null;
        saveGame();
        presentDiscussion();
      },
    });
  }

  function presentDiscussion() {
    renderGame();
    elements.speechPanel.classList.remove('hidden');
    const next = state.nextAiSpeech();
    saveGame();
    if (!next) {
      presentVote();
      return;
    }
    elements.speakerSeal.textContent = next.speaker.name.slice(0, 1);
    elements.speakerName.textContent = next.speaker.name;
    elements.speakerTitle.textContent = next.speaker.title || '赴宴者';
    elements.speechText.textContent = next.speech;
    setAction({
      content: '<p>将这句话记在心里。每一轮陈词都会影响之后的信任与投票。</p>',
      status: `还有 ${Math.max(0, state.discussionOrder.length - state.discussionIndex)} 位 AI 宾客尚未发言。`,
      buttonText: next.isLast ? '进入裁决' : '听下一位',
      onClick: () => presentDiscussion(),
    });
  }

  function presentVote() {
    state.phase = 'vote';
    if (selectedTargetId && !state.getPlayer(selectedTargetId)?.alive) selectedTargetId = null;
    renderGame();
    elements.speechPanel.classList.add('hidden');
    const human = state.human();

    if (!human.alive) {
      setAction({
        content: '<p>你已离席，无法盖印。掌灯人将代你旁观本轮裁决。</p>',
        status: '离席者不能投票。',
        buttonText: '观看裁决',
        onClick: () => resolveAiOnlyVote(),
      });
      return;
    }

    const targets = getValidTargets((player) => player.id !== human.id);
    setAction({
      content: `<p>请选择一位你认为最可疑的宾客。落印后，其他人会依次公开他们的选择。</p>${buildTargetGrid(targets, '投票给')}`,
      status: selectedTargetId ? `准备投票给 ${state.getPlayer(selectedTargetId).name}。` : '请先盖下一枚印。',
      buttonText: '盖下裁决印',
      disabled: !selectedTargetId,
      onClick: () => submitVote(),
    });
  }

  function submitVote() {
    try {
      state.submitHumanVote(selectedTargetId);
      finishVotes();
    } catch (error) {
      elements.actionStatus.textContent = error.message;
    }
  }

  function resolveAiOnlyVote() {
    finishVotes();
  }

  function finishVotes() {
    const result = state.completeAiVotes();
    saveGame();
    renderGame();
    const votes = state.publicVotes.filter((vote) => vote.day === state.lastVoteDay).map((vote) => {
      const voter = state.getPlayer(vote.voterId);
      const target = state.getPlayer(vote.targetId);
      return `<span class="vote-chip">${voter.name} → <b>${target.name}</b></span>`;
    }).join('');
    const eliminated = result.eliminatedId ? state.getPlayer(result.eliminatedId) : null;
    elements.speechPanel.classList.add('hidden');
    setAction({
      content: `<div class="vote-result">${votes}</div>`,
      status: eliminated ? `${eliminated.name} 被请离夜宴。` : '票数相持，本轮无人离席。',
      buttonText: result.winner ? '揭晓结局' : '进入下一夜',
      onClick: () => {
        if (result.winner) {
          showResult();
          return;
        }
        selectedTargetId = null;
        presentNight();
      },
    });
  }

  function showResult() {
    state.checkWinner();
    localStorage.removeItem(STORAGE_KEY);
    const goodWin = state.winner === 'good';
    elements.resultEyebrow.textContent = goodWin ? '天明之判' : '月下之宴';
    elements.resultTitle.textContent = goodWin ? '好人方胜。' : '狼人方胜。';
    elements.resultCopy.textContent = goodWin
      ? '最后一头狼已被请离夜宴。晨光落在席间，谎言终被照见。'
      : '狼影留在席上。月色尚未退去，人群已被夜幕吞没。';
    elements.resultRoles.innerHTML = state.players.map((player) => {
      const meta = roleMeta(player);
      return `<div class="result-role ${player.alive ? '' : 'dead'}"><span>${meta.glyph}</span><b>${player.name}</b><small>${meta.label}${player.alive ? ' · 在席' : ' · 离席'}</small></div>`;
    }).join('');
    showOnly('result');
  }

  function continueGame() {
    showOnly('game');
    renderGame();
    if (state.phase === 'night') presentNight();
    else if (state.phase === 'dawn') presentDawn();
    else if (state.phase === 'discussion') presentDiscussion();
    else if (state.phase === 'vote') presentVote();
    else showResult();
  }

  document.querySelectorAll('.role-choice').forEach((button) => {
    button.addEventListener('click', () => startGame(button.dataset.role));
  });
  document.querySelector('#restart-top').addEventListener('click', resetGame);
  document.querySelector('#new-game').addEventListener('click', resetGame);
  document.querySelector('#resume-game').addEventListener('click', () => continueGame());
  document.querySelector('#discard-game').addEventListener('click', resetGame);
  elements.seats.addEventListener('click', (event) => {
    const seat = event.target.closest('[data-player-id]');
    if (seat && !seat.disabled) selectTarget(seat.dataset.playerId);
  });
  elements.actionContent.addEventListener('click', (event) => {
    const button = event.target.closest('[data-target-id]');
    if (button) selectTarget(button.dataset.targetId);
  });

  const glow = document.querySelector('.game-glow');
  if (glow && window.matchMedia('(pointer: fine)').matches) {
    let glowFrame = null;
    window.addEventListener('pointermove', (event) => {
      if (glowFrame) return;
      glowFrame = requestAnimationFrame(() => {
        glow.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
        glowFrame = null;
      });
    }, { passive: true });
  }

  const savedState = loadGame();
  if (savedState && savedState.phase !== 'result') {
    state = savedState;
    elements.resumeDescription.textContent = `第 ${chineseNumber(state.day)} ${state.phase === 'night' ? '夜' : '日'}仍在继续，${state.alivePlayers().length} 位宾客尚在席上。`;
    showOnly('resume');
  } else {
    showOnly('setup');
  }
})();
