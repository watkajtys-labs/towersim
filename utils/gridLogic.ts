
import { GameState, ToolType, RoomType } from '../types';
import { ROOM_STATS, TOWER_WIDTH_CELLS, MAX_FLOORS, CELL_WIDTH } from '../constants';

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
