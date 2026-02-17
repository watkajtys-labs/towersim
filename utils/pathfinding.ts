
import { GameState, RoomType, PersonState, ElevatorState } from '../types';
import { ROOM_STATS, CELL_WIDTH } from '../constants';

export type TransportOption = 
  | { type: 'ELEVATOR', shaftX: number } 
  | { type: 'STAIRS', id: string, x: number } 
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

export function findRoute(state: GameState, currentFloor: number, currentX: number, targetFloor: number): TransportOption {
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
