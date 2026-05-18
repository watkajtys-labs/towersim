
import { GameState, PersonState, RoomType } from '../types';
import { ROOM_STATS, CELL_WIDTH } from '../constants';
import { dispatchElevators, moveElevator } from './elevatorLogic';
import { updatePerson, handleSpawning } from './personLogic';
import { isValidPlacement } from './gridLogic';

// Re-export for compatibility
export { isValidPlacement };

// --- MAIN LOOP ---

export const tickGame = (state: GameState, deltaTimeSec: number): void => {
  // Direct mutation of time
  const TICKS_PER_SECOND = 1000 / 33;
  const prevHourTick = Math.floor(state.time / 100);
  state.time += deltaTimeSec * TICKS_PER_SECOND;
  const currHourTick = Math.floor(state.time / 100);

  if (currHourTick > prevHourTick) {
    const hoursPassed = currHourTick - prevHourTick;
    for (let i = 0; i < hoursPassed; i++) {
        state.hour += 1;
        if (state.hour >= 24) {
          state.hour = 0;
          state.day += 1;
          
          let dailyIncome = 0;
          state.rooms.forEach(room => dailyIncome += ROOM_STATS[room.type].income);
          state.elevators.forEach(ev => dailyIncome -= (Math.abs(ev.maxFloor - ev.minFloor) + 1) * 10);
          state.money += dailyIncome;
        }
    }
  }

  // Queue Visualization Update (Direct Mutation)
  const queues: Record<string, PersonState[]> = {}; // We actually need the full person objects here
  // But to avoid Type issues or mapping costs, let's iterate directly.
  
  const waitingPeople = state.people.filter(p => p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftX !== undefined);
  
  // Group by shaft_floor
  const queueMap = new Map<string, typeof waitingPeople>();
  for (const p of waitingPeople) {
      const key = `${p.waitingAtShaftX}_${p.floor}`;
      let list = queueMap.get(key);
      if (!list) {
          list = [];
          queueMap.set(key, list);
      }
      list.push(p);
  }

  queueMap.forEach((queue, key) => {
      const [shaftXStr] = key.split('_');
      const shaftX = parseFloat(shaftXStr);
      queue.sort((a, b) => b.waitingTick - a.waitingTick);

      const shaftWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
      const startX = shaftX + shaftWidth + 5;
      
      for (let i = 0; i < queue.length; i++) {
          const p = queue[i];
          const newTarget = startX + (i * 12);
          if (Math.abs(p.targetX - newTarget) > 1) {
            p.targetX = newTarget;
          }
      }
  });

  // ELEVATOR LOGIC (Direct Mutation)
  dispatchElevators(state.elevators, state.people, state.hour);

  for (const ev of state.elevators) {
      moveElevator(ev, state.people, state.hour, deltaTimeSec);
  }
  
  // PERSON LOGIC (Direct Mutation)
  // We filter out leaving people who have left the screen
  // Using a backwards loop or filter is necessary when removing items
  // Filter creates a new array reference which is good for React detection on the people array
  state.people = state.people.filter(p => {
      updatePerson(p, state, deltaTimeSec);
      return p.state !== PersonState.LEAVING || p.x > -100;
  });

  handleSpawning(state, deltaTimeSec);
};
