
import { Elevator, Person, PersonState, ElevatorState, ElevatorMode, RoomType } from '../types';
import { MAX_FLOORS, DOOR_TIME, ELEVATOR_SPEED, FLOOR_HEIGHT_PX, ELEVATOR_RETURN_TICKS } from '../constants';

export function dispatchElevators(elevators: Elevator[], people: Person[], hour: number): Elevator[] {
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
            // Check if any car is already handling this floor.
            // A car is handling it if:
            // 1. It has the floor in targetFloors AND is NOT full
            // 2. OR it is currently AT the floor and OPEN/OPENING AND is NOT full
            const alreadyTargeted = shaftCars.some(e => {
                const isFull = e.passengers.length >= e.capacity;
                if (isFull) return false; // A full car cannot claim to be "handling" new pickups

                const isVisiting = e.targetFloors.includes(req.floor);
                const isHereAndOpen = e.floor === req.floor && (e.state === ElevatorState.OPEN || e.state === ElevatorState.OPENING);
                return (isVisiting || isHereAndOpen);
            });
            
            if (alreadyTargeted) return; 

            // Not targeted. Who should take it?
            let bestCandidate: Elevator | null = null;
            let minCost = Infinity;

            const isCarEligible = (car: Elevator) => {
                // 1. Must service the pickup floor
                if (!car.servicedFloors[req.floor - 1]) return false;
                
                // 2. Must service AT LEAST ONE of the destinations waiting at that floor
                if (!req.destinations.some(d => car.servicedFloors[d - 1])) return false;
                
                // 3. Capacity Check: If full, cannot accept NEW pickup tasks
                if (car.passengers.length >= car.capacity) return false;
                
                return true;
            };

            shaftCars.forEach(car => {
                if (!isCarEligible(car)) return;
                
                let cost = Infinity;
                const mode = car.schedule ? car.schedule[hour] : ElevatorMode.NORMAL;

                // --- SCORING ALGORITHM ---
                
                // Base Cost: Distance
                const dist = Math.abs(car.floor - req.floor);
                
                // 1. Status Based Costs
                if (car.state === ElevatorState.IDLE) {
                    cost = dist; // Cheapest
                    if (car.passengers.length > 0) cost += 5; // Slight penalty if waiting for door close
                } else if (car.state === ElevatorState.MOVING || car.state === ElevatorState.OPEN) {
                     // If moving towards...
                     if (car.direction === req.direction) {
                         // Correct direction
                         if (req.direction === 'UP' && req.floor >= car.floor) {
                             cost = (req.floor - car.floor); // Very cheap, it's on the way
                         } else if (req.direction === 'DOWN' && req.floor <= car.floor) {
                             cost = (car.floor - req.floor);
                         } else {
                             // Passed it? Expensive loop around.
                             cost = dist + 50;
                         }
                     } else {
                         // Opposite direction? Very expensive.
                         cost = dist + 100;
                     }
                }

                // 2. Capacity Penalty
                if (car.passengers.length >= car.capacity) {
                    cost += 2000; // Just in case eligible check passed somehow
                } else {
                    cost += (car.passengers.length * 5); // Preference for empty cars to load balance
                }

                // 3. MODE SPECIFIC MODIFIERS (THE SIMTOWER LOGIC)
                if (mode === ElevatorMode.UP_PEAK) {
                    if (req.direction === 'DOWN') {
                        // UP_PEAK aggressively ignores down calls
                        // We return here to ensure no assignment happens.
                        return; 
                    } 
                    if (req.direction === 'UP') {
                        if (req.floor === 1) {
                             // PRIMARY OBJECTIVE: Clear the Lobby
                             cost -= 2000;
                        } else {
                             // Inter-floor up travel? Allowed but deprioritized
                             cost += 500;
                        }
                    }
                } else if (mode === ElevatorMode.DOWN_PEAK) {
                    if (req.direction === 'UP') {
                        // DOWN_PEAK aggressively ignores up calls
                        return;
                    } 
                    if (req.direction === 'DOWN') {
                        // PRIMARY OBJECTIVE: Clear upper floors
                        cost -= 2000;
                    }
                }

                if (cost < minCost) {
                    minCost = cost;
                    bestCandidate = car;
                }
            });

            // Assign
            if (bestCandidate) {
                (bestCandidate as Elevator).targetFloors.push(req.floor);
            }
        });
    });

    return elevators;
}

export function moveElevator(ev: Elevator, allPeople: Person[], hour: number): Elevator {
  // 1. Full Car Bypass Logic (SimTower Express Mode)
  // If capacity reached, purge all targets that aren't drop-offs.
  if (ev.passengers.length >= ev.capacity) {
      const dropOffs = new Set(ev.passengers.map(pid => {
          const p = allPeople.find(person => person.id === pid);
          return p ? p.targetFloor : -1;
      }));
      
      // Filter the target list to ONLY include floors people inside want to go to.
      // This effectively "cancels" any pickup calls this elevator had accepted.
      // The Dispatcher will see these unserved calls next tick and re-assign them to a non-full elevator.
      ev.targetFloors = ev.targetFloors.filter(f => dropOffs.has(f));
  }

  // 2. Internal Passengers - Add their destinations (Redundancy check)
  ev.passengers.forEach(pId => {
      const person = allPeople.find(p => p.id === pId);
      if (person && !ev.targetFloors.includes(person.targetFloor)) {
          ev.targetFloors.push(person.targetFloor);
      }
  });

  const currentFloorExact = (ev.currentY / FLOOR_HEIGHT_PX) + 1;
  const currentFloorInt = Math.round(currentFloorExact);

  // 3. State Machine

  // STATE: OPEN
  if (ev.state === ElevatorState.OPEN) {
      ev.doorTimer++;
      const hasPassengers = ev.passengers.length > 0;
      const isFull = ev.passengers.length >= ev.capacity;
      
      let baseTime = DOOR_TIME;
      
      // Express departure if full
      if (isFull) baseTime = 5; 
      else if (hasPassengers) baseTime = DOOR_TIME / 2;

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
      // 0. Passive Pickup Logic: If people are waiting here, open doors automatically
      // This fixes the issue where a second car sitting at a floor wouldn't open
      const peopleWaitingHere = allPeople.some(p => 
          p.state === PersonState.WAITING_FOR_ELEVATOR &&
          p.floor === currentFloorInt &&
          Math.abs(p.waitingAtShaftX - ev.x) < 1 && // Same shaft
          ev.passengers.length < ev.capacity
      );
      
      if (peopleWaitingHere) {
          ev.state = ElevatorState.OPEN;
          ev.doorTimer = 0;
          return ev;
      }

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

      // Return Home Logic
      ev.idleTimer++;
      
      const mode = ev.schedule ? ev.schedule[hour] : ElevatorMode.NORMAL;
      let effectiveReturnFloor = ev.returnFloor;

      if (mode === ElevatorMode.UP_PEAK) {
          // Return to lowest serviced floor (usually Lobby)
          effectiveReturnFloor = ev.servicedFloors.findIndex(s => s) + 1;
      } else if (mode === ElevatorMode.DOWN_PEAK) {
          // Return to highest serviced floor (SimTower behavior: Wait at top)
          for (let i = MAX_FLOORS - 1; i >= 0; i--) {
              if (ev.servicedFloors[i]) {
                  effectiveReturnFloor = i + 1;
                  break;
              }
          }
      }

      // Clamp to valid range
      const validReturn = Math.max(ev.minFloor, Math.min(ev.maxFloor, effectiveReturnFloor));
      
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
