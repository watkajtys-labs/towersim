import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  GameState, 
  RoomType, 
  ElevatorState, 
  Room, 
  Elevator 
} from './types';
import { 
  CELL_WIDTH, 
  MAX_FLOORS, 
  ROOM_STATS, 
  TOWER_WIDTH_CELLS,
  FLOOR_HEIGHT_PX,
  GAME_TICK_MS
} from './constants';
import { tickGame } from './utils/gameLogic';
import TowerView from './components/TowerView';
import Controls from './components/Controls';

const INITIAL_STATE: GameState = {
  money: 50000,
  time: 0,
  day: 1,
  hour: 8,
  rooms: [
    { 
      id: 'lobby-1', 
      type: RoomType.LOBBY, 
      floor: 1, 
      x: 0, 
      width: TOWER_WIDTH_CELLS, 
      occupants: [] 
    }
  ],
  people: [],
  elevators: [],
  floorsCount: 1,
  selectedTool: null,
  cameraY: 0
};

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(INITIAL_STATE);
  const [hoverGrid, setHoverGrid] = useState<{x: number, y: number}>({x: -1, y: -1});
  const gameLoopRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Game Loop
  useEffect(() => {
    gameLoopRef.current = setInterval(() => {
      setGameState(prevState => tickGame(prevState));
    }, GAME_TICK_MS);

    return () => {
      if (gameLoopRef.current) clearInterval(gameLoopRef.current);
    };
  }, []);

  // Initial Scroll to Lobby (Bottom)
  useEffect(() => {
    if (scrollContainerRef.current) {
        // Scroll to bottom to show Lobby (Ground Floor)
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, []);

  // Build Action
  const handlePlaceRoom = (x: number, floor: number) => {
    const { selectedTool, money, rooms, elevators } = gameState;
    if (!selectedTool) return;

    const stats = ROOM_STATS[selectedTool];
    if (money < stats.cost) return;

    // Validation
    if (floor > MAX_FLOORS || floor < 1) return;
    
    // Check collision
    const proposedX = x;
    const proposedWidth = stats.width;
    
    // Check boundary
    if (proposedX + proposedWidth > TOWER_WIDTH_CELLS) return;

    // Check overlap with existing rooms on this floor
    const overlap = rooms.find(r => 
      r.floor === floor && 
      !(proposedX + proposedWidth <= r.x || proposedX >= r.x + r.width)
    );
    // Check overlap with elevators (elevators take up space on ALL floors they span? 
    // Simplified: Elevators are just objects. We check shaft x intersection.)
    const elevatorOverlap = elevators.find(e => 
        e.minFloor <= floor && e.maxFloor >= floor &&
        Math.abs(e.x - (proposedX * CELL_WIDTH)) < 40 // Rough check
    );

    if (overlap && selectedTool !== RoomType.ELEVATOR_SHAFT) return; // Cant build room over room
    // Allow connecting elevator shafts vertically (extending)
    
    // Deduct money
    let newMoney = money - stats.cost;
    let newRooms = [...rooms];
    let newElevators = [...elevators];

    if (selectedTool === RoomType.ELEVATOR_SHAFT) {
        // Special logic for elevators
        // Check if there is an elevator shaft directly below or above to extend
        const existingShaft = elevators.find(e => Math.abs(e.x - (proposedX * CELL_WIDTH)) < 5);
        
        if (existingShaft) {
            // Extend existing
            const newMax = Math.max(existingShaft.maxFloor, floor);
            const newMin = Math.min(existingShaft.minFloor, floor);
            
            // Only allow contiguous extension for simplicity in this version? 
            // Or just update bounds.
            
            newElevators = newElevators.map(e => {
                if (e.id === existingShaft.id) {
                    return { ...e, maxFloor: newMax, minFloor: newMin };
                }
                return e;
            });
        } else {
            // New Shaft
            const newElevator: Elevator = {
                id: `elev-${Date.now()}`,
                x: proposedX * CELL_WIDTH,
                currentY: (floor - 1) * FLOOR_HEIGHT_PX,
                floor: floor,
                targetFloors: [],
                state: ElevatorState.IDLE,
                direction: 'IDLE',
                passengers: [],
                doorTimer: 0,
                capacity: stats.capacity,
                minFloor: floor,
                maxFloor: floor,
                returnFloor: 1, // Default to lobby
                idleTimer: 0
            };
            newElevators.push(newElevator);
        }
    } else {
        // Standard Room
        const newRoom: Room = {
            id: `room-${Date.now()}`,
            type: selectedTool,
            floor,
            x: proposedX,
            width: proposedWidth,
            occupants: []
        };
        newRooms.push(newRoom);
    }
    
    // Update Floor Count
    const maxRoomFloor = Math.max(...newRooms.map(r => r.floor), ...newElevators.map(e => e.maxFloor));

    setGameState(prev => ({
        ...prev,
        money: newMoney,
        rooms: newRooms,
        elevators: newElevators,
        floorsCount: maxRoomFloor,
        // Deselect tool to prevent accidental spam
        selectedTool: prev.selectedTool // keep selected for ease of building
    }));
  };

  const setHover = useCallback((x: number, y: number) => {
    setHoverGrid({x, y});
  }, []);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#404040]">
        
      {/* Scrollable Viewport */}
      {/* Padded to accommodate fixed sidebar (left) and bars (top/bottom) */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-auto relative pb-8 pt-10 pl-40"
      >
          {/* Centering Wrapper */}
          <div className="min-w-[1200px] min-h-[2000px] flex justify-center pt-20">
             <TowerView 
               gameState={gameState} 
               onPlaceRoom={handlePlaceRoom}
               hoverX={hoverGrid.x}
               hoverY={hoverGrid.y}
               setHover={setHover}
               officeTexture={null}
             />
          </div>
      </div>

      <Controls 
        gameState={gameState} 
        onSelectTool={(tool) => setGameState(prev => ({...prev, selectedTool: tool}))} 
      />
    </div>
  );
};

export default App;