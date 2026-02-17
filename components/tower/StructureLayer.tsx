
import React, { memo } from 'react';
import { Room, Elevator, RoomType } from '../../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, ROOM_STATS } from '../../constants';
import { RoomItem } from './RoomItem';

export const StructureLayer = memo(({ rooms, elevators, occupiedRoomIds }: { rooms: Room[], elevators: Elevator[], occupiedRoomIds: Set<string> }) => {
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
