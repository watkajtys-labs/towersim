
import { GameState, Person, PersonState, RoomType, ElevatorMode, ElevatorState } from '../types';
import { CELL_WIDTH, ROOM_STATS, PERSON_SPEED, STAIR_TIME, WORK_TIME } from '../constants';
import { lerpColor, isAtTarget } from './helpers';
import { findRoute, canConnectDirectly } from './pathfinding';

export function updatePerson(p: Person, state: GameState): Person {
  // 0. Update Patience & Re-route
  if (p.state === PersonState.WAITING_FOR_ELEVATOR) {
      p.waitingTick++;
      const MAX_PATIENCE = 1500; 
      const stressFactor = Math.min(1, p.waitingTick / MAX_PATIENCE);
      p.color = lerpColor(p.baseColor, '#FF0000', stressFactor);

      // Frustration Logic: If waiting too long, try to find ANY alternative
      if (p.waitingTick > 800 && p.waitingTick % 200 === 0) {
           const altRoute = findRoute(state, p.floor, p.x, p.targetFloor);
           
           if (!altRoute) {
               // Totally stuck? Rage quit.
               p.state = PersonState.LEAVING;
               p.targetX = -100;
               p.targetFloor = 1;
               p.destinationRoomId = undefined;
           } else if (altRoute.type === 'STAIRS') {
                // Rage quit queue -> walk to stairs
                p.state = PersonState.WALKING_TO_STAIRS;
                p.usingStairId = altRoute.id;
                p.targetX = altRoute.x + (ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH / 2);
                p.waitingAtShaftX = undefined;
                p.waitingTick = 0;
           } else if (altRoute.type === 'ELEVATOR' && altRoute.shaftX !== p.waitingAtShaftX) {
                // Try a different shaft
                p.state = PersonState.WALKING_TO_ELEVATOR;
                p.waitingAtShaftX = altRoute.shaftX;
                p.targetX = altRoute.shaftX + 50 + (Math.random() * 20);
                p.waitingTick = 0; // Reset patience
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
        const room = state.rooms.find(r => r.id === p.destinationRoomId);
        if (room) {
           const minX = room.x * CELL_WIDTH + 10;
           const maxX = (room.x + room.width) * CELL_WIDTH - 10;
           p.targetX = minX + Math.random() * (maxX - minX);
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

              // 0. Peak Mode Strictness
              // If in UP PEAK, refuse passengers wanting to go DOWN
              if (mode === ElevatorMode.UP_PEAK && personDir === 'DOWN') return false;
              // If in DOWN PEAK, refuse passengers wanting to go UP
              if (mode === ElevatorMode.DOWN_PEAK && personDir === 'UP') return false;

              // 1. Basic Eligibility
              if (Math.abs(e.x - shaftX) >= 1) return false;
              if (e.floor !== p.floor) return false;
              if (e.state !== ElevatorState.OPEN) return false;
              if (e.passengers.length >= e.capacity) return false;
              
              // 1.5 Strict Zoning Check: MUST service current floor to pick up
              if (!e.servicedFloors[p.floor - 1]) return false;
              
              // 1.6 Strict Zoning Check: MUST service target floor (OR a transfer floor?)
              // Simplified: For boarding, we trust the routing. If route said "Take this shaft to X",
              // then the car must allow going to X.
              // Note: If this is a transfer, p.targetFloor might be the Skylobby, not final destination.
              // The `assignTransportOrLeave` handles setting the intermediate target.
              if (!e.servicedFloors[p.targetFloor - 1]) return false; 

              // 2. Directional Logic
              // If IDLE, it's free real estate (it will adopt our direction)
              if (e.direction === 'IDLE') return true;
              
              // If Moving, it must match our direction
              if (e.direction === personDir) return true;

              // 3. Turnaround Logic
              // If it's going the opposite way, we can ONLY board if it has NO targets further in that direction.
              // This effectively means it is turning around here.
              if (e.direction === 'UP') {
                   // Car is UP. I want DOWN. Board only if no targets above this floor.
                   return !e.targetFloors.some(t => t > e.floor);
              }
              if (e.direction === 'DOWN') {
                   // Car is DOWN. I want UP. Board only if no targets below this floor.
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
              elevator.doorTimer = 0; // Hold door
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

              // Check if we are at final destination or just a transfer
              if (p.destinationRoomId) {
                  const room = state.rooms.find(r => r.id === p.destinationRoomId);
                  
                  // Are we on the correct floor for the final room?
                  if (room && room.floor === p.floor) {
                      p.state = PersonState.WALKING_TO_ROOM;
                      p.targetX = (room.x * CELL_WIDTH) + 20;
                  } else if (room) {
                      // We are not at the target floor yet (Transfer!)
                      // Recalculate route from here to final dest
                      // IMPORTANT: Restore the actual final target floor for calculation
                      p.targetFloor = room.floor;
                      assignTransportOrLeave(state, p, room.floor);
                  } else {
                      // Room gone?
                      p.state = PersonState.LEAVING;
                      p.targetX = -100;
                  }
              } else {
                  // Leaving mode
                  if (p.floor === 1) {
                      p.state = PersonState.LEAVING;
                      p.targetX = -100;
                  } else {
                      // Transferring to get to floor 1?
                      p.targetFloor = 1;
                      assignTransportOrLeave(state, p, 1);
                  }
              }
          }
      } else {
          // Elevator disappeared?
          p.state = PersonState.LEAVING; 
          p.elevatorId = undefined;
          p.floor = 1;
          p.x = -100;
      }
  }

  // 5. Working
  if (p.state === PersonState.WORKING) {
      p.stateTimer--;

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

  return p;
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
            // Set intermediate target floor if necessary (handled by the route finding returning a leg)
            // But wait, p.targetFloor is currently the FINAL destination.
            // We need to know the INTERMEDIATE destination.
            // Route logic needs to tell us "take elevator at X to floor Y".
            // Since findRoute currently just returns the Transport Option (Shaft X),
            // we have to infer the target floor or trust the elevator will take us to the 'transfer' floor.
            
            // Correction: p.targetFloor is used by `updatePerson` to board the elevator.
            // If we are transferring, p.targetFloor MUST be the transfer floor.
            
            // Recalculate route to get the immediate target floor?
            // Expensive. Let's adjust findRoute to return { type, id/x, targetFloor }?
            // OR: We simply re-run the logic here quickly:
            
            // 1. Direct?
            if (canConnectDirectly(state, p.floor, targetFloor)) {
                p.targetFloor = targetFloor;
            } else {
                // Find the transfer floor again
                 const transferFloors = state.rooms
                    .filter(r => (r.type === RoomType.LOBBY || r.type === RoomType.SKYLOBBY) && r.floor !== p.floor && r.floor !== targetFloor)
                    .map(r => r.floor);
                 
                 // Find the one that connects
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
            // Stairs generally go floor by floor, so targetFloor remains final, 
            // but the person logic handles one floor at a time.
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

  // Initial Route Check
  // We need to know the first leg target floor immediately to set p.targetFloor correctly
  // logic inside assignTransportOrLeave handles finding intermediate floors, 
  // but we are creating the person raw here.
  
  // Quick Hack: Create dummy person, then run assign logic? No, too messy.
  // Replicate logic:
  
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
      
      // If still no path found, abort spawn
      if (initialTargetFloor === targetRoom.floor && !canConnectDirectly(state, 1, targetRoom.floor)) {
          // No route possible
          return;
      }
  }
  
  const route = findRoute(state, 1, 0, initialTargetFloor);
  if (!route) return;

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    x: -100,
    targetFloor: initialTargetFloor, // Set to intermediate if transfer needed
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
  
  state.people.push(newPerson);
}
