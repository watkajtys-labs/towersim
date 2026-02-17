
import React, { memo } from 'react';
import { Room, RoomType } from '../../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, ROOM_STATS } from '../../constants';

export const RoomItem = memo(({ room, isOccupied }: { room: Room, isOccupied: boolean }) => {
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
