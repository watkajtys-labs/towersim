
import { GameState, RoomType, PersonState, ElevatorState } from '../types';
import { ROOM_STATS, CELL_WIDTH } from '../constants';

export type TransportOption = 
  | { type: 'ELEVATOR', shaftX: number, targetFloor: number } 
  | { type: 'STAIRS', id: string, x: number, targetFloor: number } 
  | null;

// Helper: Can any single elevator take us from f1 to f2?
export function canConnectDirectly(state: GameState, f1: number, f2: number): boolean {
    const minF = Math.min(f1, f2);
    const maxF = Math.max(f1, f2);
    return state.elevators.some(e => 
        e.minFloor <= minF && e.maxFloor >= maxF && // Physical
        e.servicedFloors[f1 - 1] && e.servicedFloors[f2 - 1] // Zoning
    );
}

export function findDirectRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
    const floorDiff = Math.abs(targetFloor - currentFloor);
    const direction = targetFloor > currentFloor ? 1 : -1;
    const isGoingUp = direction === 1;

    // --- 1. Evaluate Stairs ---
    // Rule: Stairs are preferred for distances <= 2 floors, acceptable for <= 4, hated for > 4.
    const relevantStairFloor = isGoingUp ? currentFloor : currentFloor - 1;
    const stairsOnFloor = state.rooms.filter(r => r.type === RoomType.STAIRS && r.floor === relevantStairFloor);
    
    let bestStairOption: { id: string, x: number, cost: number, targetFloor: number } | null = null;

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
            cost: totalStairCost,
            targetFloor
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

    let bestElevatorOption: { shaftX: number, cost: number, targetFloor: number } | null = null;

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
            bestElevatorOption = { shaftX: bestShaft, cost: minElevCost, targetFloor };
        }
    }

    // --- 3. Final Decision ---

    // If both unavailable
    if (!bestStairOption && !bestElevatorOption) return null;

    // If one unavailable
    if (!bestStairOption) return { type: 'ELEVATOR', shaftX: bestElevatorOption!.shaftX, targetFloor };
    if (!bestElevatorOption) return { type: 'STAIRS', id: bestStairOption.id, x: bestStairOption.x, targetFloor };

    // Compare
    if (bestStairOption.cost < bestElevatorOption.cost) {
        return { type: 'STAIRS', id: bestStairOption.id, x: bestStairOption.x, targetFloor };
    } else {
        return { type: 'ELEVATOR', shaftX: bestElevatorOption!.shaftX, targetFloor };
    }
}

export function findRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
    if (currentFloor === targetFloor) return null;

    // 1. Try Direct Route first (Preferred)
    const directOption = findDirectRoute(state, currentFloor, currentX, targetFloor);
    if (directOption) return directOption;

    // 2. BFS to find a path of transfers
    // Edges are defined by whether we can connect directly between two floors via elevator or stairs.
    const visited = new Set<number>();
    // Queue stores: [current_floor, first_transfer_floor]
    // If it's the first step from origin, first_transfer_floor is the neighbor
    const queue: { floor: number, firstLegTarget: number }[] = [];
    
    visited.add(currentFloor);

    // Get all valid floors in the building
    const maxBuildingFloor = Math.max(...state.rooms.map(r => r.floor), ...state.elevators.map(e => e.maxFloor), 1);
    const minBuildingFloor = Math.min(...state.rooms.map(r => r.floor), ...state.elevators.map(e => e.minFloor), 1);

    // Helper to get connected floors
    const getConnected = (f: number): number[] => {
        const connected = [];
        for (let i = minBuildingFloor; i <= maxBuildingFloor; i++) {
            if (i === f) continue;
            // Check elevators
            if (canConnectDirectly(state, f, i)) {
                connected.push(i);
                continue;
            }
            // Check stairs (stairs connect adjacent floors)
            const minF = Math.min(f, i);
            const maxF = Math.max(f, i);
            if (maxF - minF === 1) {
                const stairFloor = maxF === f ? minF : f;
                if (state.rooms.some(r => r.type === RoomType.STAIRS && r.floor === stairFloor)) {
                    connected.push(i);
                }
            }
        }
        return connected;
    };

    const initialConnected = getConnected(currentFloor);
    for (const neighbor of initialConnected) {
        if (neighbor === targetFloor) {
            // Direct route handles this, but just in case
            return findDirectRoute(state, currentFloor, currentX, neighbor);
        }
        visited.add(neighbor);
        queue.push({ floor: neighbor, firstLegTarget: neighbor });
    }

    let bfsIndex = 0;
    while (bfsIndex < queue.length) {
        const { floor: currentF, firstLegTarget } = queue[bfsIndex++];
        
        const connected = getConnected(currentF);
        for (const neighbor of connected) {
            if (neighbor === targetFloor) {
                // Reached destination, the first leg to take is `firstLegTarget`
                return findDirectRoute(state, currentFloor, currentX, firstLegTarget);
            }
            if (!visited.has(neighbor)) {
                visited.add(neighbor);
                queue.push({ floor: neighbor, firstLegTarget });
            }
        }
    }

    // No route found
    return null;
}
