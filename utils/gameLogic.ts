import { 
  GameState, 
  Person, 
  Elevator, 
  PersonState, 
  ElevatorState, 
  RoomType 
} from '../types';
import { 
  FLOOR_HEIGHT_PX, 
  ELEVATOR_SPEED, 
  PERSON_SPEED, 
  DOOR_TIME, 
  CELL_WIDTH,
  WORK_TIME,
  ROOM_STATS,
  ELEVATOR_RETURN_TICKS
} from '../constants';

// --- HELPERS ---

const isAtTarget = (current: number, target: number, speed: number) => {
  return Math.abs(current - target) <= speed;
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
  const queues: Record<string, Person[]> = {};
  newState.people.forEach(p => {
    if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftId) {
        if (!queues[p.waitingAtShaftId]) queues[p.waitingAtShaftId] = [];
        queues[p.waitingAtShaftId].push(p);
    }
  });

  Object.keys(queues).forEach(key => {
      const queue = queues[key];
      const shaft = newState.elevators.find(e => e.id === key);
      if (shaft) {
         const shaftWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
         const startX = shaft.x + shaftWidth + 5;
         queue.forEach((p, index) => {
             p.targetX = startX + (index * 12); // Tighter spacing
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

          const validReturnFloor = (ev.returnFloor >= ev.minFloor && ev.returnFloor <= ev.maxFloor) ? ev.returnFloor : ev.minFloor;
          
          if (ev.idleTimer > ELEVATOR_RETURN_TICKS && ev.floor !== validReturnFloor) {
              // Time to go home
              ev.targetFloors.push(validReturnFloor);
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
  // 1. Movement logic (Walking)
  if ([PersonState.WALKING_TO_ELEVATOR, PersonState.WALKING_TO_ROOM, PersonState.LEAVING].includes(p.state)) {
    if (isAtTarget(p.x, p.targetX, PERSON_SPEED)) {
      p.x = p.targetX;
      
      // State Transitions upon arrival
      if (p.state === PersonState.WALKING_TO_ELEVATOR) {
        p.state = PersonState.WAITING_FOR_ELEVATOR;
      } else if (p.state === PersonState.WALKING_TO_ROOM) {
        p.state = PersonState.WORKING;
        p.stateTimer = WORK_TIME + Math.random() * 200;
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
      }
  }

  // 4. Working Logic
  if (p.state === PersonState.WORKING) {
      p.stateTimer--;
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

  const newPerson: Person = {
    id: `p-${Date.now()}-${Math.random()}`,
    floor: 1,
    x: 0,
    targetFloor: targetRoom.floor,
    waitingAtShaftId: elevatorShaft.id,
    targetX: elevatorShaft.x + 50,
    state: PersonState.WALKING_TO_ELEVATOR,
    stateTimer: 0,
    color: ROOM_STATS[targetRoom.type].color, 
    destinationRoomId: targetRoom.id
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