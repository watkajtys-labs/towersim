
export enum RoomType {
  LOBBY = 'LOBBY',
  SKYLOBBY = 'SKYLOBBY',
  OFFICE = 'OFFICE',
  CONDO = 'CONDO',
  RETAIL = 'RETAIL',
  ELEVATOR_SHAFT = 'ELEVATOR_SHAFT',
  STAIRS = 'STAIRS',
}

export type ToolType = RoomType | 'DEMOLISH';

export enum PersonState {
  IDLE = 'IDLE',
  WALKING_TO_ELEVATOR = 'WALKING_TO_ELEVATOR',
  WAITING_FOR_ELEVATOR = 'WAITING_FOR_ELEVATOR',
  RIDING_ELEVATOR = 'RIDING_ELEVATOR',
  WALKING_TO_ROOM = 'WALKING_TO_ROOM',
  WORKING = 'WORKING',
  LEAVING = 'LEAVING',
  WALKING_TO_STAIRS = 'WALKING_TO_STAIRS',
  USING_STAIRS = 'USING_STAIRS',
}

export enum ElevatorState {
  IDLE = 'IDLE',
  MOVING = 'MOVING',
  OPENING = 'OPENING',
  OPEN = 'OPEN',
  CLOSING = 'CLOSING',
}

export enum ElevatorMode {
  NORMAL = 'NORMAL',
  UP_PEAK = 'UP_PEAK',     // Morning Rush: Prioritize LOBBY pickup, Return to LOBBY
  DOWN_PEAK = 'DOWN_PEAK', // Evening Rush: Prioritize DOWN traffic, Return to TOP
}

export interface Coordinates {
  x: number;
  y: number; // Floor number essentially (visualized as y)
}

export interface Room {
  id: string;
  type: RoomType;
  floor: number;
  x: number; // Grid X
  width: number;
  occupants: string[]; // Person IDs
}

export interface Person {
  id: string;
  floor: number;
  prevFloor?: number; // Added for interpolation
  x: number; // Pixel X position within the floor
  prevX?: number; // Added for interpolation
  targetFloor: number;
  targetX: number;
  state: PersonState;
  stateTimer: number; // For waiting/working durations
  prevStateTimer?: number; // Added for interpolation
  elevatorId?: string; // If riding
  color: string; // Current display color (changes with stress)
  baseColor: string; // Original shirt color
  destinationRoomId?: string;
  waitingAtShaftX?: number; // Which shaft (X coord) are they queuing for
  waitingTick: number; // How long have they been waiting for an elevator
  usingStairId?: string; // ID of the stair room they are using
}

export interface Elevator {
  id: string;
  x: number; // Grid X position of the shaft
  currentY: number; // Pixel Y position (smooth movement)
  prevCurrentY?: number; // Added for interpolation
  floor: number; // Discrete floor
  targetFloors: number[]; // Queue of floors to visit
  state: ElevatorState;
  direction: 'UP' | 'DOWN' | 'IDLE'; // Crucial for SimTower logic
  passengers: string[]; // Person IDs
  doorTimer: number;
  capacity: number;
  maxFloor: number;
  minFloor: number;
  returnFloor: number; // Floor to return to when idle (Default)
  idleTimer: number; // Ticks spent idle
  servicedFloors: boolean[]; // Index 0 = Floor 1. True if this car stops at this floor.
  schedule: ElevatorMode[]; // Array of 24 modes, one for each hour of the day
}

export interface GameState {
  money: number;
  time: number; // Game ticks
  day: number;
  hour: number;
  rooms: Room[];
  people: Person[];
  elevators: Elevator[];
  floorsCount: number;
  selectedTool: ToolType | null;
  cameraY: number; // Scroll position
}
