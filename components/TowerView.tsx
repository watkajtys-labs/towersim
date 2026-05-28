
import React, { useRef, useMemo } from 'react';
import { GameState, PersonState, RoomType } from '../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, TOWER_WIDTH_PX, MAX_FLOORS } from '../constants';
import { SkyLayer } from './tower/SkyLayer';
import { StructureLayer } from './tower/StructureLayer';
import { EntityLayer } from './tower/EntityLayer';
import { InteractionLayer } from './tower/InteractionLayer';

// --- MAIN TOWER VIEW ---

interface TowerViewProps {
  gameState: GameState;
  alpha: number;
  onPlaceRoom: (x: number, floor: number) => void;
  hoverX: number;
  hoverY: number;
  setHover: (x: number, y: number) => void;
  officeTexture: string | null;
  onElevatorClick: (id: string) => void;
  onCancelTool: () => void;
}

const TowerView: React.FC<TowerViewProps> = ({ 
    gameState, 
    alpha,
    onPlaceRoom, 
    hoverX, 
    hoverY, 
    setHover, 
    officeTexture,
    onElevatorClick,
    onCancelTool 
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const occupiedRoomIds = useMemo(() => {
    const ids = new Set<string>();
    gameState.people.forEach(p => {
        if (p.state === PersonState.WORKING && p.destinationRoomId) {
            ids.add(p.destinationRoomId);
        }
    });
    return ids;
  }, [gameState.people]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const gridX = Math.floor(x / CELL_WIDTH);
    const totalHeight = MAX_FLOORS * FLOOR_HEIGHT_PX;
    const floorIndex = Math.floor((totalHeight - y) / FLOOR_HEIGHT_PX);
    const floor = floorIndex + 1;

    if (gridX !== hoverX || floor !== hoverY) {
        setHover(gridX, floor);
    }
  };

  const handleClick = () => {
    // 1. Build / Demolish Mode
    if (gameState.selectedTool) {
        if (hoverX >= 0 && hoverY > 0) {
            onPlaceRoom(hoverX, hoverY);
        }
        return;
    }

    // 2. Inspection Mode (Clicking elevators)
    // Hit test elevators at current hover position
    const elevatorHit = gameState.elevators.find(e => {
        // Simple hit test: within the shaft width and floor range
        const elevatorGridX = Math.floor(e.x / CELL_WIDTH);
        return hoverX === elevatorGridX && hoverY >= e.minFloor && hoverY <= e.maxFloor;
    });

    if (elevatorHit) {
        onElevatorClick(elevatorHit.id);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (gameState.selectedTool) {
        e.preventDefault();
        onCancelTool();
    }
  };

  const totalHeight = MAX_FLOORS * FLOOR_HEIGHT_PX;

  return (
    <div 
        className="relative w-full h-full overflow-auto shadow-inner border-2 border-gray-600 cursor-crosshair bg-black"
    >
       <div 
        ref={containerRef}
        className="relative mx-auto bg-transparent overflow-hidden"
        style={{ width: TOWER_WIDTH_PX, height: totalHeight }}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onMouseLeave={() => setHover(-1, -1)}
       >
          <SkyLayer hour={gameState.hour} time={gameState.time} />
          
          <StructureLayer 
            rooms={gameState.rooms} 
            elevators={gameState.elevators} 
            occupiedRoomIds={occupiedRoomIds} 
          />
          
          <EntityLayer 
            elevators={gameState.elevators} 
            people={gameState.people} 
            rooms={gameState.rooms} 
            hour={gameState.hour}
            alpha={alpha}
          />
          
          <InteractionLayer 
            gameState={gameState} 
            hoverX={hoverX} 
            hoverY={hoverY} 
          />

       </div>
    </div>
  );
};

export default TowerView;
