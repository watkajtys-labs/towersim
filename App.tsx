
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  GameState, 
  RoomType, 
  ElevatorState, 
  Room, 
  Elevator,
  ToolType,
  ElevatorMode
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
import { isValidPlacement } from './utils/gridLogic';
import TowerView from './components/TowerView';
import Controls from './components/Controls';
import ElevatorInspector from './components/ElevatorInspector';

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
  // The authoritative game state, mutable and persistent across renders.
  const gameStateRef = useRef<GameState>(INITIAL_STATE);
  
  // A shallow copy state used ONLY to trigger React re-renders.
  const [renderState, setRenderState] = useState<GameState>(INITIAL_STATE);
  const [alpha, setAlpha] = useState<number>(0);
  
  const [hoverGrid, setHoverGrid] = useState<{x: number, y: number}>({x: -1, y: -1});
  const [selectedElevatorId, setSelectedElevatorId] = useState<string | null>(null);
  
  const requestRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const accumulatorRef = useRef<number>(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Game Loop with Fixed Timestep
  const animate = useCallback((time: number) => {
    if (lastTimeRef.current === 0) {
      lastTimeRef.current = time;
    }
    
    const deltaTime = time - lastTimeRef.current;
    lastTimeRef.current = time;
    
    accumulatorRef.current += deltaTime;

    // Safety cap: prevents "spiral of death" if the tab is backgrounded 
    // or if simulation takes longer than the tick interval.
    // We never simulate more than 250ms (~8 ticks) per frame.
    if (accumulatorRef.current > 250) {
        accumulatorRef.current = 250;
    }

    let hasTicked = false;
    while (accumulatorRef.current >= GAME_TICK_MS) {
      tickGame(gameStateRef.current);
      accumulatorRef.current -= GAME_TICK_MS;
      hasTicked = true;
    }
    
    const currentAlpha = accumulatorRef.current / GAME_TICK_MS;

    // Only trigger React render if the game state actually advanced
    if (hasTicked) {
        setRenderState({ ...gameStateRef.current });
    }
    setAlpha(currentAlpha);
    
    requestRef.current = requestAnimationFrame(animate);
  }, []);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, [animate]);

  // Global Key Handler for Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        gameStateRef.current.selectedTool = null;
        setRenderState({ ...gameStateRef.current });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Initial Scroll to Lobby (Bottom)
  useEffect(() => {
    if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, []);

  // Build Action
  const handlePlaceRoom = (x: number, floor: number) => {
    const currentState = gameStateRef.current;
    const { selectedTool, money, rooms, elevators } = currentState;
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

        if (elevatorToRemove) {
             currentState.elevators = currentState.elevators.filter(e => e.id !== elevatorToRemove.id);
             currentState.money += 500;
             if (selectedElevatorId === elevatorToRemove.id) setSelectedElevatorId(null);
        } else if (roomToRemove) {
             currentState.rooms = currentState.rooms.filter(r => r.id !== roomToRemove.id);
             currentState.money += Math.floor(ROOM_STATS[roomToRemove.type].cost * 0.5);
        }
        setRenderState({ ...currentState });
        return;
    }

    // --- BUILD LOGIC ---
    const toolType = selectedTool as RoomType;
    const stats = ROOM_STATS[toolType];
    if (money < stats.cost) return;

    const validation = isValidPlacement(currentState, x, floor, selectedTool);
    if (!validation.valid) {
      console.log("Placement blocked:", validation.reason);
      return;
    }

    const proposedX = x;
    const proposedWidth = stats.width;
    
    currentState.money -= stats.cost;

    if (toolType === RoomType.ELEVATOR_SHAFT) {
        const existingShafts = elevators.filter(e => Math.abs(e.x - (proposedX * CELL_WIDTH)) < 5);
        
        if (existingShafts.length > 0) {
            const template = existingShafts[0];
            const carsInShaft = elevators.filter(e => Math.abs(e.x - template.x) < 1).length;
            
            if (floor >= template.minFloor && floor <= template.maxFloor) {
                // ADD NEW CAR
                if (carsInShaft >= 8) return; 

                const newElevator: Elevator = {
                    ...template,
                    id: `elev-${Date.now()}`,
                    currentY: (floor - 1) * FLOOR_HEIGHT_PX,
                    floor: floor,
                    returnFloor: floor,
                    passengers: [],
                    targetFloors: [],
                    state: ElevatorState.IDLE,
                    direction: 'IDLE',
                    doorTimer: 0,
                    idleTimer: 0,
                    servicedFloors: [...template.servicedFloors],
                    schedule: [...(template.schedule || Array(24).fill(ElevatorMode.NORMAL))]
                };
                currentState.elevators.push(newElevator);
            } else {
                // EXTEND SHAFT
                const newMax = Math.max(template.maxFloor, floor);
                const newMin = Math.min(template.minFloor, floor);
                
                currentState.elevators.forEach(e => {
                    if (Math.abs(e.x - template.x) < 1) {
                        e.maxFloor = newMax;
                        e.minFloor = newMin;
                    }
                });
            }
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
                returnFloor: 1, 
                idleTimer: 0,
                servicedFloors: Array(MAX_FLOORS).fill(true), 
                schedule: Array(24).fill(ElevatorMode.NORMAL) 
            };
            currentState.elevators.push(newElevator);
        }
    } else {
        const newRoom: Room = {
            id: `room-${Date.now()}`,
            type: toolType,
            floor,
            x: proposedX,
            width: proposedWidth,
            occupants: []
        };
        currentState.rooms.push(newRoom);
    }
    
    const maxRoomFloor = Math.max(...currentState.rooms.map(r => r.floor), ...currentState.elevators.map(e => e.maxFloor));
    currentState.floorsCount = maxRoomFloor;

    setRenderState({ ...currentState });
  };

  const setHover = useCallback((x: number, y: number) => {
    setHoverGrid({x, y});
  }, []);

  const handleSelectTool = (tool: ToolType | null) => {
      gameStateRef.current.selectedTool = tool;
      setRenderState({ ...gameStateRef.current });
      if (tool !== null) setSelectedElevatorId(null);
  };

  const handleElevatorClick = (id: string) => {
      setSelectedElevatorId(id);
  };

  const handleUpdateElevator = (id: string, updates: Partial<Elevator>) => {
      const el = gameStateRef.current.elevators.find(e => e.id === id);
      if (el) {
          Object.assign(el, updates);
          setRenderState({ ...gameStateRef.current });
      }
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#404040]">
        
      {/* Scrollable Viewport */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-auto relative pb-8 pt-10 pl-20"
      >
          <div className="min-w-[1200px] min-h-[2000px] flex justify-center pt-20">
             <TowerView 
               gameState={renderState} 
               alpha={alpha}
               onPlaceRoom={handlePlaceRoom}
               hoverX={hoverGrid.x}
               hoverY={hoverGrid.y}
               setHover={setHover}
               officeTexture={null}
               onElevatorClick={handleElevatorClick}
               onCancelTool={() => handleSelectTool(null)}
             />
          </div>
      </div>

      <Controls 
        gameState={renderState} 
        onSelectTool={handleSelectTool} 
      />

      {selectedElevatorId && (
          <ElevatorInspector 
             selectedId={selectedElevatorId}
             elevators={renderState.elevators}
             people={renderState.people}
             currentHour={renderState.hour}
             onClose={() => setSelectedElevatorId(null)}
             onUpdate={handleUpdateElevator}
          />
      )}
    </div>
  );
};

export default App;
