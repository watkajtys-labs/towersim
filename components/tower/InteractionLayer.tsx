
import React, { memo } from 'react';
import { GameState, Room, Elevator, RoomType } from '../../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, ROOM_STATS } from '../../constants';
import { isValidPlacement } from '../../utils/gridLogic';

export const InteractionLayer = memo(({ 
    gameState, 
    hoverX, 
    hoverY 
}: { 
    gameState: GameState, 
    hoverX: number, 
    hoverY: number 
}) => {
    
    if (!gameState.selectedTool || hoverX < 0 || hoverY <= 0) return null;

    let ghostValid = false;
    let ghostReason = "";
    let demolishTarget: Room | Elevator | undefined = undefined;
    
    if (gameState.selectedTool === 'DEMOLISH') {
        const roomHere = gameState.rooms.find(r => 
          r.floor === hoverY && hoverX >= r.x && hoverX < r.x + r.width
        );
        
        const elevatorHere = gameState.elevators.find(e => {
          const width = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width;
          const eX = Math.floor(e.x / CELL_WIDTH);
          return hoverY >= e.minFloor && hoverY <= e.maxFloor &&
                 hoverX >= eX && hoverX < eX + width;
        });

        // Prioritize Elevator selection if both exist (matches visual layer order)
        if (elevatorHere) demolishTarget = elevatorHere;
        else if (roomHere) demolishTarget = roomHere;
        
        ghostValid = !!demolishTarget;
    } else {
        const check = isValidPlacement(gameState, hoverX, hoverY, gameState.selectedTool);
        ghostValid = check.valid;
        ghostReason = check.reason || "";
    }

    return (
        <div className="absolute inset-0 z-50 pointer-events-none" style={{ contain: 'strict' }}>
          {gameState.selectedTool === 'DEMOLISH' ? (
                demolishTarget ? (
                   <div 
                    className="absolute bg-red-600/50 border-4 border-red-600 animate-pulse flex items-center justify-center"
                    style={{
                        left: 'width' in demolishTarget 
                            ? (demolishTarget as Room).x * CELL_WIDTH 
                            : (demolishTarget as Elevator).x,
                        bottom: 'minFloor' in demolishTarget
                            ? ((demolishTarget as Elevator).minFloor - 1) * FLOOR_HEIGHT_PX 
                            : ((demolishTarget as Room).floor - 1) * FLOOR_HEIGHT_PX,
                        width: 'width' in demolishTarget
                            ? (demolishTarget as Room).width * CELL_WIDTH 
                            : ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH,
                        height: 'maxFloor' in demolishTarget
                            ? ((demolishTarget as Elevator).maxFloor - (demolishTarget as Elevator).minFloor + 1) * FLOOR_HEIGHT_PX
                            : FLOOR_HEIGHT_PX
                    }}
                   >
                       <span className="text-white font-bold drop-shadow-md text-xl bg-black/50 px-2 rounded">DEMOLISH</span>
                   </div>
                ) : (
                    <div 
                      className={`absolute border-2 border-dashed border-red-500 flex items-center justify-center opacity-50`}
                      style={{
                        left: hoverX * CELL_WIDTH,
                        bottom: (hoverY - 1) * FLOOR_HEIGHT_PX,
                        width: CELL_WIDTH,
                        height: FLOOR_HEIGHT_PX,
                      }}
                    />
                )
            ) : (
                <div 
                  className={`absolute border-2 transition-colors duration-100 flex items-center justify-center
                    ${ghostValid ? 'opacity-80' : 'opacity-60 bg-red-500/50 border-red-200'}
                  `}
                  style={{
                      left: hoverX * CELL_WIDTH,
                      bottom: (hoverY - 1) * FLOOR_HEIGHT_PX,
                      width: ROOM_STATS[gameState.selectedTool as RoomType].width * CELL_WIDTH,
                      height: FLOOR_HEIGHT_PX,
                      backgroundColor: ghostValid ? ROOM_STATS[gameState.selectedTool as RoomType].color : undefined,
                      borderStyle: ghostValid ? 'solid' : 'dashed'
                  }}
                >
                    {!ghostValid && <span className="text-white font-bold drop-shadow-md text-xs p-1 text-center bg-black/50">{ghostReason}</span>}
                    {ghostValid && <span className="text-black/50 font-bold">{ROOM_STATS[gameState.selectedTool as RoomType].name}</span>}
                </div>
            )}
        </div>
    );
});
