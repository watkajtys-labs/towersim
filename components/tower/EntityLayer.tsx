
import React from 'react';
import { Elevator, GameState, Room, ElevatorMode, RoomType, ElevatorState, PersonState } from '../../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, ROOM_STATS } from '../../constants';
import { lerp } from '../../utils/math';

export const EntityLayer = ({ 
    elevators, 
    people, 
    rooms,
    hour,
    alpha
}: { 
    elevators: Elevator[], 
    people: GameState['people'], 
    rooms: Room[],
    hour: number,
    alpha: number
}) => {
    
    const elevatorElements = elevators.map(ev => {
             const bottomPos = (ev.minFloor - 1) * FLOOR_HEIGHT_PX;
             const isFull = ev.passengers.length >= ev.capacity;
             const shaftWidthPx = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;
             
             // Check Mode
             const mode = ev.schedule ? ev.schedule[hour] : ElevatorMode.NORMAL;
             
             // Interpolate currentY
             const interpY = lerp(ev.prevCurrentY ?? ev.currentY, ev.currentY, alpha);

             return (
                 <div key={ev.id} className="absolute pointer-events-none z-30"
                    style={{
                      left: ev.x, 
                      bottom: bottomPos,
                      width: shaftWidthPx,
                      height: 0, 
                    }}
                 >
                     <div className="absolute w-[34px] h-[36px] bg-[#902e2e] border border-black left-1/2 transition-none shadow-md"
                        style={{
                          bottom: 0,
                          transform: `translate3d(-50%, -${interpY - bottomPos + 2}px, 0)`
                        }}
                     >
                        {/* MODE INDICATOR BADGE */}
                        {mode === ElevatorMode.UP_PEAK && (
                            <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-4 h-3 bg-red-600 border border-black z-50 flex items-center justify-center shadow-sm">
                                <span className="text-[8px] font-bold text-white leading-none">▲</span>
                            </div>
                        )}
                        {mode === ElevatorMode.DOWN_PEAK && (
                            <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-4 h-3 bg-green-600 border border-black z-50 flex items-center justify-center shadow-sm">
                                <span className="text-[8px] font-bold text-white leading-none">▼</span>
                            </div>
                        )}

                        <div className="absolute inset-0 flex flex-wrap content-end justify-center px-[2px] pb-[1px] gap-[1px] z-10 overflow-hidden">
                           {ev.passengers.map((pId, idx) => (
                              <div key={pId} className="flex flex-col items-center">
                                  <div className="w-[3px] h-[3px] bg-black rounded-full mb-[0.5px]"></div>
                                  <div 
                                    className="w-[4px] bg-black rounded-t-[1px]"
                                    style={{ height: (6 + (idx % 3)) + 'px' }}
                                  />
                              </div>
                           ))}
                        </div>

                        <div className={`absolute inset-0 bg-blue-200 pointer-events-none z-20 transition-all duration-200
                            ${ev.state === ElevatorState.OPEN ? 'opacity-0 w-0' : 'opacity-20 w-full'}
                        `} style={{borderRight: '1px solid rgba(255,255,255,0.4)'}}></div>
                        
                         <div className={`absolute top-0 right-0 w-1.5 h-1.5 z-30 ${isFull ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`}></div>
                         
                         {ev.returnFloor && ev.floor === ev.returnFloor && ev.state === ElevatorState.IDLE && (
                            <div className="absolute bottom-0 left-0 w-1 h-1 bg-yellow-400"></div>
                         )}
                     </div>
                 </div>
             )
    });

    const peopleElements = people.map(p => {
             if (p.state === PersonState.RIDING_ELEVATOR) return null;
             if (p.state === PersonState.WORKING) return null;
             
             const interpX = lerp(p.prevX ?? p.x, p.x, alpha);

             const bottomPos = (p.floor - 1) * FLOOR_HEIGHT_PX;
             
             if (p.state === PersonState.USING_STAIRS) {
                const isGoingUp = p.targetFloor > p.floor;
                const interpStateTimer = lerp(p.prevStateTimer ?? p.stateTimer, p.stateTimer, alpha);
                const progress = 1 - (interpStateTimer / 60);

                const stairWidth = ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH; 
                const xLeft = 15;
                const xRight = stairWidth - 15;
                const yBottom = 0;
                const yMid = 20; 
                const yTop = 40; 

                let xOffset = 0;
                let yOffset = 0;

                if (isGoingUp) {
                    if (progress < 0.5) {
                        const t = progress / 0.5;
                        xOffset = xLeft + (xRight - xLeft) * t;
                        yOffset = yBottom + (yMid - yBottom) * t;
                    } else {
                        const t = (progress - 0.5) / 0.5;
                        xOffset = xRight + (xLeft - xRight) * t;
                        yOffset = yMid + (yTop - yMid) * t;
                    }
                } else {
                    if (progress < 0.5) {
                        const t = progress / 0.5;
                        xOffset = xLeft + (xRight - xLeft) * t;
                        yOffset = 0 + (-20 - 0) * t; 
                    } else {
                        const t = (progress - 0.5) / 0.5;
                        xOffset = xRight + (xLeft - xRight) * t;
                        yOffset = -20 + (-40 - (-20)) * t; 
                    }
                }

                const stairRoom = rooms.find(r => r.id === p.usingStairId);
                let finalX = interpX;
                if (stairRoom) {
                    finalX = (stairRoom.x * CELL_WIDTH) + xOffset;
                }

                return (
                   <div 
                     key={p.id}
                     className="absolute w-[10px] h-[18px] pointer-events-none z-40 transition-none flex justify-center"
                     style={{
                       left: 0,
                       bottom: 0,
                       transform: `translate3d(${finalX - 5}px, -${bottomPos + 2 + yOffset}px, 0)`,
                       opacity: 0.9
                     }}
                   >
                       <div className="w-full h-full rounded-sm border border-black/30" style={{ backgroundColor: p.color }}></div>
                       <div className="absolute -top-[5px] left-1/2 -translate-x-1/2 w-[6px] h-[6px] bg-[#ffdbac] rounded-full border border-black/30"></div>
                   </div>
                )
             }

             return (
               <div 
                 key={p.id}
                 className="absolute w-[10px] h-[18px] pointer-events-none z-40 transition-none flex justify-center"
                 style={{
                   left: 0,
                   bottom: 0,
                   transform: `translate3d(${interpX - 5}px, -${bottomPos + 2}px, 0)`
                 }}
               >
                  <div className="w-full h-full rounded-sm border border-black/30" style={{ backgroundColor: p.color }}></div>
                  <div className="absolute -top-[5px] left-1/2 -translate-x-1/2 w-[6px] h-[6px] bg-[#ffdbac] rounded-full border border-black/30"></div>
                  {p.state === PersonState.IDLE && (
                      <div className="absolute -top-[14px] left-1/2 -translate-x-1/2 text-[10px] font-bold text-gray-600 animate-pulse">?</div>
                  )}
               </div>
             );
    });

    return (
        <div className="absolute inset-0 z-20 pointer-events-none" style={{ contain: 'strict' }}>
            {elevatorElements}
            {peopleElements}
        </div>
    );
};
