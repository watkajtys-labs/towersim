
import { Elevator, Person, PersonState, ElevatorState, ElevatorMode } from '../types';
import { MAX_FLOORS, DOOR_TIME_MS, ELEVATOR_SPEED, FLOOR_HEIGHT_PX, ELEVATOR_RETURN_MS } from '../constants';

export function dispatchElevators(elevators: Elevator[], people: Person[], hour: number): void {
    // Group requests by Shaft + Direction
    const requestsByShaft = new Map<number, Array<{floor: number, direction: 'UP' | 'DOWN', destinations: number[]}>>();

    // 1. Analyze People Waiting
    for (const p of people) {
        if (p.state === PersonState.WAITING_FOR_ELEVATOR && p.waitingAtShaftX !== undefined) {
            let list = requestsByShaft.get(p.waitingAtShaftX);
            if (!list) {
                list = [];
                requestsByShaft.set(p.waitingAtShaftX, list);
            }

            const dir = p.targetFloor > p.floor ? 'UP' : 'DOWN';
            
            const existingReq = list.find(r => r.floor === p.floor && r.direction === dir);
            
            if (existingReq) {
                if (!existingReq.destinations.includes(p.targetFloor)) {
                    existingReq.destinations.push(p.targetFloor);
                }
            } else {
                list.push({ floor: p.floor, direction: dir, destinations: [p.targetFloor] });
            }
        }
    }

    // 2. Assign Tasks
    requestsByShaft.forEach((requests, shaftX) => {
        // We filter to find cars in this shaft, but we are modifying the original objects
        // because 'elevators' is an array of references.
        const shaftCars = elevators.filter(e => Math.abs(e.x - shaftX) < 1);
        
        for (const req of requests) {
            // Check if handled
            const alreadyTargeted = shaftCars.some(e => {
                const isFull = e.passengers.length >= e.capacity;
                if (isFull) return false;

                const isVisiting = e.targetFloors.includes(req.floor);
                const isHereAndOpen = e.floor === req.floor && (e.state === ElevatorState.OPEN || e.state === ElevatorState.OPENING);
                return (isVisiting || isHereAndOpen);
            });
            
            if (alreadyTargeted) continue; 

            // Not targeted. Find best candidate.
            let bestCandidate: Elevator | null = null;
            let minCost = Infinity;

            for (const car of shaftCars) {
                // Eligibility Checks
                if (!car.servicedFloors[req.floor - 1]) continue;
                if (!req.destinations.some(d => car.servicedFloors[d - 1])) continue;
                if (car.passengers.length >= car.capacity) continue;
                
                let cost = Infinity;
                const mode = car.schedule ? car.schedule[hour] : ElevatorMode.NORMAL;

                // --- SCORING ALGORITHM ---
                const dist = Math.abs(car.floor - req.floor);
                
                if (car.state === ElevatorState.IDLE) {
                    cost = dist;
                    if (car.passengers.length > 0) cost += 5;
                } else if (car.state === ElevatorState.MOVING || car.state === ElevatorState.OPEN) {
                     if (car.direction === req.direction) {
                         if (req.direction === 'UP' && req.floor >= car.floor) {
                             cost = (req.floor - car.floor);
                         } else if (req.direction === 'DOWN' && req.floor <= car.floor) {
                             cost = (car.floor - req.floor);
                         } else {
                             cost = dist + 50;
                         }
                     } else {
                         cost = dist + 100;
                     }
                }

                if (car.passengers.length >= car.capacity) {
                    cost += 2000;
                } else {
                    cost += (car.passengers.length * 5);
                }

                // Modes
                if (mode === ElevatorMode.UP_PEAK) {
                    if (req.direction === 'DOWN') continue; 
                    if (req.direction === 'UP') {
                        if (req.floor === 1) cost -= 2000;
                        else cost += 500;
                    }
                } else if (mode === ElevatorMode.DOWN_PEAK) {
                    if (req.direction === 'UP') continue;
                    if (req.direction === 'DOWN') cost -= 2000;
                }

                if (cost < minCost) {
                    minCost = cost;
                    bestCandidate = car;
                }
            }

            // Assign (Mutation)
            if (bestCandidate) {
                bestCandidate.targetFloors.push(req.floor);
            }
        }
    });
}

export function moveElevator(ev: Elevator, allPeople: Person[], hour: number, deltaTime: number): void {
  // 1. Full Car Bypass Logic
  if (ev.passengers.length >= ev.capacity) {
      const dropOffs = new Set<number>();
      for (const pid of ev.passengers) {
          const p = allPeople.find(person => person.id === pid);
          if (p) dropOffs.add(p.targetFloor);
      }
      // Mutation: Replace array
      ev.targetFloors = ev.targetFloors.filter(f => dropOffs.has(f));
  }

  // 2. Internal Passengers Redundancy
  for (const pId of ev.passengers) {
      const person = allPeople.find(p => p.id === pId);
      if (person && !ev.targetFloors.includes(person.targetFloor)) {
          ev.targetFloors.push(person.targetFloor);
      }
  }

  const currentFloorExact = (ev.currentY / FLOOR_HEIGHT_PX) + 1;
  const currentFloorInt = Math.round(currentFloorExact);

  // 3. State Machine

  // STATE: OPEN
  if (ev.state === ElevatorState.OPEN) {
      ev.doorTimer += deltaTime;
      const hasPassengers = ev.passengers.length > 0;
      const isFull = ev.passengers.length >= ev.capacity;
      
      let baseTime = DOOR_TIME_MS;
      if (isFull) baseTime = 165; // ~5 ticks
      else if (hasPassengers) baseTime = DOOR_TIME_MS / 2;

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
                  ev.state = ElevatorState.IDLE;
                  ev.idleTimer = 0;
              }
          } else {
              ev.state = ElevatorState.IDLE;
              ev.idleTimer = 0;
          }
          ev.doorTimer = 0;
      }
      return;
  }

  // STATE: IDLE
  if (ev.state === ElevatorState.IDLE) {
      const peopleWaitingHere = allPeople.some(p => 
          p.state === PersonState.WAITING_FOR_ELEVATOR &&
          p.floor === currentFloorInt &&
          Math.abs(p.waitingAtShaftX - ev.x) < 1 &&
          ev.passengers.length < ev.capacity
      );
      
      if (peopleWaitingHere) {
          ev.state = ElevatorState.OPEN;
          ev.doorTimer = 0;
          return;
      }

      if (ev.targetFloors.length > 0) {
          let nextFloor = -1;
          
          if (ev.direction === 'UP') {
              const above = ev.targetFloors.filter(f => f > currentFloorInt).sort((a,b) => a - b);
              if (above.length > 0) nextFloor = above[0];
          } else if (ev.direction === 'DOWN') {
              const below = ev.targetFloors.filter(f => f < currentFloorInt).sort((a,b) => b - a);
              if (below.length > 0) nextFloor = below[0];
          }

          if (nextFloor === -1) {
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
          return;
      }

      // Return Home Logic
      ev.idleTimer += deltaTime;
      
      const mode = ev.schedule ? ev.schedule[hour] : ElevatorMode.NORMAL;
      let effectiveReturnFloor = ev.returnFloor;

      if (mode === ElevatorMode.UP_PEAK) {
          effectiveReturnFloor = ev.servicedFloors.findIndex(s => s) + 1;
      } else if (mode === ElevatorMode.DOWN_PEAK) {
          for (let i = MAX_FLOORS - 1; i >= 0; i--) {
              if (ev.servicedFloors[i]) {
                  effectiveReturnFloor = i + 1;
                  break;
              }
          }
      }

      const validReturn = Math.max(ev.minFloor, Math.min(ev.maxFloor, effectiveReturnFloor));
      
      if (ev.floor === validReturn) {
          ev.idleTimer = 0;
          ev.direction = 'IDLE';
      } else if (ev.idleTimer > ELEVATOR_RETURN_MS) {
          if (!ev.targetFloors.includes(validReturn)) {
              ev.targetFloors.push(validReturn);
          }
          ev.idleTimer = 0;
      } else {
          ev.direction = 'IDLE';
      }
      return;
  }

  // STATE: MOVING
  if (ev.state === ElevatorState.MOVING) {
      let nextY = ev.currentY;
      let hitFloor = false;
      let floorHit = -1;

      let moveDist = (ELEVATOR_SPEED * deltaTime) / 1000;

      if (ev.direction === 'UP') {
          nextY += moveDist;
          const currentFloorIndex = Math.floor(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.floor(nextY / FLOOR_HEIGHT_PX);
          if (nextFloorIndex > currentFloorIndex) {
              hitFloor = true;
              floorHit = nextFloorIndex + 1;
              nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else if (ev.direction === 'DOWN') {
          nextY -= moveDist;
          const currentFloorIndex = Math.ceil(ev.currentY / FLOOR_HEIGHT_PX);
          const nextFloorIndex = Math.ceil(nextY / FLOOR_HEIGHT_PX);
          if (nextFloorIndex < currentFloorIndex) {
               hitFloor = true;
               floorHit = nextFloorIndex + 1; 
               nextY = (floorHit - 1) * FLOOR_HEIGHT_PX;
          }
      } else {
          ev.state = ElevatorState.IDLE;
          ev.idleTimer = 0;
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
}
