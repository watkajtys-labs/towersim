
import { GameState, Person, PersonState, RoomType, ElevatorMode, ElevatorState } from '../types';
import { CELL_WIDTH, ROOM_STATS, PERSON_SPEED, STAIR_TIME, WORK_TIME } from '../constants';
import { lerpColor, isAtTarget } from './helpers';
import { findRoute, canConnectDirectly } from './pathfinding';

export function updatePerson(p: Person, state: GameState, deltaTimeSec: number): void {
  // 0. Update Patience & Re-route
  if (p.state === PersonState.WAITING_FOR_ELEVATOR) {
      p.waitingTick += deltaTimeSec;
      const MAX_PATIENCE = 50.0; // 1500 ticks = 50s
      const stressFactor = Math.min(1, p.waitingTick / MAX_PATIENCE);
      p.color = lerpColor(p.baseColor, '#FF0000', stressFactor);

      if (p.waitingTick > 26.4) {
          const prevCheck = Math.floor((p.waitingTick - deltaTimeSec) / 6.6);
          const currCheck = Math.floor(p.waitingTick / 6.6);
          if (currCheck > prevCheck) {
           const altRoute = findRoute(state, p.floor, p.x, p.targetFloor);
           
           if (!altRoute) {
               p.state = PersonState.LEAVING;
               p.targetX = -100;
               p.targetFloor = 1;
               p.destinationRoomId = undefined;
           } else if (altRoute.type === 'STAIRS') {
                p.state = PersonState.WALKING_TO_STAIRS;
                p.usingStairId = altRoute.id;
                p.targetX = altRoute.x + (ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH / 2);
                p.waitingAtShaftX = undefined;
                p.waitingTick = 0;
           } else if (altRoute.type === 'ELEVATOR' && altRoute.shaftX !== p.waitingAtShaftX) {
                p.state = PersonState.WALKING_TO_ELEVATOR;
                p.waitingAtShaftX = altRoute.shaftX;
                p.targetX = altRoute.shaftX + 50 + (Math.random() * 20);
                p.waitingTick = 0; 
           }
          }
      }

  } else if (p.color !== p.baseColor && p.state !== PersonState.LEAVING) {
      p.color = p.baseColor;
      p.waitingTick = 0;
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
    
    if (isAtTarget(p.x, p.targetX, PERSON_SPEED * deltaTimeSec)) {
      p.x = p.targetX;
      
      if (p.state === PersonState.WALKING_TO_ELEVATOR) {
        p.state = PersonState.WAITING_FOR_ELEVATOR;
      } else if (p.state === PersonState.WALKING_TO_STAIRS) {
        p.state = PersonState.USING_STAIRS;
        p.stateTimer = STAIR_TIME; 
      } else if (p.state === PersonState.WALKING_TO_ROOM) {
        p.state = PersonState.WORKING;
        p.stateTimer = WORK_TIME + Math.random() * 6.6;
        const room = state.rooms.find(r => r.id === p.destinationRoomId);
        if (room) {
           const minX = room.x * CELL_WIDTH + 10;
           const maxX = (room.x + room.width) * CELL_WIDTH - 10;
           p.targetX = minX + Math.random() * (maxX - minX);
        }
      }
    } else {
      p.x += (p.x < p.targetX) ? (PERSON_SPEED * deltaTimeSec) : -(PERSON_SPEED * deltaTimeSec);
    }
  }

  // 2. STAIRS
  if (p.state === PersonState.USING_STAIRS) {
      p.stateTimer -= deltaTimeSec;
      if (p.stateTimer <= 0) {
          const direction = p.targetFloor > p.floor ? 1 : -1;
          p.floor += direction;
          p.x += (Math.random() * 10) - 5;
          
          if (p.floor === p.targetFloor) {
              if (p.floor === 1 && !p.destinationRoomId) {
                  p.state = PersonState.LEAVING;
                  p.targetX = -100;
              } else {
                  const room = state.rooms.find(r => r.id === p.destinationRoomId);
                  if (room) {
                      p.state = PersonState.WALKING_TO_ROOM;
                      p.targetX = (room.x * CELL_WIDTH) + 20;
                  } else {
                       p.state = PersonState.LEAVING;
                       p.targetX = -100;
                       p.targetFloor = 1;
                       p.destinationRoomId = undefined;
                       assignTransportOrLeave(state, p, 1);
                  }
              }
          } else {
              assignTransportOrLeave(state, p, p.targetFloor);
          }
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

              if (e.direction === 'UP') {
                   return !e.targetFloors.some(t => t > e.floor);
              }
              if (e.direction === 'DOWN') {
                   return !e.targetFloors.some(t => t < e.floor);
              }
              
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

              if (p.destinationRoomId) {
                  const room = state.rooms.find(r => r.id === p.destinationRoomId);
                  
                  if (room && room.floor === p.floor) {
                      p.state = PersonState.WALKING_TO_ROOM;
                      p.targetX = (room.x * CELL_WIDTH) + 20;
                  } else if (room) {
                      p.targetFloor = room.floor;
                      assignTransportOrLeave(state, p, room.floor);
                  } else {
                      p.state = PersonState.LEAVING;
                      p.targetX = -100;
                  }
              } else {
                  if (p.floor === 1) {
                      p.state = PersonState.LEAVING;
                      p.targetX = -100;
                  } else {
                      p.targetFloor = 1;
                      assignTransportOrLeave(state, p, 1);
                  }
              }
          }
      } else {
          p.state = PersonState.LEAVING; 
          p.elevatorId = undefined;
          p.floor = 1;
          p.x = -100;
      }
  }

  // 5. Working
  if (p.state === PersonState.WORKING) {
      p.stateTimer -= deltaTimeSec;

      const room = state.rooms.find(r => r.id === p.destinationRoomId);
      if (!room) {
           p.targetFloor = 1;
           p.destinationRoomId = undefined;
           assignTransportOrLeave(state, p, 1);
      } else {
          if (Math.random() < 0.02) { 
             const minX = room.x * CELL_WIDTH + 10;
             const maxX = (room.x + room.width) * CELL_WIDTH - 10;
             p.targetX = minX + Math.random() * (maxX - minX);
          }
      }

      if (p.stateTimer <= 0) {
          p.targetFloor = 1;
          p.destinationRoomId = undefined; 
          assignTransportOrLeave(state, p, 1);
      }
  }
}

export function assignTransportOrLeave(state: GameState, p: Person, targetFloor: number) {
    if (p.floor === targetFloor && targetFloor === 1) {
        p.state = PersonState.LEAVING;
        p.targetX = -100;
        return;
    }

    const route = findRoute(state, p.floor, p.x, targetFloor);
    
    if (route) {
        if (route.type === 'ELEVATOR') {
            p.state = PersonState.WALKING_TO_ELEVATOR;
            p.waitingAtShaftX = route.shaftX;
            // Simplified transfer handling logic would go here
            if (canConnectDirectly(state, p.floor, targetFloor)) {
                p.targetFloor = targetFloor;
            } else {
                 const transferFloors = state.rooms
                    .filter(r => (r.type === RoomType.LOBBY || r.type === RoomType.SKYLOBBY) && r.floor !== p.floor && r.floor !== targetFloor)
                    .map(r => r.floor);
                 
                 for (const tFloor of transferFloors) {
                     if (canConnectDirectly(state, p.floor, tFloor) && canConnectDirectly(state, tFloor, targetFloor)) {
                         p.targetFloor = tFloor;
                         break;
                     }
                 }
            }

            p.targetX = route.shaftX + 50 + (Math.random() * 20); 

        } else {
            p.state = PersonState.WALKING_TO_STAIRS;
            p.usingStairId = route.id;
            p.targetX = route.x + (ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH / 2);
        }
    } else {
        if (p.floor === 1) {
            p.state = PersonState.LEAVING;
            p.targetX = -100;
        } else {
            p.state = PersonState.IDLE;
        }
    }
}

export function handleSpawning(state: GameState, deltaTimeSec: number) {
  const officeCapacity = state.rooms.filter(r => r.type === RoomType.OFFICE).length * ROOM_STATS[RoomType.OFFICE].capacity;
  const currentPop = state.people.length; 
  const maxPop = Math.max(20, officeCapacity * 1.5);

  if (currentPop < maxPop) {
      let spawnChance = 0.02; 
      if (state.hour >= 7 && state.hour <= 9) spawnChance = 0.3; // Rush Hour
      if (state.hour >= 12 && state.hour <= 13) spawnChance = 0.15; // Lunch
      
      const TICKS_PER_SECOND = 1000 / 33;
      spawnChance *= (deltaTimeSec * TICKS_PER_SECOND);
      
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

  let initialTargetFloor = targetRoom.floor;
  
  if (!canConnectDirectly(state, 1, targetRoom.floor)) {
      const transferFloors = state.rooms
        .filter(r => (r.type === RoomType.LOBBY || r.type === RoomType.SKYLOBBY) && r.floor !== 1 && r.floor !== targetRoom.floor)
        .map(r => r.floor);
        
      for (const tFloor of transferFloors) {
             if (canConnectDirectly(state, 1, tFloor) && canConnectDirectly(state, tFloor, targetRoom.floor)) {
                 initialTargetFloor = tFloor;
                 break;
             }
      }
      
      if (initialTargetFloor === targetRoom.floor && !canConnectDirectly(state, 1, targetRoom.floor)) {
          return;
      }
  }
  
  const route = findRoute(state, 1, 0, initialTargetFloor);
  if (!route) return;

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    x: -100,
    targetFloor: initialTargetFloor,
    waitingAtShaftX: route.type === 'ELEVATOR' ? route.shaftX : undefined,
    usingStairId: route.type === 'STAIRS' ? route.id : undefined,
    targetX: route.type === 'ELEVATOR' ? route.shaftX + 50 : route.x + 40,
    state: route.type === 'ELEVATOR' ? PersonState.WALKING_TO_ELEVATOR : PersonState.WALKING_TO_STAIRS,
    stateTimer: 0,
    color: baseColor,
    baseColor: baseColor,
    destinationRoomId: targetRoom.id,
    waitingTick: 0
  };
  
  // Direct mutation
  state.people.push(newPerson);
}
