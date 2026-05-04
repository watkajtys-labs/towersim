import { GameState, Person, PersonState, RoomType, ElevatorMode, ElevatorState, Room } from '../types';
import { CELL_WIDTH, ROOM_STATS, PERSON_SPEED, STAIR_TIME, WORK_TIME } from '../constants';
import { lerpColor, isAtTarget } from './helpers';
import { findRoute, canConnectDirectly } from './pathfinding';

export function updatePerson(p: Person, state: GameState): void {
  // 0. Update Patience & Re-route
  if (p.state === PersonState.WAITING_FOR_ELEVATOR) {
      p.waitingTick++;
      const MAX_PATIENCE = 1500; 
      const stressFactor = Math.min(1, p.waitingTick / MAX_PATIENCE);
      p.color = lerpColor(p.baseColor, '#FF0000', stressFactor);

      if (p.waitingTick > 800 && p.waitingTick % 200 === 0) {
           p.state = PersonState.PLANNING;
           p.waitingAtShaftX = undefined;
           p.waitingTick = 0;
      }
  } else if (p.color !== p.baseColor && p.state !== PersonState.LEAVING) {
      p.color = p.baseColor;
      p.waitingTick = 0;
  }

  // 0.5 Planning State
  if (p.state === PersonState.PLANNING) {
      const isLeaving = p.itinerary.length === 0;
      const targetDestFloor = isLeaving ? 1 : p.itinerary[0].floor;

      if (p.floor === targetDestFloor) {
          if (isLeaving) {
              p.state = PersonState.LEAVING;
              p.targetX = -100;
          } else {
              p.state = PersonState.WALKING_TO_ROOM;
              const dest = p.itinerary[0];
              p.targetX = (dest.x * CELL_WIDTH) + 20;
          }
      } else {
          const route = findRoute(state, p.floor, p.x, targetDestFloor);
          if (route) {
              p.targetFloor = route.targetFloor;
              if (route.type === 'ELEVATOR') {
                  p.state = PersonState.WALKING_TO_ELEVATOR;
                  p.waitingAtShaftX = route.shaftX;
                  p.targetX = route.shaftX + 50 + (Math.random() * 20);
              } else {
                  p.state = PersonState.WALKING_TO_STAIRS;
                  p.usingStairId = route.id;
                  p.targetX = route.x + (ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH / 2);
              }
          } else {
              p.state = PersonState.IDLE;
          }
      }
  }

  // 1. Movement logic
  if ([
      PersonState.WALKING_TO_ELEVATOR, 
      PersonState.WALKING_TO_ROOM, 
      PersonState.LEAVING, 
      PersonState.WORKING, 
      PersonState.WALKING_TO_STAIRS,
      PersonState.WAITING_FOR_ELEVATOR 
    ].includes(p.state)) {
    
    if (isAtTarget(p.x, p.targetX, PERSON_SPEED)) {
      p.x = p.targetX;
      
      if (p.state === PersonState.WALKING_TO_ELEVATOR) {
        p.state = PersonState.WAITING_FOR_ELEVATOR;
      } else if (p.state === PersonState.WALKING_TO_STAIRS) {
        p.state = PersonState.USING_STAIRS;
        p.stateTimer = STAIR_TIME; 
      } else if (p.state === PersonState.WALKING_TO_ROOM) {
        p.state = PersonState.WORKING;
        p.stateTimer = WORK_TIME + Math.random() * 200;
        const dest = p.itinerary[0];
        if (dest) {
           const minX = dest.x * CELL_WIDTH + 10;
           const maxX = (dest.x + dest.width) * CELL_WIDTH - 10;
           p.targetX = minX + Math.random() * (maxX - minX);
        } else {
           p.state = PersonState.PLANNING;
        }
      }
    } else {
      p.x += (p.x < p.targetX) ? PERSON_SPEED : -PERSON_SPEED;
    }
  }

  // 2. STAIRS
  if (p.state === PersonState.USING_STAIRS) {
      p.stateTimer--;
      if (p.stateTimer <= 0) {
          const direction = p.targetFloor > p.floor ? 1 : -1;
          p.floor += direction;
          p.x += (Math.random() * 10) - 5;
          p.state = PersonState.PLANNING;
      }
  }

  // 3. Waiting / Boarding Logic (Elevators)
  if (p.state === PersonState.WAITING_FOR_ELEVATOR || 
     (p.state === PersonState.WALKING_TO_ELEVATOR && Math.abs(p.x - p.targetX) < 40)) {
      
      const shaftX = p.waitingAtShaftX;
      if (shaftX !== undefined) {
          const personDir = p.targetFloor > p.floor ? 'UP' : 'DOWN';

          // Find ANY eligible car in this shaft that is going our way
          const elevator = state.elevators.find(e => {
              const mode = e.schedule ? e.schedule[state.hour] : ElevatorMode.NORMAL;

              if (mode === ElevatorMode.UP_PEAK && personDir === 'DOWN') return false;
              if (mode === ElevatorMode.DOWN_PEAK && personDir === 'UP') return false;

              if (Math.abs(e.x - shaftX) >= 1) return false;
              if (e.floor !== p.floor) return false;
              if (e.state !== ElevatorState.OPEN) return false;
              if (e.passengers.length >= e.capacity) return false;
              
              if (!e.servicedFloors[p.floor - 1]) return false;
              if (!e.servicedFloors[p.targetFloor - 1]) return false; 

              if (e.direction === 'IDLE') return true;
              if (e.direction === personDir) return true;

              if (e.direction === 'UP') return !e.targetFloors.some(t => t > e.floor);
              if (e.direction === 'DOWN') return !e.targetFloors.some(t => t < e.floor);
              
              return false;
          });

          if (elevator) {
              p.state = PersonState.RIDING_ELEVATOR;
              p.elevatorId = elevator.id;
              p.x = elevator.x + (CELL_WIDTH / 2);
              elevator.passengers.push(p.id);
              if (!elevator.targetFloors.includes(p.targetFloor)) {
                  elevator.targetFloors.push(p.targetFloor);
              }
              elevator.doorTimer = 0; 
              p.waitingAtShaftX = undefined;
          }
      }
  }

  // 4. Riding Logic
  if (p.state === PersonState.RIDING_ELEVATOR && p.elevatorId) {
      const elevator = state.elevators.find(e => e.id === p.elevatorId);
      if (elevator) {
          p.floor = elevator.floor;
          // Random shifting inside car
          if (p.x < elevator.x + 5 || p.x > elevator.x + 35 || Math.random() > 0.95) {
             p.x = elevator.x + 5 + Math.random() * 25;
          }

          // Disembark
          if (elevator.floor === p.targetFloor && elevator.state === ElevatorState.OPEN) {
              elevator.passengers = elevator.passengers.filter(id => id !== p.id);
              p.elevatorId = undefined;
              elevator.doorTimer = 0; 
              p.x = elevator.x + (CELL_WIDTH / 2);
              p.state = PersonState.PLANNING;
          }
      } else {
          p.state = PersonState.LEAVING; 
          p.elevatorId = undefined;
          p.floor = 1;
          p.x = -100;
          p.itinerary = [];
      }
  }

  // 5. Working
  if (p.state === PersonState.WORKING) {
      p.stateTimer--;

      const dest = p.itinerary[0];
      if (!dest) {
           p.state = PersonState.PLANNING;
      } else {
          if (Math.random() < 0.02) { 
             const minX = dest.x * CELL_WIDTH + 10;
             const maxX = (dest.x + dest.width) * CELL_WIDTH - 10;
             p.targetX = minX + Math.random() * (maxX - minX);
          }
      }

      if (p.stateTimer <= 0) {
          p.itinerary.shift(); // Remove completed task
          p.state = PersonState.PLANNING;
      }
  }
}

export function handleSpawning(state: GameState) {
  const officeCapacity = state.rooms.filter(r => r.type === RoomType.OFFICE).length * ROOM_STATS[RoomType.OFFICE].capacity;
  const currentPop = state.people.length; 
  const maxPop = Math.max(20, officeCapacity * 1.5);

  if (currentPop < maxPop) {
      let spawnChance = 0.02; 
      if (state.hour >= 7 && state.hour <= 9) spawnChance = 0.3; // Rush Hour
      if (state.hour >= 12 && state.hour <= 13) spawnChance = 0.15; // Lunch
      
      if (Math.random() < spawnChance) {
          spawnPerson(state);
      }
  }
}

function spawnPerson(state: GameState) {
  const destinations = state.rooms.filter(r => 
    [RoomType.OFFICE, RoomType.RETAIL, RoomType.CONDO].includes(r.type)
  );
  if (destinations.length === 0) return;

  const targetRoom = destinations[Math.floor(Math.random() * destinations.length)];
  const baseColor = ROOM_STATS[targetRoom.type].color;

  const itinerary: Room[] = [];
  
  // Chance for a multi-leg itinerary (e.g. 3 rooms)
  if (Math.random() < 0.1 && destinations.length >= 3) {
      // Pick 3 distinct rooms if possible, or just 3 random rooms
      for(let i=0; i<3; i++) {
          itinerary.push(destinations[Math.floor(Math.random() * destinations.length)]);
      }
  } else {
      itinerary.push(targetRoom);
  }

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    x: -100,
    targetFloor: 1, // Let PLANNING handle it
    waitingAtShaftX: undefined,
    usingStairId: undefined,
    targetX: 0,
    state: PersonState.PLANNING,
    stateTimer: 0,
    color: baseColor,
    baseColor: baseColor,
    itinerary,
    waitingTick: 0
  };
  
  state.people.push(newPerson);
}
