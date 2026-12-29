import { MOVE, parseCommand, readSnapshot } from '../../../shared/protocol/index.js';
import { projectMatch } from '../../../shared/protocol/match-state.js';
import { addPlayer, applyCommand, createMatch, STEP_MS, stepMatch } from '../../../shared/simulation/match.js';

export function connectLocal({ onSnapshot, onResult }) {
  const match = createMatch();
  const playerId = 'local';
  addPlayer(match, playerId);
  let closed = false;
  const commands = [];
  const publish = () => onSnapshot(readSnapshot(projectMatch(match), playerId));

  const timer = setInterval(() => {
    for (const command of commands.splice(0)) {
      onResult({ id: command.id, ...applyCommand(match, match.players.get(playerId), command) });
    }
    stepMatch(match);
    publish();
  }, STEP_MS);
  publish();

  return {
    playerId,
    roomId: null,
    send(payload) {
      const command = parseCommand(payload);
      if (closed || !command) return;
      if (command.type === MOVE) applyCommand(match, match.players.get(playerId), command);
      else commands.push(command);
    },
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
