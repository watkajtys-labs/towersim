import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  GameState, 
  RoomType, 
  ElevatorState, 
  Room, 
  Elevator,
  ToolType
} from './types';
import { 
  CELL_WIDTH, 
  MAX_FLOORS, 
  ROOM_STATS, 
  TOWER_WIDTH_CELLS,
  FLOOR_HEIGHT_PX,
  GAME_TICK_MS
} from './constants';
import { tickGame, isValidPlacement } from './utils/gameLogic';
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

    // --- DEMOLISH LOGIC ---
    if (selectedTool === 'DEMOLISH') {
        const roomToRemove = rooms.find(r => 
          r.floor === floor && x >= r.x && x < r.x + r.width && r.type !== RoomType.LOBBY
        );
        
        const elevatorToRemove = elevators.find(e => 
          floor >= e.minFloor && floor <= e.maxFloor &&
          x >= (e.x / CELL_WIDTH) && x < (e.x / CELL_WIDTH) + ROOM_STATS[RoomType.ELEVATOR_SHAFT].width
        );

        if (roomToRemove) {
             setGameState(prev => ({
                 ...prev,
                 rooms: prev.rooms.filter(r => r.id !== roomToRemove.id),
                 money: prev.money + Math.floor(ROOM_STATS[roomToRemove.type].cost * 0.5) // Refund 50%
             }));
        } else if (elevatorToRemove) {
            // Remove entire elevator shaft for now (simplifies complex split logic)
             setGameState(prev => ({
                 ...prev,
                 elevators: prev.elevators.filter(e => e.id !== elevatorToRemove.id),
                 money: prev.money + 500 // Flat refund for shaft
             }));
        }
        return;
    }

    // --- BUILD LOGIC ---
    const toolType = selectedTool as RoomType;
    const stats = ROOM_STATS[toolType];
    if (money < stats.cost) return;

    // Strict Validation Check
    const validation = isValidPlacement(gameState, x, floor, selectedTool);
    if (!validation.valid) {
      console.log("Placement blocked:", validation.reason);
      return;
    }

    const proposedX = x;
    const proposedWidth = stats.width;
    
    // Deduct money
    let newMoney = money - stats.cost;
    let newRooms = [...rooms];
    let newElevators = [...elevators];

    if (toolType === RoomType.ELEVATOR_SHAFT) {
        // Special logic for elevators
        // Check if there is an elevator shaft directly below or above to extend
        const existingShaft = elevators.find(e => Math.abs(e.x - (proposedX * CELL_WIDTH)) < 5);
        
        if (existingShaft) {
            // Extend existing
            const newMax = Math.max(existingShaft.maxFloor, floor);
            const newMin = Math.min(existingShaft.minFloor, floor);
            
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
            type: toolType,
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
        // Keep tool selected for rapid building
        selectedTool: prev.selectedTool
    }));
  };

  const setHover = useCallback((x: number, y: number) => {
    setHoverGrid({x, y});
  }, []);

  const handleSelectTool = (tool: ToolType | null) => {
      setGameState(prev => ({...prev, selectedTool: tool}));
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#404040]">
        
      {/* Scrollable Viewport */}
      {/* Padded to accommodate fixed sidebar (left) and bars (top/bottom) */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-auto relative pb-8 pt-10 pl-20"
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
        onSelectTool={handleSelectTool} 
      />
    </div>
  );
};

export default App;