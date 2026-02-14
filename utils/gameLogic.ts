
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

export const isValidPlacement = (
  state: GameState, 
  x: number, 
  floor: number, 
  tool: ToolType
): { valid: boolean; reason?: string } => {

  // --- DEMOLISH MODE ---
  if (tool === 'DEMOLISH') {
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

  // 2. Collision Check
  // Elevators can overlap rooms. Rooms can overlap elevators.
  // We only care about:
  // a) Two Elevators overlapping (unless extending)
  // b) Two Rooms overlapping

  const elevCollision = state.elevators.find(e => 
    floor >= e.minFloor && floor <= e.maxFloor &&
    !(x + width <= (e.x / CELL_WIDTH) || x >= (e.x / CELL_WIDTH) + ROOM_STATS[RoomType.ELEVATOR_SHAFT].width)
  );

  if (elevCollision) {
    if (type === RoomType.ELEVATOR_SHAFT) {
        if (Math.abs((elevCollision.x / CELL_WIDTH) - x) < 0.1) {
            // Allowed extension
        } else {
            return { valid: false, reason: "Elevator overlap" };
        }
    } 
    // If placing a Room, we ignore elevator collision (allow building behind)
  }

  const roomCollision = state.rooms.find(r => 
    r.floor === floor && 
    !(x + width <= r.x || x >= r.x + r.width)
  );
  
  if (roomCollision) {
      if (type === RoomType.ELEVATOR_SHAFT) {
          // Allowed to build elevator over room
      } else {
          // Room over Room is not allowed
          return { valid: false, reason: "Obstructed by room" };
      }
  }

  // 3. Support Check
  if (floor > 1) {
      const floorBelow = floor - 1;
      
      if (type === RoomType.ELEVATOR_SHAFT) {
          return { valid: true };
      } else {
          for (let checkX = x; checkX < x + width; checkX++) {
              const hasRoomSupport = state.rooms.some(r => 
                  r.floor === floorBelow && 
                  checkX >= r.x && checkX < r.x + r.width
              );

              const hasElevatorSupport = state.elevators.some(e => {
                  const eGridX = Math.round(e.x / CELL_WIDTH);
                  const eWidth = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width;
                  return (
                      floorBelow >= e.minFloor && 
                      floorBelow <= e.maxFloor &&
                      checkX >= eGridX && 
                      checkX < eGridX + eWidth
                  );
              });
              
              if (!hasRoomSupport && !hasElevatorSupport) {
                  return { valid: false, reason: "Must be built on a base" };
              }
          }
      }
  }

  return { valid: true };
};

// --- ROUTING LOGIC ---

type TransportOption = 
  | { type: 'ELEVATOR', shaftX: number } 
  | { type: 'STAIRS', id: string, x: number } 
  | null;

// Helper: Can any single elevator take us from f1 to f2?
function canConnectDirectly(state: GameState, f1: number, f2: number): boolean {
    const minF = Math.min(f1, f2);
    const maxF = Math.max(f1, f2);
    return state.elevators.some(e => 
        e.minFloor <= minF && e.maxFloor >= maxF && // Physical
        e.servicedFloors[f1 - 1] && e.servicedFloors[f2 - 1] // Zoning
    );
}

function findDirectRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
    const floorDiff = Math.abs(targetFloor - currentFloor);
    const direction = targetFloor > currentFloor ? 1 : -1;
    const isGoingUp = direction === 1;

    // --- 1. Evaluate Stairs ---
    // Rule: Stairs are preferred for distances <= 2 floors, acceptable for <= 4, hated for > 4.
    const relevantStairFloor = isGoingUp ? currentFloor : currentFloor - 1;
    const stairsOnFloor = state.rooms.filter(r => r.type === RoomType.STAIRS && r.floor === relevantStairFloor);
    
    let bestStairOption: { id: string, x: number, cost: number } | null = null;

    if (stairsOnFloor.length > 0) {
        // Find closest stair room
        const sortedStairs = stairsOnFloor.map(r => {
             const stairX = (r.x * CELL_WIDTH) + (r.width * CELL_WIDTH / 2);
             const dist = Math.abs(stairX - currentX);
             return { r, dist, x: stairX };
        }).sort((a,b) => a.dist - b.dist);

        const closestStair = sortedStairs[0];
        
        // Cost Formula for Stairs
        const walkCost = closestStair.dist * 3.0; 
        let climbCost = 5000 * floorDiff; 

        if (floorDiff <= 2) {
            climbCost *= 0.1; 
        } else if (floorDiff <= 4) {
            climbCost *= 0.8; 
        } else {
            climbCost *= 4.0; 
        }

        const laziness = 300;

        const totalStairCost = walkCost + climbCost + laziness;

        bestStairOption = { 
            id: closestStair.r.id, 
            x: closestStair.x, 
            cost: totalStairCost
        };
    }

    // --- 2. Evaluate Elevators ---
    
    const minF = Math.min(currentFloor, targetFloor);
    const maxF = Math.max(currentFloor, targetFloor);

    // Find valid shafts that cover the range required AND are zoned for it
    const validShaftsX = Array.from(new Set(state.elevators
        .filter(e => {
             // 1. Physical Connectivity Check
             if (e.minFloor > minF || e.maxFloor < maxF) return false;
             
             // 2. Zoning Check (The car must be allowed to stop at Start AND End)
             const canPickup = e.servicedFloors && e.servicedFloors[minF - 1];
             const canDropoff = e.servicedFloors && e.servicedFloors[maxF - 1];
             
             return canPickup && canDropoff;
        })
        .map(e => e.x)));

    let bestElevatorOption: { shaftX: number, cost: number } | null = null;

    if (validShaftsX.length > 0) {
        let minElevCost = Infinity;
        let bestShaft = -1;

        validShaftsX.forEach(shaftX => {
            const shaftCars = state.elevators.filter(e => Math.abs(e.x - shaftX) < 1);
            const shaftXCenter = shaftX + (ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH / 2);
            const walkDist = Math.abs(shaftXCenter - currentX);

            // Queue Estimate
            const peopleInQueue = state.people.filter(p => 
                p.state === PersonState.WAITING_FOR_ELEVATOR && 
                p.waitingAtShaftX === shaftX && 
                p.floor === currentFloor
            ).length;

            // Wait Time Heuristic
            const walkCost = walkDist * 1.0; 
            let waitPenalty = 1500; 

            // If a car is literally right there and open
            const isCarReady = shaftCars.some(c => c.floor === currentFloor && c.state === ElevatorState.OPEN && c.passengers.length < c.capacity);
            if (isCarReady) waitPenalty = 200;

            const queueCost = peopleInQueue * 600; 
            const reliabilityDiscount = Math.max(1, Math.sqrt(shaftCars.length));
            
            const totalElevCost = walkCost + ((waitPenalty + queueCost) / reliabilityDiscount);

            if (totalElevCost < minElevCost) {
                minElevCost = totalElevCost;
                bestShaft = shaftX;
            }
        });

        if (bestShaft !== -1) {
            bestElevatorOption = { shaftX: bestShaft, cost: minElevCost };
        }
    }

    // --- 3. Final Decision ---

    // If both unavailable
    if (!bestStairOption && !bestElevatorOption) return null;

    // If one unavailable
    if (!bestStairOption) return { type: 'ELEVATOR', shaftX: bestElevatorOption!.shaftX };
    if (!bestElevatorOption) return { type: 'STAIRS', id: bestStairOption.id, x: bestStairOption.x };

    // Compare
    if (bestStairOption.cost < bestElevatorOption.cost) {
        return { type: 'STAIRS', id: bestStairOption.id, x: bestStairOption.x };
    } else {
        return { type: 'ELEVATOR', shaftX: bestElevatorOption!.shaftX };
    }
}

function findRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
    if (currentFloor === targetFloor) return null;

    // 1. Try Direct Route first (Preferred)
    const directOption = findDirectRoute(state, currentFloor, currentX, targetFloor);
    if (directOption) return directOption;

    // 2. Try Multi-Leg Route (Transfer at Lobby/Skylobby)
    // Find all transfer floors (Floors with Lobby or Skylobby)
    const transferFloors = state.rooms
        .filter(r => (r.type === RoomType.LOBBY || r.type === RoomType.SKYLOBBY) && r.floor !== currentFloor && r.floor !== targetFloor)
        .map(r => r.floor);

    // Remove duplicates
    const uniqueTransferFloors = Array.from(new Set(transferFloors));

    // Heuristic: Sort transfer floors by proximity to Target first, then proximity to Current
    // This encourages taking the longest possible first leg towards the destination
    uniqueTransferFloors.sort((a, b) => {
        const distA = Math.abs(targetFloor - a);
        const distB = Math.abs(targetFloor - b);
        return distA - distB;
    });

    for (const tFloor of uniqueTransferFloors) {
        // Can we get from Current -> Transfer?
        const canLeg1 = canConnectDirectly(state, currentFloor, tFloor);
        // Can we get from Transfer -> Target?
        const canLeg2 = canConnectDirectly(state, tFloor, targetFloor);

        if (canLeg1 && canLeg2) {
             // Valid path found: Current -> Transfer -> Target
             // We only return the immediate route (Leg 1)
             // The person will recalculate upon arrival at the Skylobby
             return findDirectRoute(state, currentFloor, currentX, tFloor);
        }
    }

    // No route found
    return null;
}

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
  
  updatedElevators = dispatchElevators(updatedElevators, newState.people);

  // ELEVATOR LOGIC: PHASE 2 - MOVEMENT
  newState.elevators = updatedElevators.map(ev => 
      moveElevator(ev, newState.people)
  );
  
  // PERSON LOGIC
  newState.people = newState.people.map(p => 
      updatePerson(p, newState)
  ).filter(p => p.state !== PersonState.LEAVING || p.x > -100);

  handleSpawning(newState);

  return newState;
};

// --- ELEVATOR DISPATCHER ---

function dispatchElevators(elevators: Elevator[], people: Person[]): Elevator[] {
    // Group requests by Shaft + Direction
    // Key: ShaftX
    // Value: Array of Requests
    const requestsByShaft = new Map<number, Array<{floor: number, direction: 'UP' | 'DOWN', destinations: number[]}>>();

    people.forEach(p => {
        if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftX !== undefined) {
            const list = requestsByShaft.get(p.waitingAtShaftX) || [];
            const dir = p.targetFloor > p.floor ? 'UP' : 'DOWN';
            
            // Find existing request group for this floor/direction
            const existingReq = list.find(r => r.floor === p.floor && r.direction === dir);
            
            if (existingReq) {
                // Add unique destination
                if (!existingReq.destinations.includes(p.targetFloor)) {
                    existingReq.destinations.push(p.targetFloor);
                }
            } else {
                list.push({ floor: p.floor, direction: dir, destinations: [p.targetFloor] });
            }
            requestsByShaft.set(p.waitingAtShaftX, list);
        }
    });

    requestsByShaft.forEach((requests, shaftX) => {
        const shaftCars = elevators.filter(e => Math.abs(e.x - shaftX) < 1);
        
        requests.forEach(req => {
            // Is this floor already a target for any car in this shaft?
            // CHANGE: Only count as "targeted" if the car is actually carrying people there OR is relatively close.
            // This prevents an empty car returning to lobby from blocking a closer car from taking a lobby call.
            const alreadyTargeted = shaftCars.some(e => 
                e.targetFloors.includes(req.floor) && 
                (e.passengers.length > 0 || Math.abs(e.floor - req.floor) <= 5)
            );
            if (alreadyTargeted) return; 

            // Not targeted. Who should take it?
            let bestCandidate: Elevator | null = null;
            let minDistance = Infinity;

            const isCarEligible = (car: Elevator) => {
                // 1. Must service the pickup floor
                if (!car.servicedFloors[req.floor - 1]) return false;
                
                // 2. Must service AT LEAST ONE of the destinations waiting at that floor
                // This prevents Local cars from picking up calls for floors they can't reach in a mixed bank
                if (!req.destinations.some(d => car.servicedFloors[d - 1])) return false;
                
                return true;
            };

            // PRIORITY 1: Moving Cars (The Race Condition Fix)
            // A car moving TOWARDS the request with the SAME direction gets priority.
            shaftCars.forEach(car => {
                if (!isCarEligible(car)) return;

                if (car.state === ElevatorState.MOVING || car.state === ElevatorState.OPEN) {
                    // Check strict alignment
                    if (car.direction === req.direction) {
                        if (req.direction === 'UP' && req.floor >= car.floor && car.passengers.length < car.capacity) {
                            const dist = req.floor - car.floor;
                            if (dist < minDistance) {
                                minDistance = dist;
                                bestCandidate = car;
                            }
                        } else if (req.direction === 'DOWN' && req.floor <= car.floor && car.passengers.length < car.capacity) {
                            const dist = car.floor - req.floor;
                            if (dist < minDistance) {
                                minDistance = dist;
                                bestCandidate = car;
                            }
                        }
                    }
                }
            });

            // PRIORITY 2: Idle Cars
            if (!bestCandidate) {
                shaftCars.forEach(car => {
                    if (!isCarEligible(car)) return;

                    if (car.state === ElevatorState.IDLE && car.passengers.length < car.capacity) {
                        const dist = Math.abs(car.floor - req.floor);
                        if (dist < minDistance) {
                            minDistance = dist;
                            bestCandidate = car;
                        }
                    }
                });
            }

            // Assign
            if (bestCandidate) {
                (bestCandidate as Elevator).targetFloors.push(req.floor);
            }
        });
    });

    return elevators;
}

// --- ELEVATOR MOVEMENT LOGIC ---

function moveElevator(ev: Elevator, allPeople: Person[]): Elevator {
  // 1. Internal Passengers - Add their destinations
  ev.passengers.forEach(pId => {
      const person = allPeople.find(p => p.id === pId);
      if (person && !ev.targetFloors.includes(person.targetFloor)) {
          // Verify we can actually go there? (Assume board logic handled it, but safe to add)
          ev.targetFloors.push(person.targetFloor);
      }
  });

  const currentFloorExact = (ev.currentY / FLOOR_HEIGHT_PX) + 1;
  const currentFloorInt = Math.round(currentFloorExact);

  // 2. State Machine

  // STATE: OPEN
  if (ev.state === ElevatorState.OPEN) {
      ev.doorTimer++;
      const hasPassengers = ev.passengers.length > 0;
      const baseTime = hasPassengers ? (DOOR_TIME / 2) : DOOR_TIME;

      if (ev.doorTimer > baseTime) {
          ev.targetFloors = ev.targetFloors.filter(f => f !== currentFloorInt);
          
          if (ev.targetFloors.length > 0) {
              const above = ev.targetFloors.some(f => f > currentFloorInt);
              const below = ev.targetFloors.some(f => f < currentFloorInt);

              if (ev.direction === 'UP' && above) {
                  ev.state = ElevatorState.MOVING;
              } else if (ev.direction === 'DOWN' && below) {
                  ev.state = ElevatorState.MOVING;
              } else {
                  // Fallback: If no targets in current direction, go IDLE to pick new direction
                  ev.state = ElevatorState.IDLE;
                  ev.idleTimer = 0; // Explicit reset
              }
          } else {
              ev.state = ElevatorState.IDLE;
              ev.idleTimer = 0; // Explicit reset
          }
          ev.doorTimer = 0;
      }
      return ev;
  }

  // STATE: IDLE
  if (ev.state === ElevatorState.IDLE) {
      if (ev.targetFloors.length > 0) {
          // Smart Direction Logic: Prefer continuing in current direction
          let nextFloor = -1;
          
          if (ev.direction === 'UP') {
              const above = ev.targetFloors.filter(f => f > currentFloorInt).sort((a,b) => a - b);
              if (above.length > 0) nextFloor = above[0];
          } else if (ev.direction === 'DOWN') {
              const below = ev.targetFloors.filter(f => f < currentFloorInt).sort((a,b) => b - a);
              if (below.length > 0) nextFloor = below[0];
          }

          if (nextFloor === -1) {
              // No targets in current direction, find nearest global
               nextFloor = ev.targetFloors.sort((a,b) => Math.abs(a - currentFloorInt) - Math.abs(b - currentFloorInt))[0];
          }
          
          if (nextFloor === currentFloorInt) {
               ev.state = ElevatorState.OPEN;
               ev.doorTimer = 0;
          } else {
               ev.direction = nextFloor > currentFloorInt ? 'UP' : 'DOWN';
               ev.state = ElevatorState.MOVING;
          }
          ev.idleTimer = 0;
          return ev;
      }

      // Return Home
      ev.idleTimer++;
      const validReturn = (ev.returnFloor >= ev.minFloor && ev.returnFloor <= ev.maxFloor) ? ev.returnFloor : ev.minFloor;
      
      if (ev.floor === validReturn) {
          ev.idleTimer = 0;
          ev.direction = 'IDLE';
      } else if (ev.idleTimer > ELEVATOR_RETURN_TICKS) {
          if (!ev.targetFloors.includes(validReturn)) {
              ev.targetFloors.push(validReturn);
          }
          ev.idleTimer = 0;
      } else {
          ev.direction = 'IDLE';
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
          ev.idleTimer = 0; // Explicit reset
      }

      ev.currentY = nextY;
      ev.floor = Math.round((ev.currentY / FLOOR_HEIGHT_PX) + 1);

      if (hitFloor) {
          if (ev.targetFloors.includes(floorHit)) {
              ev.state = ElevatorState.OPEN;
              ev.doorTimer = 0;
          }
      }
  }

  return ev;
}

// --- PERSON LOGIC ---

function updatePerson(p: Person, state: GameState): Person {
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
