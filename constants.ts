
import { RoomType } from './types';

export const CELL_WIDTH = 40;
export const CELL_HEIGHT = 40; // Pixel height of one floor
export const FLOOR_HEIGHT_PX = 40;
export const MAX_FLOORS = 50;
export const GROUND_FLOOR = 1;

export const TOWER_WIDTH_CELLS = 40;
export const TOWER_WIDTH_PX = TOWER_WIDTH_CELLS * CELL_WIDTH;

export const GAME_TICK_MS = 33; // ~30 FPS

// Room Costs and Stats
export const ROOM_STATS: Record<RoomType, { 
  cost: number; 
  width: number; 
  name: string; 
  income: number; 
  color: string;
  capacity: number;
}> = {
  [RoomType.LOBBY]: { cost: 0, width: 40, name: 'Lobby', income: 0, color: '#a0a0a0', capacity: 100 },
  [RoomType.SKYLOBBY]: { cost: 500, width: 4, name: 'Skylobby', income: 0, color: '#808090', capacity: 50 },
  [RoomType.ELEVATOR_SHAFT]: { cost: 2000, width: 1, name: 'Elevator', income: -50, color: '#505050', capacity: 20 },
  [RoomType.OFFICE]: { cost: 1000, width: 4, name: 'Office', income: 150, color: '#e0e0ff', capacity: 6 },
  [RoomType.CONDO]: { cost: 8000, width: 6, name: 'Condo', income: 50, color: '#ffe0e0', capacity: 4 },
  [RoomType.RETAIL]: { cost: 3000, width: 5, name: 'Shop', income: 300, color: '#e0ffe0', capacity: 10 },
  [RoomType.STAIRS]: { cost: 500, width: 2, name: 'Stairs', income: -10, color: '#999999', capacity: 50 },
};

export const ELEVATOR_SPEED = 10.0; // Snappy movement
export const PERSON_SPEED = 6.0; // Fast walking
export const DOOR_TIME = 20; // Short wait
export const WORK_TIME = 500; // Ticks to stay in office
export const ELEVATOR_RETURN_TICKS = 10; // ~0.3 seconds before returning to lobby (Very fast)
export const STAIR_TIME = 60; // Ticks to climb one floor