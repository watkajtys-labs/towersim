import { 
  GameState, 
  Person, 
  Elevator, 
  PersonState, 
  ElevatorState, 
  RoomType,
  ToolType,
  Room
} from '../types';
import { 
  FLOOR_HEIGHT_PX, 
  ELEVATOR_SPEED, 
  PERSON_SPEED, 
  DOOR_TIME, 
  CELL_WIDTH,
  WORK_TIME,
  ROOM_STATS,
  ELEVATOR_RETURN_TICKS,
  TOWER_WIDTH_CELLS,
  MAX_FLOORS,
  GROUND_FLOOR,
  STAIR_TIME
} from '../constants';

// --- HELPERS ---

const isAtTarget = (current: number, target: number, speed: number) => {
  return Math.abs(current - target) <= speed;
};

// Simple hex lerp function for stress color
const lerpColor = (color1: string, color2: string, factor: number): string => {
    const r1 = parseInt(color1.substring(1, 3), 16);
    const g1 = parseInt(color1.substring(3, 5), 16);
    const b1 = parseInt(color1.substring(5, 7), 16);

    const r2 = parseInt(color2.substring(1, 3), 16);
    const g2 = parseInt(color2.substring(3, 5), 16);
    const b2 = parseInt(color2.substring(5, 7), 16);

    const r = Math.round(r1 + (r2 - r1) * factor);
    const g = Math.round(g1 + (g2 - g1) * factor);
    const b = Math.round(b1 + (b2 - b1) * factor);

    const toHex = (n: number) => {
        const h = Math.min(255, Math.max(0, n)).toString(16);
        return h.length === 1 ? '0' + h : h;
    };

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

/**
 * Calculates all unique floors that need service based on:
 * 1. Passengers currently inside the elevator (Internal Buttons)
 * 2. People waiting specifically for this elevator shaft (External Buttons)
 */
const getActiveRequests = (ev: Elevator, allPeople: Person[]): Set<number> => {
  const requests = new Set<number>(ev.targetFloors);

  // Failsafe: If passengers are on board, ensure their floors are requested
  // This fixes the "stuck with passengers" bug
  if (ev.passengers.length > 0) {
      allPeople.forEach(p => {
          if (ev.passengers.includes(p.id) && p.targetFloor) {
              requests.add(p.targetFloor);
          }
      });
  }

  // Add external hall calls (people waiting for THIS shaft)
  // Only if we have capacity
  if (ev.passengers.length < ev.capacity) {
      allPeople.forEach(p => {
          if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftId === ev.id) {
              requests.add(p.floor);
          }
      });
  }

  return requests;
};

export const isValidPlacement = (
  state: GameState, 
  x: number, 
  floor: number, 
  tool: ToolType
): { valid: boolean; reason?: string } => {

  // --- DEMOLISH MODE ---
  if (tool === 'DEMOLISH') {
      // Check if there is anything at this coordinate to delete
      const roomHere = state.rooms.find(r => 
        r.floor === floor && x >= r.x && x < r.x + r.width
      );
      
      const elevatorHere = state.elevators.find(e => 
        floor >= e.minFloor && floor <= e.maxFloor &&
        x >= (e.x / CELL_WIDTH) && x < (e.x / CELL_WIDTH) + ROOM_STATS[RoomType.ELEVATOR_SHAFT].width
      );

      if (roomHere) return { valid: true };
      if (elevatorHere) return { valid: true };
      return { valid: false, reason: "Nothing to demolish" };
  }

  // --- BUILD MODE ---
  const type = tool as RoomType;
  const stats = ROOM_STATS[type];
  const width = stats.width;

  // 1. Boundary Check
  if (x < 0 || x + width > TOWER_WIDTH_CELLS) {
    return { valid: false, reason: "Out of bounds" };
  }
  if (floor < 1 || floor > MAX_FLOORS) {
    return { valid: false, reason: "Invalid floor" };
  }

  // 2. Collision Check (Same Floor)
  
  // Elevator Check (Most Restrictive)
  const elevCollision = state.elevators.find(e => 
    floor >= e.minFloor && floor <= e.maxFloor &&
    // Approximate collision for elevators (shafts are usually 1-2 width)
    !(x + width <= (e.x / CELL_WIDTH) || x >= (e.x / CELL_WIDTH) + ROOM_STATS[RoomType.ELEVATOR_SHAFT].width)
  );

  if (elevCollision) {
    // Only allow elevator extension
    if (type === RoomType.ELEVATOR_SHAFT && Math.abs((elevCollision.x / CELL_WIDTH) - x) < 0.1) {
       // This counts as valid extension overlap
    } else {
       return { valid: false, reason: "Obstructed by elevator" };
    }
  }

  // Room Collision Check
  const roomCollision = state.rooms.find(r => 
    r.floor === floor && 
    !(x + width <= r.x || x >= r.x + r.width)
  );
  
  // Logic: 
  // - Elevators can overlap rooms (build shaft through lobby)
  // - STAIRS can overlap any room (except elevator, checked above)
  // - Regular rooms can overlap STAIRS (though usually build room first)
  // - Regular rooms cannot overlap other Regular rooms
  
  if (roomCollision) {
      if (type === RoomType.STAIRS) {
          // Stairs can go over offices/lobby/retail/condo
          if (roomCollision.type === RoomType.ELEVATOR_SHAFT) return { valid: false, reason: "Cannot build stairs on elevator" };
          // Check if already stairs there
          if (roomCollision.type === RoomType.STAIRS) return { valid: false, reason: "Stairs already exist" };
      } else if (type === RoomType.ELEVATOR_SHAFT) {
          // Allowed (shafts go through rooms)
      } else {
          // Trying to build a normal room
          if (roomCollision.type === RoomType.STAIRS) {
             // Building a room "under" stairs is allowed
          } else {
             return { valid: false, reason: "Obstructed by room" };
          }
      }
  }

  // 3. Support Check (The "Base" Rule)
  // Everything must be built on the ground or on top of another solid room.
  if (floor > 1) {
      const floorBelow = floor - 1;
      
      if (type === RoomType.ELEVATOR_SHAFT) {
          // Elevators don't need direct support below (shafts)
          return { valid: true };
      } else {
          // Room Logic: Must be fully supported by rooms below.
          // Elevators do NOT provide structural support for rooms.
          
          for (let checkX = x; checkX < x + width; checkX++) {
              const hasSupport = state.rooms.some(r => 
                  r.floor === floorBelow && 
                  checkX >= r.x && checkX < r.x + r.width
              );
              
              if (!hasSupport) {
                  return { valid: false, reason: "Must be built on a base" };
              }
          }
      }
  }

  return { valid: true };
};

// --- ROUTING LOGIC (Stairs vs Elevators) ---

type TransportOption = 
  | { type: 'ELEVATOR', id: string, x: number } 
  | { type: 'STAIRS', id: string, x: number } 
  | null;

function findRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
    if (currentFloor === targetFloor) return null;

    const floorDiff = Math.abs(targetFloor - currentFloor);
    const direction = targetFloor > currentFloor ? 1 : -1;

    // 1. Identify Candidates
    const minF = Math.min(currentFloor, targetFloor);
    const maxF = Math.max(currentFloor, targetFloor);
    
    // Elevators connecting these floors
    const validElevators = state.elevators.filter(e => e.minFloor <= minF && e.maxFloor >= maxF);
    
    // Stairs connecting these floors (must have stairs on Current floor if going UP, or Current-1 if going DOWN)
    // Actually, to chain stairs, we just need a stair on the "departure" floor for this specific leg.
    // If going UP from 1 to 2, we need Stair on 1.
    // If going DOWN from 2 to 1, we need Stair on 1.
    const relevantStairFloor = direction === 1 ? currentFloor : currentFloor - 1;
    const stairs = state.rooms.filter(r => r.type === RoomType.STAIRS && r.floor === relevantStairFloor);

    // 2. Find Closest of Each
    const bestElevator = validElevators.sort((a,b) => Math.abs(a.x - currentX) - Math.abs(b.x - currentX))[0];
    const bestStair = stairs.sort((a,b) => Math.abs((a.x * CELL_WIDTH) - currentX) - Math.abs((b.x * CELL_WIDTH) - currentX))[0];

    // 3. Cost Calculation (Lower is better)
    // Heuristic: 1 pixel of walking = 1 Cost.
    // Elevator Wait Penalty = 300 (roughly 7-8 seconds of walking equivalent).
    // Stair Climb Penalty = 150 per floor (It's tiring and slow).
    
    let elevCost = Infinity;
    if (bestElevator) {
        elevCost = Math.abs(bestElevator.x - currentX) + 300;
    }

    let stairCost = Infinity;
    if (bestStair) {
        stairCost = Math.abs((bestStair.x * CELL_WIDTH) - currentX) + (floorDiff * 150);
    }

    // 4. Decision
    if (elevCost === Infinity && stairCost === Infinity) return null;

    if (stairCost < elevCost) {
        return { type: 'STAIRS', id: bestStair.id, x: bestStair.x * CELL_WIDTH };
    } else {
        return { type: 'ELEVATOR', id: bestElevator.id, x: bestElevator.x };
    }
}

// --- MAIN LOOP ---

export const tickGame = (state: GameState): GameState => {
  const newState = { ...state };
  newState.time++;

  // 1. Time & Economy
  if (newState.time % 100 === 0) {
    newState.hour += 1;
    if (newState.hour >= 24) {
      newState.hour = 0;
      newState.day += 1;
      
      // Economy
      let dailyIncome = 0;
      newState.rooms.forEach(room => dailyIncome += ROOM_STATS[room.type].income);
      newState.elevators.forEach(ev => dailyIncome -= (Math.abs(ev.maxFloor - ev.minFloor) + 1) * 10);
      newState.money += dailyIncome;
    }
  }

  // 2. Queue & Visuals
  // Group people by the elevator shaft they are waiting for
  const queues: Record<string, Person[]> = {};
  
  newState.people.forEach(p => {
    // We include people who are strictly waiting at the shaft
    if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftId) {
        const key = `${p.waitingAtShaftId}_${p.floor}`;
        if (!queues[key]) queues[key] = [];
        queues[key].push(p);
    }
  });

  Object.entries(queues).forEach(([key, queue]) => {
      const [shaftId] = key.split('_');
      const shaft = newState.elevators.find(e => e.id === shaftId);
      
      // Sort queue by how long they've been waiting (FIFO)
      // Higher waitingTick = waited longer
      queue.sort((a, b) => b.waitingTick - a.waitingTick);

      if (shaft) {
         const shaftWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
         // Start queue slightly to the right of the shaft
         const startX = shaft.x + shaftWidth + 5;
         
         // Assign target positions in line
         queue.forEach((p, index) => {
             const newTarget = startX + (index * 12); // 12px per person spacing
             // Only update target if it's different to trigger movement
             if (Math.abs(p.targetX - newTarget) > 1) {
                p.targetX = newTarget;
             }
         });
      }
  });

  // 3. Update Entities
  newState.elevators = newState.elevators.map(ev => updateElevator(ev, newState.people));
  newState.people = newState.people.map(p => updatePerson(p, newState)).filter(p => p.state !== PersonState.LEAVING || p.x > -100);

  // 4. Spawner
  handleSpawning(newState);

  return newState;
};

// --- ELEVATOR LOGIC ---

function updateElevator(ev: Elevator, allPeople: Person[]): Elevator {
  // 1. Data Gathering
  const currentFloorExact = (ev.currentY / FLOOR_HEIGHT_PX) + 1;
  const currentFloorInt = Math.round(currentFloorExact);
  const requests = getActiveRequests(ev, allPeople);
  
  // 2. State Machine

  // STATE: OPEN
  if (ev.state === ElevatorState.OPEN) {
      ev.doorTimer++;
      const hasPassengers = ev.passengers.length > 0;
      const baseTime = hasPassengers ? (DOOR_TIME / 2) : DOOR_TIME;

      if (ev.doorTimer > baseTime) {
          ev.targetFloors = ev.targetFloors.filter(f => f !== currentFloorInt);
          ev.state = ElevatorState.IDLE; 
          ev.doorTimer = 0;
      }
      return ev;
  }

  // STATE: IDLE
  if (ev.state === ElevatorState.IDLE) {
      if (requests.has(currentFloorInt)) {
          ev.state = ElevatorState.OPEN;
          ev.doorTimer = 0;
          ev.idleTimer = 0;
          return ev;
      }

      if (requests.size === 0) {
          ev.idleTimer++;
          const validReturnFloor = (ev.returnFloor >= ev.minFloor && ev.returnFloor <= ev.maxFloor) 
            ? ev.returnFloor 
            : ev.minFloor;
          
          if (ev.idleTimer > ELEVATOR_RETURN_TICKS && ev.floor !== validReturnFloor) {
              if (!ev.targetFloors.includes(validReturnFloor)) {
                ev.targetFloors.push(validReturnFloor);
              }
              ev.direction = validReturnFloor > ev.floor ? 'UP' : 'DOWN';
              ev.state = ElevatorState.MOVING;
              ev.idleTimer = 0;
          } else {
             ev.direction = 'IDLE';
          }
          return ev;
      }

      ev.idleTimer = 0;
      const requestsAbove = Array.from(requests).filter(f => f > currentFloorInt).sort((a,b) => a - b);
      const requestsBelow = Array.from(requests).filter(f => f < currentFloorInt).sort((a,b) => b - a); 

      if (ev.direction === 'UP') {
          if (requestsAbove.length > 0) {
              ev.state = ElevatorState.MOVING;
          } else if (requestsBelow.length > 0) {
              ev.direction = 'DOWN';
              ev.state = ElevatorState.MOVING;
          } else {
              ev.direction = 'IDLE';
          }
      } else if (ev.direction === 'DOWN') {
          if (requestsBelow.length > 0) {
              ev.state = ElevatorState.MOVING;
          } else if (requestsAbove.length > 0) {
              ev.direction = 'UP'; 
              ev.state = ElevatorState.MOVING;
          } else {
              ev.direction = 'IDLE';
          }
      } else {
          const nearest = Array.from(requests).sort((a, b) => 
              Math.abs(a - currentFloorInt) - Math.abs(b - currentFloorInt)
          )[0];
          
          ev.direction = nearest > currentFloorInt ? 'UP' : 'DOWN';
          ev.state = ElevatorState.MOVING;
      }
      return ev;
  }

  // STATE: MOVING
  if (ev.state === ElevatorState.MOVING) {
      let nextY = ev.currentY;
      let hitFloor = false;
      let floorHit = -1;

      if (ev.direction === 'UP') {
          nextY += ELEVATOR_SPEED;
          const currentFloorIndex = Math.floor(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.floor(nextY / FLOOR_HEIGHT_PX);
          if (nextFloorIndex > currentFloorIndex) {
              hitFloor = true;
              floorHit = nextFloorIndex + 1;
              nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else if (ev.direction === 'DOWN') {
          nextY -= ELEVATOR_SPEED;
          const currentFloorIndex = Math.ceil(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.ceil(nextY / FLOOR_HEIGHT_PX);
          if (nextFloorIndex < currentFloorIndex) {
               hitFloor = true;
               floorHit = nextFloorIndex + 1; 
               nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else {
          ev.state = ElevatorState.IDLE;
      }

      ev.currentY = nextY;
      ev.floor = Math.round((ev.currentY / FLOOR_HEIGHT_PX) + 1);

      if (hitFloor) {
          if (requests.has(floorHit)) {
              ev.state = ElevatorState.OPEN;
              ev.doorTimer = 0;
              ev.targetFloors = ev.targetFloors.filter(f => f !== floorHit);
          } else {
              const requestsAbove = Array.from(requests).filter(f => f > floorHit);
              const requestsBelow = Array.from(requests).filter(f => f < floorHit);

              if (ev.direction === 'UP' && requestsAbove.length === 0) {
                  ev.state = ElevatorState.IDLE;
              } else if (ev.direction === 'DOWN' && requestsBelow.length === 0) {
                  ev.state = ElevatorState.IDLE;
              }
          }
      }
  }

  return ev;
}

// --- PERSON LOGIC ---

function updatePerson(p: Person, state: GameState): Person {
  // 0. Update Patience
  if (p.state === PersonState.WAITING_FOR_ELEVATOR) {
      p.waitingTick++;
      const MAX_PATIENCE = 1500; 
      const stressFactor = Math.min(1, p.waitingTick / MAX_PATIENCE);
      p.color = lerpColor(p.baseColor, '#FF0000', stressFactor);
  } else if (p.color !== p.baseColor && p.state !== PersonState.LEAVING) {
      p.color = p.baseColor;
      p.waitingTick = 0;
  }

  // 1. Movement logic (Walking)
  // Added WAITING_FOR_ELEVATOR so people can shuffle in the queue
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
      
      // State Transitions upon arrival
      if (p.state === PersonState.WALKING_TO_ELEVATOR) {
        p.state = PersonState.WAITING_FOR_ELEVATOR;
      } else if (p.state === PersonState.WALKING_TO_STAIRS) {
        // Arrived at stairs, start climbing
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

  // 2. STAIRS LOGIC
  if (p.state === PersonState.USING_STAIRS) {
      p.stateTimer--;
      if (p.stateTimer <= 0) {
          // Finished climbing/descending
          // Calculate new floor
          const direction = p.targetFloor > p.floor ? 1 : -1;
          p.floor += direction;
          
          // Person is now on new floor at the same X coordinate (top of stairs)
          // Randomize slightly so they aren't on top of each other
          p.x += (Math.random() * 10) - 5;
          
          // Re-evaluate journey
          if (p.floor === p.targetFloor) {
              // We reached the target floor!
              // Now go to the specific room or exit
              if (p.floor === 1 && !p.destinationRoomId) {
                  p.state = PersonState.LEAVING;
                  p.targetX = -100;
              } else {
                  const room = state.rooms.find(r => r.id === p.destinationRoomId);
                  if (room) {
                      p.state = PersonState.WALKING_TO_ROOM;
                      p.targetX = (room.x * CELL_WIDTH) + 20;
                  } else {
                       // Target gone
                       p.state = PersonState.LEAVING;
                       p.targetX = -100;
                       p.targetFloor = 1;
                       p.destinationRoomId = undefined;
                       // Need to find route to exit
                       assignTransportOrLeave(state, p, 1);
                  }
              }
          } else {
              // We are at an intermediate floor (e.g., Floor 2, going to 3)
              // We need to find the NEXT transport
              assignTransportOrLeave(state, p, p.targetFloor);
          }
      }
  }

  // 3. Waiting / Boarding Logic (Elevators)
  // Boarding happens if we are waiting OR walking towards it and close enough
  if (p.state === PersonState.WAITING_FOR_ELEVATOR || 
     (p.state === PersonState.WALKING_TO_ELEVATOR && Math.abs(p.x - p.targetX) < 40)) {
      
      const shaftId = p.waitingAtShaftId;
      if (shaftId) {
          const elevator = state.elevators.find(e => e.id === shaftId);

          if (elevator && 
              elevator.floor === p.floor && 
              elevator.state === ElevatorState.OPEN && 
              elevator.passengers.length < elevator.capacity) {
                
              p.state = PersonState.RIDING_ELEVATOR;
              p.elevatorId = elevator.id;
              p.x = elevator.x + (CELL_WIDTH / 2);
              elevator.passengers.push(p.id);
              if (!elevator.targetFloors.includes(p.targetFloor)) {
                  elevator.targetFloors.push(p.targetFloor);
              }
              elevator.doorTimer = 0;
              p.waitingAtShaftId = undefined;
          }
      }
  }

  // 4. Riding Logic
  if (p.state === PersonState.RIDING_ELEVATOR && p.elevatorId) {
      const elevator = state.elevators.find(e => e.id === p.elevatorId);
      if (elevator) {
          p.floor = elevator.floor;
          
          if (p.x < elevator.x + 5 || p.x > elevator.x + 35 || Math.random() > 0.95) {
             p.x = elevator.x + 5 + Math.random() * 25;
          }

          if (elevator.floor === p.targetFloor && elevator.state === ElevatorState.OPEN) {
              elevator.passengers = elevator.passengers.filter(id => id !== p.id);
              p.elevatorId = undefined;
              elevator.doorTimer = 0; 
              p.x = elevator.x + (CELL_WIDTH / 2);

              if (p.targetFloor === 1 && !p.destinationRoomId) {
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
          }
      } else {
          p.state = PersonState.LEAVING; 
          p.elevatorId = undefined;
          p.floor = 1;
          p.x = -100;
      }
  }

  // 5. Working / Activity Logic
  if (p.state === PersonState.WORKING) {
      p.stateTimer--;

      const room = state.rooms.find(r => r.id === p.destinationRoomId);
      if (!room) {
           // EVICTED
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
          // Go home
          p.targetFloor = 1;
          p.destinationRoomId = undefined; 
          assignTransportOrLeave(state, p, 1);
      }
  }

  return p;
}

// --- HELPER FOR ASSIGNING PATH ---
function assignTransportOrLeave(state: GameState, p: Person, targetFloor: number) {
    if (p.floor === targetFloor && targetFloor === 1) {
        p.state = PersonState.LEAVING;
        p.targetX = -100;
        return;
    }

    const route = findRoute(state, p.floor, p.x, targetFloor);
    
    if (route) {
        if (route.type === 'ELEVATOR') {
            p.state = PersonState.WALKING_TO_ELEVATOR;
            p.waitingAtShaftId = route.id;
            // Add some noise to queue position
            p.targetX = route.x + 50 + (Math.random() * 20); 
        } else {
            p.state = PersonState.WALKING_TO_STAIRS;
            p.usingStairId = route.id;
            // Walk to center of stairs
            p.targetX = route.x + (ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH / 2);
        }
    } else {
        // Stranded
        if (p.floor === 1) {
            p.state = PersonState.LEAVING;
            p.targetX = -100;
        } else {
            p.state = PersonState.IDLE; // Just stand there confused
        }
    }
}

// --- SPAWNER ---

function handleSpawning(state: GameState) {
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

  // Check if there is ANY path to this floor
  // Simple check: Is there a route from 1 to target?
  const route = findRoute(state, 1, 0, targetRoom.floor);
  if (!route) return; // Cannot reach target

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    x: -100,
    targetFloor: targetRoom.floor,
    waitingAtShaftId: route.type === 'ELEVATOR' ? route.id : undefined,
    usingStairId: route.type === 'STAIRS' ? route.id : undefined,
    targetX: route.type === 'ELEVATOR' ? route.x + 50 : route.x + 40,
    state: route.type === 'ELEVATOR' ? PersonState.WALKING_TO_ELEVATOR : PersonState.WALKING_TO_STAIRS,
    stateTimer: 0,
    color: baseColor,
    baseColor: baseColor,
    destinationRoomId: targetRoom.id,
    waitingTick: 0
  };
  
  state.people.push(newPerson);
}