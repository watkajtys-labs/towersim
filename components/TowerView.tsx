
import React, { useRef, useMemo, memo } from 'react';
import { GameState, RoomType, ElevatorState, PersonState, Room, Elevator } from '../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, TOWER_WIDTH_PX, ROOM_STATS, MAX_FLOORS } from '../constants';
import { isValidPlacement } from '../utils/gameLogic';

// --- SUB-COMPONENTS (MEMOIZED) ---

const SKY_STOPS = [
    { h: 0, t: [0, 0, 10], b: [0, 0, 30] },        
    { h: 4, t: [0, 0, 20], b: [10, 10, 50] },      
    { h: 5, t: [10, 20, 60], b: [120, 60, 60] },   
    { h: 6, t: [40, 80, 140], b: [255, 140, 80] }, 
    { h: 7, t: [70, 130, 200], b: [255, 200, 120] },
    { h: 9, t: [100, 180, 255], b: [200, 230, 255] }, 
    { h: 16, t: [100, 180, 255], b: [200, 230, 255] }, 
    { h: 17, t: [80, 140, 210], b: [255, 210, 100] }, 
    { h: 18, t: [50, 70, 140], b: [255, 120, 60] },   
    { h: 19, t: [30, 40, 90], b: [160, 60, 60] },     
    { h: 20, t: [15, 20, 50], b: [60, 30, 50] },      
    { h: 22, t: [0, 0, 10], b: [0, 0, 30] },          
    { h: 24, t: [0, 0, 10], b: [0, 0, 30] },          
];

// 1. SKY LAYER
const SkyLayer = memo(({ hour, time }: { hour: number, time: number }) => {
    const currentHourFloat = hour + (time % 100) / 100;

    const getSkyGradient = (currentHour: number) => {
        let start = SKY_STOPS[0];
        let end = SKY_STOPS[SKY_STOPS.length - 1];
        
        for (let i = 0; i < SKY_STOPS.length - 1; i++) {
            if (currentHour >= SKY_STOPS[i].h && currentHour < SKY_STOPS[i+1].h) {
                start = SKY_STOPS[i];
                end = SKY_STOPS[i+1];
                break;
            }
        }

        const range = end.h - start.h;
        const progress = (currentHour - start.h) / range;
        
        const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
        const lerpColor = (c1: number[], c2: number[], t: number) => 
            `rgb(${lerp(c1[0],c2[0],t)}, ${lerp(c1[1],c2[1],t)}, ${lerp(c1[2],c2[2],t)})`;

        return `linear-gradient(to bottom, ${lerpColor(start.t, end.t, progress)}, ${lerpColor(start.b, end.b, progress)})`;
    };

    const getStarOpacity = (currentHour: number) => {
        if (currentHour >= 22 || currentHour < 4) return 0.7;
        if (currentHour >= 4 && currentHour < 6) return 0.7 * (1 - (currentHour - 4) / 2);
        if (currentHour >= 20 && currentHour < 22) return 0.7 * ((currentHour - 20) / 2);
        return 0;
    };

    return (
        <div 
            className="absolute inset-0 pointer-events-none z-0"
            style={{ 
                background: getSkyGradient(currentHourFloat),
                contain: 'strict'
            }}
        >
            <div 
                className="absolute inset-0 pointer-events-none transition-opacity duration-1000" 
                style={{
                    backgroundImage: 
                    'radial-gradient(rgba(255,255,255,0.9) 1px, transparent 1px), ' + 
                    'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), ' + 
                    'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)', 
                    backgroundSize: '433px 433px, 277px 277px, 167px 167px',
                    backgroundPosition: '0 0, 40px 70px, 100px 120px',
                    opacity: getStarOpacity(currentHourFloat)
                }}
            />
             <div className="absolute bottom-0 w-full h-[4px] bg-[#5a4d41] z-0" style={{bottom: -4}} />
        </div>
    );
}); 

// 2. ROOM ITEM
const RoomItem = memo(({ room, isOccupied }: { room: Room, isOccupied: boolean }) => {
    const bottomPos = (room.floor - 1) * FLOOR_HEIGHT_PX;
    const isStairs = room.type === RoomType.STAIRS;
    const roomWidthPx = room.width * CELL_WIDTH;

    const getRoomBaseStyle = (type: RoomType, color: string, isOccupied: boolean) => {
        if (type === RoomType.OFFICE) {
            if (isOccupied) {
                return {
                    backgroundColor: '#cceeff', 
                    backgroundImage: `linear-gradient(#add8e6 1px, transparent 1px), linear-gradient(90deg, #add8e6 1px, transparent 1px)`,
                    backgroundSize: '10px 20px',
                    boxShadow: 'inset 0 0 10px rgba(255,255,255,0.5)'
                };
            } else {
                return {
                    backgroundColor: '#1a2a3a', 
                    backgroundImage: `linear-gradient(#2a3a4a 1px, transparent 1px), linear-gradient(90deg, #2a3a4a 1px, transparent 1px)`,
                    backgroundSize: '10px 20px',
                    boxShadow: 'inset 0 0 10px rgba(0,0,0,0.8)'
                };
            }
        }

        if (type === RoomType.CONDO) {
             if (isOccupied) {
                 return {
                    backgroundColor: '#f0d0a0', 
                    boxShadow: 'inset 0 0 15px rgba(255, 200, 100, 0.5)'
                 };
             } else {
                 return {
                    backgroundColor: '#3d2e24', 
                    backgroundImage: 'none'
                 };
             }
        }

        if (type === RoomType.RETAIL) {
             if (isOccupied) {
                 return {
                     backgroundColor: '#fff5f5',
                     backgroundImage: 'repeating-linear-gradient(90deg, #ffe0e0 0px, #ffe0e0 20px, #fff5f5 20px, #fff5f5 40px)',
                     boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.1)'
                 }
             } else {
                 return {
                     backgroundColor: '#2a1a1a', 
                     backgroundImage: 'repeating-linear-gradient(90deg, #1a0a0a 0px, #1a0a0a 20px, #2a1a1a 20px, #2a1a1a 40px)',
                     boxShadow: 'inset 0 0 10px rgba(0,0,0,0.8)'
                 }
             }
        }

        if (type === RoomType.LOBBY) {
             return {
                 backgroundColor: '#8C7B6C',
                 borderTop: '2px solid #5C4B3C',
                 borderBottom: '6px solid #2C1B0C',
                 boxShadow: 'inset 0 5px 15px rgba(0,0,0,0.3)',
             }
        }

        if (type === RoomType.SKYLOBBY) {
             return {
                 backgroundColor: 'rgba(20, 30, 40, 0.4)', // Transparent for Skybox
                 borderTop: '2px solid #505060',
                 borderBottom: '2px solid #303040',
                 boxShadow: 'inset 0 0 5px rgba(200, 230, 255, 0.2)', // Slight interior glow
             }
        }

        if (type === RoomType.STAIRS) {
          return {
              backgroundColor: 'transparent',
          }
        }

        return { backgroundColor: color };
    };

    const style = getRoomBaseStyle(room.type, ROOM_STATS[room.type].color, isOccupied);

    return (
        <div
            className={`absolute box-border flex items-center justify-center text-[10px] overflow-hidden select-none transition-all duration-700
            ${isStairs ? 'z-20 pointer-events-none' : 'border border-black z-0'}
            `}
            style={{
            left: room.x * CELL_WIDTH,
            bottom: bottomPos,
            width: roomWidthPx,
            height: FLOOR_HEIGHT_PX,
            ...style,
            }}
        >
            {isStairs && (
                <svg width="100%" height="100%" viewBox={`0 0 ${roomWidthPx} ${FLOOR_HEIGHT_PX}`} preserveAspectRatio="none" className="drop-shadow-sm">
                    <defs>
                        <pattern id="stepPattern" x="0" y="0" width="8" height="8" patternUnits="userSpaceOnUse">
                            <line x1="0" y1="0" x2="0" y2="8" stroke="#444" strokeWidth="2" />
                        </pattern>
                    </defs>
                    <path 
                        d={`M 15 ${FLOOR_HEIGHT_PX} 
                            L ${roomWidthPx-15} ${FLOOR_HEIGHT_PX * 0.5} 
                            L 15 0`}
                        stroke="#888" strokeWidth="6" fill="none" strokeLinecap="square" strokeLinejoin="round"
                    />
                    <path 
                        d={`M 15 ${FLOOR_HEIGHT_PX} 
                            L ${roomWidthPx-15} ${FLOOR_HEIGHT_PX * 0.5} 
                            L 15 0`}
                        stroke="#666" strokeWidth="2" fill="none" strokeDasharray="4 4" strokeLinecap="butt"
                    />
                    <rect x="10" y={FLOOR_HEIGHT_PX - 2} width="10" height="2" fill="#555" />
                    <rect x={roomWidthPx - 20} y={(FLOOR_HEIGHT_PX/2) - 1} width="10" height="2" fill="#555" />
                    <rect x="10" y="0" width="10" height="2" fill="#555" />
                </svg>
            )}

            {room.type === RoomType.OFFICE && isOccupied && (
                <div className="absolute bottom-0 w-full h-full flex items-end justify-around px-2 pb-[1px] opacity-70">
                    <div className="w-2 h-3 bg-black/40 rounded-t-sm"></div>
                    <div className="w-3 h-2 bg-black/30 rounded-t-sm"></div>
                    <div className="w-2 h-4 bg-black/50 rounded-t-sm"></div>
                </div>
            )}

            {room.type === RoomType.CONDO && isOccupied && (
                <>
                <div className="absolute inset-0 bg-blue-400/20 animate-pulse mix-blend-overlay pointer-events-none" style={{animationDuration: '3s'}}></div>
                <div className="absolute bottom-0 w-full h-full flex items-end justify-start px-4 pb-[1px] opacity-60 gap-4">
                    <div className="w-4 h-2 bg-black/40 rounded-t-md"></div> 
                    <div className="w-2 h-5 bg-black/40 rounded-t-full"></div>
                </div>
                    <div className="absolute bottom-2 right-4 w-1 h-1 bg-yellow-200 rounded-full shadow-[0_0_8px_4px_rgba(255,200,100,0.6)]"></div>
                </>
            )}

            {room.type === RoomType.RETAIL && isOccupied && (
                <>
                    <div className="absolute top-1 right-2 w-8 h-2 bg-red-500/80 rounded-sm flex items-center justify-center">
                        <div className="w-full h-[1px] bg-white/50 animate-pulse"></div>
                    </div>
                <div className="absolute bottom-0 w-full h-full flex items-end justify-between px-3 pb-[1px] opacity-70">
                        <div className="w-2 h-4 bg-black/40 rounded-t-full mx-2"></div>
                        <div className="flex items-end">
                        <div className="w-2 h-5 bg-black/50 rounded-t-full -mr-1 z-10"></div>
                        <div className="w-8 h-3 bg-black/30 rounded-t-sm"></div>
                        </div>
                </div>
                </>
            )}
            
            {room.type === RoomType.LOBBY && (
                <>
                    <div className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{
                        backgroundImage: `linear-gradient(90deg, rgba(0,0,0,0.2) 0px, rgba(0,0,0,0.2) 2px, transparent 2px)`,
                        backgroundSize: `${CELL_WIDTH * 2}px 100%`
                    }}
                    />
                    <div className="absolute inset-0 flex items-end justify-between px-10 pb-[6px]">
                        <div className="flex gap-8">
                            {[1,2,3].map(i => (
                                <div key={`l-${i}`} className="w-10 h-8 bg-[#222] border-x border-t border-[#444] flex relative group">
                                    <div className="w-1/2 h-full border-r border-[#444]/50 bg-blue-500/10"></div>
                                    <div className="w-1/2 h-full bg-blue-500/10"></div>
                                    <div className="absolute -top-3 w-full text-center text-[8px] text-white/30">EXIT</div>
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-col items-center">
                            <div className="bg-[#4a3b30] text-[8px] text-[#dacbb0] px-1 rounded-t-sm tracking-widest mb-[1px]">CONCIERGE</div>
                            <div className="w-24 h-4 bg-[#5c4b3c] border-t-2 border-[#7c6b5c] relative shadow-md">
                                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-900 rounded-full"></div>
                            </div>
                        </div>
                        <div className="flex gap-8">
                            {[1,2,3].map(i => (
                                <div key={`r-${i}`} className="w-10 h-8 bg-[#222] border-x border-t border-[#444] flex relative group">
                                    <div className="w-1/2 h-full border-r border-[#444]/50 bg-blue-500/10"></div>
                                    <div className="w-1/2 h-full bg-blue-500/10"></div>
                                    <div className="absolute -top-3 w-full text-center text-[8px] text-white/30">EXIT</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}

            {room.type === RoomType.SKYLOBBY && (
                <>
                    {/* Glass Glint Overlay */}
                    <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none opacity-20">
                         <div className="w-[150%] h-full absolute -left-1/2 top-0 bg-gradient-to-r from-transparent via-blue-200/20 to-transparent -skew-x-[30deg]"></div>
                    </div>

                    {/* Window Structure */}
                    <div className="absolute inset-0 z-10 flex">
                        {[1, 2, 3, 4].map(i => (
                            <div key={i} className="flex-1 h-full relative border-r border-white/10 last:border-r-0">
                                {/* Horizontal Muntin Bar */}
                                <div className="absolute top-[60%] w-full h-[1px] bg-[#505060]"></div>
                                {/* Vertical Muntin Bar */}
                                <div className="absolute left-1/2 top-0 bottom-[6px] w-[1px] bg-[#505060]"></div>
                            </div>
                        ))}
                    </div>

                    {/* Floor / Walkway */}
                    <div className="absolute bottom-0 w-full h-[6px] bg-[#2a2a35] border-t border-[#404050] z-10 flex items-center justify-center shadow-md">
                        <div className="w-full h-[2px] bg-[#802020] opacity-90"></div>
                    </div>
                    
                    {/* Occasional Props */}
                    {(room.x % 3 === 0) && (
                         <div className="absolute bottom-[6px] left-[10px] w-4 h-3 bg-[#403020] rounded-sm border border-[#201000] z-20 flex items-end justify-center shadow-sm">
                             <div className="w-[80%] h-[1px] bg-[#201000] mb-[1px]"></div>
                         </div>
                    )}
                    {(room.x % 2 === 0) && (
                         <div className="absolute bottom-[6px] right-[10px] w-2 h-4 bg-green-900 rounded-t-full border border-black/30 z-20"></div>
                    )}
                </>
            )}

            {room.type !== RoomType.LOBBY && room.type !== RoomType.SKYLOBBY && room.type !== RoomType.STAIRS && (
                <span className={`font-bold px-1 rounded shadow-sm text-xs drop-shadow-md z-10 transition-colors duration-1000 
                ${isOccupied ? 'bg-white/40 text-black' : 'bg-black/40 text-white/40'}`}>
                {ROOM_STATS[room.type].name}
                </span>
            )}
        </div>
    );
});

// 3. STRUCTURE LAYER
// Memoized container for rooms and shafts
const StructureLayer = memo(({ rooms, elevators, occupiedRoomIds }: { rooms: Room[], elevators: Elevator[], occupiedRoomIds: Set<string> }) => {
    const uniqueShafts = Array.from(new Set(elevators.map(e => e.x)))
        .map(x => elevators.find(e => e.x === x)!);

    return (
        <div className="absolute inset-0 z-10 pointer-events-none" style={{ contain: 'strict' }}>
             {/* ROOMS (Draw first so they are behind elevators) */}
            {rooms.map(room => (
                <RoomItem 
                    key={room.id} 
                    room={room} 
                    isOccupied={occupiedRoomIds.has(room.id)} 
                />
            ))}

             {/* SHAFT BACKGROUNDS (Draw on top) */}
             {uniqueShafts.map(ev => {
                 const shaftCars = elevators.filter(e => Math.abs(e.x - ev.x) < 1);

                 const shaftHeight = (ev.maxFloor - ev.minFloor + 1) * FLOOR_HEIGHT_PX;
                 const bottomPos = (ev.minFloor - 1) * FLOOR_HEIGHT_PX;
                 const coveredFloors = Array.from({length: ev.maxFloor - ev.minFloor + 1}, (_, i) => ev.minFloor + i);
                 const shaftWidthPx = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;

                 return (
                   <div key={`shaft-${ev.x}`} className="absolute pointer-events-none z-10"
                    style={{
                      left: ev.x, 
                      bottom: bottomPos,
                      width: shaftWidthPx,
                      height: shaftHeight,
                    }}
                   >
                     {coveredFloors.map(f => {
                         const isHome = shaftCars.some(c => c.returnFloor === f);
                         
                         return (
                             <div key={f} 
                                className="absolute w-full border-x-2 border-[#4a4a4a] bg-[#1a1a1a] flex items-center justify-center overflow-hidden"
                                style={{
                                    height: FLOOR_HEIGHT_PX,
                                    bottom: (f - ev.minFloor) * FLOOR_HEIGHT_PX,
                                }}
                             >
                                {/* Inner Details - Cables/Rails */}
                                 <div className="absolute inset-y-0 left-[20%] w-[1px] bg-[#000] opacity-50"></div>
                                 <div className="absolute inset-y-0 left-[30%] w-[1px] bg-[#333] opacity-50"></div>
                                 
                                 <div className="absolute inset-y-0 right-[20%] w-[1px] bg-[#000] opacity-50"></div>
                                 <div className="absolute inset-y-0 right-[30%] w-[1px] bg-[#333] opacity-50"></div>

                                <span 
                                    className={`font-mono font-bold text-xl select-none z-10 ${isHome ? 'text-[#00ffff]' : 'text-[#e0e0e0]'}`} 
                                    style={{
                                        textShadow: '2px 2px 0px #000000',
                                    }}
                                >
                                    {f === 1 ? 'L' : f}
                                </span>
                             </div>
                         );
                     })}
                   </div>
                 )
              })}
        </div>
    );
});

// 4. INTERACTION LAYER
// Ghost and tool feedback
const InteractionLayer = memo(({ 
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

// 5. ENTITY LAYER
// People and Moving Elevators
const EntityLayer = ({ 
    elevators, 
    people, 
    rooms 
}: { 
    elevators: Elevator[], 
    people: GameState['people'], 
    rooms: Room[] 
}) => {
    
    const elevatorElements = elevators.map(ev => {
             const bottomPos = (ev.minFloor - 1) * FLOOR_HEIGHT_PX;
             const isFull = ev.passengers.length >= ev.capacity;
             const shaftWidthPx = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;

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
                          transform: `translate3d(-50%, -${ev.currentY - bottomPos + 2}px, 0)`
                        }}
                     >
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

             const bottomPos = (p.floor - 1) * FLOOR_HEIGHT_PX;
             
             if (p.state === PersonState.USING_STAIRS) {
                const isGoingUp = p.targetFloor > p.floor;
                const progress = 1 - (p.stateTimer / 60);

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
                let finalX = p.x;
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
                   transform: `translate3d(${p.x - 5}px, -${bottomPos + 2}px, 0)`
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

// --- MAIN TOWER VIEW ---

interface TowerViewProps {
  gameState: GameState;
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
