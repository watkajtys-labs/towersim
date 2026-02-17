
import { GameState, Person, PersonState, RoomType } from '../types';
import { ROOM_STATS, CELL_WIDTH } from '../constants';
import { dispatchElevators, moveElevator } from './elevatorLogic';
import { updatePerson, handleSpawning } from './personLogic';
import { isValidPlacement } from './gridLogic';

// Re-export for compatibility
export { isValidPlacement };

// --- MAIN LOOP ---

export const tickGame = (state: GameState): GameState => {
  const newState = { ...state };
  newState.time++;

  if (newState.time % 100 === 0) {
    newState.hour += 1;
    if (newState.hour >= 24) {
      newState.hour = 0;
      newState.day += 1;
      
      let dailyIncome = 0;
      newState.rooms.forEach(room => dailyIncome += ROOM_STATS[room.type].income);
      newState.elevators.forEach(ev => dailyIncome -= (Math.abs(ev.maxFloor - ev.minFloor) + 1) * 10);
      newState.money += dailyIncome;
    }
  }

  // Queue Visualization Update
  const queues: Record<string, Person[]> = {};
  newState.people.forEach(p => {
    if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftX !== undefined) {
        const key = `${p.waitingAtShaftX}_${p.floor}`;
        if (!queues[key]) queues[key] = [];
        queues[key].push(p);
    }
  });

  Object.entries(queues).forEach(([key, queue]) => {
      const [shaftXStr] = key.split('_');
      const shaftX = parseFloat(shaftXStr);
      queue.sort((a, b) => b.waitingTick - a.waitingTick);

      const shaftWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
      const startX = shaftX + shaftWidth + 5;
      
      queue.forEach((p, index) => {
          const newTarget = startX + (index * 12);
          if (Math.abs(p.targetX - newTarget) > 1) {
            p.targetX = newTarget;
          }
      });
  });

  // ELEVATOR LOGIC: PHASE 1 - DISPATCH
  // Deep copy elevators to mutate safe in dispatch
  let updatedElevators = newState.elevators.map(e => ({
      ...e, 
      targetFloors: [...e.targetFloors], 
      passengers: [...e.passengers]
  }));
  
  updatedElevators = dispatchElevators(updatedElevators, newState.people, newState.hour);

  // ELEVATOR LOGIC: PHASE 2 - MOVEMENT
  newState.elevators = updatedElevators.map(ev => 
      moveElevator(ev, newState.people, newState.hour)
  );
  
  // PERSON LOGIC
  newState.people = newState.people.map(p => 
      updatePerson(p, newState)
  ).filter(p => p.state !== PersonState.LEAVING || p.x > -100);

  handleSpawning(newState);

  return newState;
};
