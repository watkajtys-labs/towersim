import { 
  GameState, 
  Person, 
  Elevator, 
  PersonState, 
  ElevatorState, 
  RoomType,
  ToolType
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
  GROUND_FLOOR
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
  // Check against Rooms
  const roomCollision = state.rooms.find(r => 
    r.floor === floor && 
    !(x + width <= r.x || x >= r.x + r.width)
  );
  
  // Allow elevators to overlap rooms (e.g. Lobby or building 'atop' units)
  if (roomCollision && type !== RoomType.ELEVATOR_SHAFT) {
     return { valid: false, reason: "Obstructed by room" };
  }

  // Check against Elevators
  const elevCollision = state.elevators.find(e => 
    floor >= e.minFloor && floor <= e.maxFloor &&
    // Approximate collision for elevators (shafts are usually 1-2 width)
    !(x + width <= (e.x / CELL_WIDTH) || x >= (e.x / CELL_WIDTH) + ROOM_STATS[RoomType.ELEVATOR_SHAFT].width)
  );
  if (elevCollision) {
    // Exception: If we are placing an elevator on an elevator, we might be extending it (handled in App logic)
    // But generally, collision is bad.
    // If placing elevator, we allow overlap if it matches the X exactly (extension logic handled in action)
    if (type === RoomType.ELEVATOR_SHAFT && Math.abs((elevCollision.x / CELL_WIDTH) - x) < 0.1) {
       // This counts as valid extension overlap
    } else {
       return { valid: false, reason: "Obstructed by elevator" };
    }
  }

  // 3. Support Check (The "Base" Rule)
  // Everything must be built on the ground or on top of another solid room.
  if (floor > 1) {
      const floorBelow = floor - 1;
      
      if (type === RoomType.ELEVATOR_SHAFT) {
          // Elevators can start anywhere (skylobbies) or be extensions.
          // We rely on the App.tsx logic to merge them into existing shafts if they overlap.
          // No support check needed below.
          return { valid: true };
      } else {
          // Room Logic: Must be fully supported by rooms below.
          // Elevators do NOT provide structural support for rooms (they are empty shafts).
          
          // We need to check every cell from x to x + width - 1
          for (let checkX = x; checkX < x + width; checkX++) {
              const hasSupport = state.rooms.some(r => 
                  r.floor === floorBelow && 
                  checkX >= r.x && checkX < r.x + r.width
              );
              
              if (!hasSupport) {
                  return { valid: false, reason: "Must be built on a base (no overhangs)" };
              }
          }
      }
  }

  return { valid: true };
};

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
  // Arrange people in neat lines next to elevators
  // Queue Key: shaftId_floorNumber (to ensure distinct queues per floor)
  const queues: Record<string, Person[]> = {};
  
  newState.people.forEach(p => {
    // Include both those waiting AND those walking to the elevator in the queue
    // This allows people to 'reserve' their spot in line and visualizes the queue properly before they even arrive
    if ((p.state === PersonState.WAITING_FOR_ELEVATOR || p.state === PersonState.WALKING_TO_ELEVATOR) && p.waitingAtShaftId) {
        const key = `${p.waitingAtShaftId}_${p.floor}`;
        if (!queues[key]) queues[key] = [];
        queues[key].push(p);
    }
  });

  Object.entries(queues).forEach(([key, queue]) => {
      const [shaftId] = key.split('_');
      const shaft = newState.elevators.find(e => e.id === shaftId);
      
      // Sort queue by arrival/waiting time so people don't swap places constantly
      // People waiting longer should be at the front
      queue.sort((a, b) => b.waitingTick - a.waitingTick);

      if (shaft) {
         const shaftWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
         // Queue starts to the right of the shaft
         const startX = shaft.x + shaftWidth + 5;
         
         queue.forEach((p, index) => {
             // Assign target slot in the line
             p.targetX = startX + (index * 12); // 12px spacing per person
         });
      }
  });

  // 3. Update Entities
  // Process Elevators first so they are in position for people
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
      
      // Dynamic door timing:
      // If we have passengers, we want to leave ASAP (assuming boarding logic resets timer).
      // If we are empty, we wait a bit longer in case someone is running towards us.
      const hasPassengers = ev.passengers.length > 0;
      const baseTime = hasPassengers ? (DOOR_TIME / 2) : DOOR_TIME;

      // If timer expires
      if (ev.doorTimer > baseTime) {
          // Remove current floor from requests as we served it
          ev.targetFloors = ev.targetFloors.filter(f => f !== currentFloorInt);
          
          // Switch to IDLE to make a new decision immediately next frame
          ev.state = ElevatorState.IDLE; 
          ev.doorTimer = 0;
      }
      return ev;
  }

  // STATE: IDLE (Decision Making)
  if (ev.state === ElevatorState.IDLE) {
      // If we are currently AT a requested floor, just open immediately
      if (requests.has(currentFloorInt)) {
          ev.state = ElevatorState.OPEN;
          ev.doorTimer = 0;
          ev.idleTimer = 0;
          return ev;
      }

      if (requests.size === 0) {
          // IDLE RETURN LOGIC
          ev.idleTimer++;

          // Return floor logic: 
          // Default to Lobby (1) if within range, otherwise minFloor (bottom of shaft)
          const validReturnFloor = (ev.returnFloor >= ev.minFloor && ev.returnFloor <= ev.maxFloor) 
            ? ev.returnFloor 
            : ev.minFloor;
          
          if (ev.idleTimer > ELEVATOR_RETURN_TICKS && ev.floor !== validReturnFloor) {
              // Time to go home
              if (!ev.targetFloors.includes(validReturnFloor)) {
                ev.targetFloors.push(validReturnFloor);
              }
              ev.direction = validReturnFloor > ev.floor ? 'UP' : 'DOWN';
              ev.state = ElevatorState.MOVING;
              ev.idleTimer = 0;
          } else {
             // Park or stay put
             ev.direction = 'IDLE';
          }
          return ev;
      }

      // If we have requests, reset idle timer
      ev.idleTimer = 0;

      // SCAN ALGORITHM DECISION
      const requestsAbove = Array.from(requests).filter(f => f > currentFloorInt).sort((a,b) => a - b);
      const requestsBelow = Array.from(requests).filter(f => f < currentFloorInt).sort((a,b) => b - a); // Descending

      // Rule: Maintain direction if requests exist in that direction
      if (ev.direction === 'UP') {
          if (requestsAbove.length > 0) {
              ev.state = ElevatorState.MOVING;
          } else if (requestsBelow.length > 0) {
              ev.direction = 'DOWN'; // Turn around
              ev.state = ElevatorState.MOVING;
          } else {
              ev.direction = 'IDLE'; // Should be caught by requests.size === 0, but safe fallback
          }
      } else if (ev.direction === 'DOWN') {
          if (requestsBelow.length > 0) {
              ev.state = ElevatorState.MOVING;
          } else if (requestsAbove.length > 0) {
              ev.direction = 'UP'; // Turn around
              ev.state = ElevatorState.MOVING;
          } else {
              ev.direction = 'IDLE';
          }
      } else {
          // IDLE direction: Choose nearest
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

      // Calculate next position
      if (ev.direction === 'UP') {
          nextY += ELEVATOR_SPEED;
          
          // Look-ahead check: Did we cross a floor boundary or arrive exactly?
          // Check if we passed a floor coordinate
          const currentFloorIndex = Math.floor(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.floor(nextY / FLOOR_HEIGHT_PX);
          
          if (nextFloorIndex > currentFloorIndex) {
              // We are crossing into a new floor (the one above)
              hitFloor = true;
              floorHit = nextFloorIndex + 1;
              // Clamp to floor exactly to check for stop
              nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else if (ev.direction === 'DOWN') {
          nextY -= ELEVATOR_SPEED;

          const currentFloorIndex = Math.ceil(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.ceil(nextY / FLOOR_HEIGHT_PX);

          if (nextFloorIndex < currentFloorIndex) {
               // We are crossing into a new floor (the one below)
               hitFloor = true;
               floorHit = nextFloorIndex + 1; // 0-indexed math to 1-based floor
               nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else {
          // Should not happen, recovery
          ev.state = ElevatorState.IDLE;
      }

      // Update position
      ev.currentY = nextY;
      ev.floor = Math.round((ev.currentY / FLOOR_HEIGHT_PX) + 1);

      // Stop Check
      if (hitFloor) {
          // We arrived at 'floorHit'
          if (requests.has(floorHit)) {
              // STOP HERE
              ev.state = ElevatorState.OPEN;
              ev.doorTimer = 0;
              // Clean request immediately so we don't get stuck
              ev.targetFloors = ev.targetFloors.filter(f => f !== floorHit);
          } else {
              // Continue Moving?
              // Check if we reached the end of the line
              const requestsAbove = Array.from(requests).filter(f => f > floorHit);
              const requestsBelow = Array.from(requests).filter(f => f < floorHit);

              if (ev.direction === 'UP' && requestsAbove.length === 0) {
                  // No more floors above, stop to re-evaluate direction
                  ev.state = ElevatorState.IDLE;
              } else if (ev.direction === 'DOWN' && requestsBelow.length === 0) {
                  // No more floors below
                  ev.state = ElevatorState.IDLE;
              }
              // Else: continue moving to nextY in next tick
          }
      }
  }

  return ev;
}

// --- PERSON LOGIC ---

function updatePerson(p: Person, state: GameState): Person {
  // 0. Update Patience/Stress Color
  if (p.state === PersonState.WAITING_FOR_ELEVATOR) {
      p.waitingTick++;
      const MAX_PATIENCE = 1500; // ~45 seconds
      const stressFactor = Math.min(1, p.waitingTick / MAX_PATIENCE);
      // Gradually turn red
      p.color = lerpColor(p.baseColor, '#FF0000', stressFactor);
  } else {
      // Recovery logic? Or just stay stressed? 
      // Usually once they get on, they are happy.
      if (p.color !== p.baseColor && p.state !== PersonState.LEAVING) {
          p.color = p.baseColor;
          p.waitingTick = 0;
      }
  }

  // 1. Movement logic (Walking / Wandering)
  // Included WORKING in the movement update so they can wander in rooms
  if ([PersonState.WALKING_TO_ELEVATOR, PersonState.WALKING_TO_ROOM, PersonState.LEAVING, PersonState.WORKING].includes(p.state)) {
    if (isAtTarget(p.x, p.targetX, PERSON_SPEED)) {
      p.x = p.targetX;
      
      // State Transitions upon arrival
      if (p.state === PersonState.WALKING_TO_ELEVATOR) {
        p.state = PersonState.WAITING_FOR_ELEVATOR;
      } else if (p.state === PersonState.WALKING_TO_ROOM) {
        // Arrived at room door
        p.state = PersonState.WORKING;
        // Randomize initial position inside room to avoid stacking at door
        p.stateTimer = WORK_TIME + Math.random() * 200;
        // Find room and randomize initial spot
        const room = state.rooms.find(r => r.id === p.destinationRoomId);
        if (room) {
           const minX = room.x * CELL_WIDTH + 10;
           const maxX = (room.x + room.width) * CELL_WIDTH - 10;
           p.targetX = minX + Math.random() * (maxX - minX);
        }
      } else if (p.state === PersonState.WORKING) {
         // Reached a wander point inside room. Just chill until next random move logic fires.
      }
    } else {
      p.x += (p.x < p.targetX) ? PERSON_SPEED : -PERSON_SPEED;
    }
  }

  // 2. Waiting / Boarding Logic
  if (p.state === PersonState.WAITING_FOR_ELEVATOR || 
     (p.state === PersonState.WALKING_TO_ELEVATOR && Math.abs(p.x - p.targetX) < 40)) { // Reduced snap distance to 40
      
      const shaftId = p.waitingAtShaftId;
      if (shaftId) {
          const elevator = state.elevators.find(e => e.id === shaftId);

          // STRICT BOARDING CONDITIONS:
          // 1. Elevator is at my floor
          // 2. Elevator is OPEN
          // 3. Elevator has space
          if (elevator && 
              elevator.floor === p.floor && 
              elevator.state === ElevatorState.OPEN && 
              elevator.passengers.length < elevator.capacity) {
                
              // Board
              p.state = PersonState.RIDING_ELEVATOR;
              p.elevatorId = elevator.id;
              
              // CRITICAL: Snap into elevator center visually immediately
              p.x = elevator.x + (CELL_WIDTH / 2);
              
              // Mutate elevator state locally for immediate feedback 
              elevator.passengers.push(p.id);
              
              // Tell elevator where to go immediately
              if (!elevator.targetFloors.includes(p.targetFloor)) {
                  elevator.targetFloors.push(p.targetFloor);
              }
              
              // Reset elevator door timer to wait for me
              elevator.doorTimer = 0;
              
              p.waitingAtShaftId = undefined;
          }
      }
  }

  // 3. Riding Logic
  if (p.state === PersonState.RIDING_ELEVATOR && p.elevatorId) {
      const elevator = state.elevators.find(e => e.id === p.elevatorId);
      if (elevator) {
          p.floor = elevator.floor;
          
          // Visual jitter inside elevator
          // Ensure they don't wander outside the car width (40px)
          if (p.x < elevator.x + 5 || p.x > elevator.x + 35 || Math.random() > 0.95) {
             p.x = elevator.x + 5 + Math.random() * 25;
          }

          // Deboarding Logic
          if (elevator.floor === p.targetFloor && elevator.state === ElevatorState.OPEN) {
              // Deboard
              elevator.passengers = elevator.passengers.filter(id => id !== p.id);
              p.elevatorId = undefined;
              elevator.doorTimer = 0; // Hold door for others
              
              // CRITICAL: Ensure they start walking from the elevator center on the new floor
              p.x = elevator.x + (CELL_WIDTH / 2);

              // Destination Logic
              if (p.targetFloor === 1 && !p.destinationRoomId) {
                  p.state = PersonState.LEAVING;
                  p.targetX = -100;
              } else {
                  const room = state.rooms.find(r => r.id === p.destinationRoomId);
                  if (room) {
                      p.state = PersonState.WALKING_TO_ROOM;
                      // Target the door initially (assumed left side + 20)
                      p.targetX = (room.x * CELL_WIDTH) + 20;
                  } else {
                      // Destination gone? Leave.
                      p.state = PersonState.LEAVING;
                      p.targetX = -100;
                      p.targetFloor = 1;
                      p.destinationRoomId = undefined;
                      const exitShaft = findNearestElevatorShaft(state, p.floor, p.x, 1);
                      if (exitShaft) {
                        p.waitingAtShaftId = exitShaft.id;
                        p.targetX = exitShaft.x + 40;
                        p.state = PersonState.WALKING_TO_ELEVATOR;
                      }
                  }
              }
          }
      } else {
          // Elevator disappeared (Demolished while riding!)
          p.state = PersonState.LEAVING; // Evicted
          p.elevatorId = undefined;
          p.floor = 1; // Teleport to lobby to prevent stuck
          p.x = -100;
      }
  }

  // 4. Working / Activity Logic
  if (p.state === PersonState.WORKING) {
      p.stateTimer--;

      // Check if room still exists (EVICTION CHECK)
      const room = state.rooms.find(r => r.id === p.destinationRoomId);
      if (!room) {
           // EVICTED! Room demolished.
           if (p.floor === 1) {
               p.state = PersonState.LEAVING;
               p.targetX = -100;
           } else {
               // Must queue for elevator to leave
               const exitShaft = findNearestElevatorShaft(state, p.floor, p.x, 1);
               if (exitShaft) {
                   p.state = PersonState.WALKING_TO_ELEVATOR;
                   p.targetFloor = 1;
                   p.waitingAtShaftId = exitShaft.id;
                   p.targetX = exitShaft.x + 50 + (Math.random() * 20);
                   p.destinationRoomId = undefined; // No room to go back to
               } else {
                   // Stranded (No elevator on this floor)
                   p.state = PersonState.LEAVING;
                   p.targetX = -100; 
               }
           }
           p.destinationRoomId = undefined;
      } else {
          // Wandering inside room
          if (Math.random() < 0.02) { 
             const minX = room.x * CELL_WIDTH + 10;
             const maxX = (room.x + room.width) * CELL_WIDTH - 10;
             p.targetX = minX + Math.random() * (maxX - minX);
          }
      }

      if (p.stateTimer <= 0) {
          // Go home
          p.state = PersonState.WALKING_TO_ELEVATOR;
          p.targetFloor = 1;
          p.destinationRoomId = undefined; 

          const nearestShaft = findNearestElevatorShaft(state, p.floor, p.x, 1);
          if (nearestShaft) {
              p.waitingAtShaftId = nearestShaft.id;
              p.targetX = nearestShaft.x + 50; 
          } else {
              // Trapped?
              if (p.floor === 1) {
                  p.state = PersonState.LEAVING;
                  p.targetX = -100;
              } else {
                  p.state = PersonState.IDLE;
              }
          }
      }
  }

  return p;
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
  
  // Pathfinding: Can we get there from lobby?
  const elevatorShaft = state.elevators.find(e => 
      e.minFloor <= 1 && e.maxFloor >= targetRoom.floor
  );
  
  if (!elevatorShaft) return; 

  const baseColor = ROOM_STATS[targetRoom.type].color;

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    // Start off-screen left to avoid "stuck person" look
    x: -100,
    targetFloor: targetRoom.floor,
    waitingAtShaftId: elevatorShaft.id,
    targetX: elevatorShaft.x + 50,
    state: PersonState.WALKING_TO_ELEVATOR,
    stateTimer: 0,
    color: baseColor,
    baseColor: baseColor,
    destinationRoomId: targetRoom.id,
    waitingTick: 0
  };
  
  state.people.push(newPerson);
}

function findNearestElevatorShaft(state: GameState, currentFloor: number, currentX: number, targetFloor: number): Elevator | undefined {
    // Must span start and end floor
    const minF = Math.min(currentFloor, targetFloor);
    const maxF = Math.max(currentFloor, targetFloor);
    
    const validElevators = state.elevators.filter(e => e.minFloor <= minF && e.maxFloor >= maxF);
    
    if (validElevators.length === 0) return undefined;
    
    // Sort by proximity
    return validElevators.sort((a,b) => Math.abs(a.x - currentX) - Math.abs(b.x - currentX))[0];
}