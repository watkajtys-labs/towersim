import React, { useRef } from 'react';
import { GameState, RoomType, ElevatorState, PersonState } from '../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, TOWER_WIDTH_PX, ROOM_STATS, MAX_FLOORS } from '../constants';

interface TowerViewProps {
  gameState: GameState;
  onPlaceRoom: (x: number, floor: number) => void;
  hoverX: number;
  hoverY: number;
  setHover: (x: number, y: number) => void;
  officeTexture: string | null;
}

const TowerView: React.FC<TowerViewProps> = ({ gameState, onPlaceRoom, hoverX, hoverY, setHover, officeTexture }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Convert pixel coordinate to grid coordinate
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Calculate grid X
    const gridX = Math.floor(x / CELL_WIDTH);
    
    // Calculate Floor
    // Total height = MAX_FLOORS * FLOOR_HEIGHT_PX
    const totalHeight = MAX_FLOORS * FLOOR_HEIGHT_PX;
    const floorIndex = Math.floor((totalHeight - y) / FLOOR_HEIGHT_PX);
    const floor = floorIndex + 1; // 1-based

    setHover(gridX, floor);
  };

  const handleClick = () => {
    if (hoverX >= 0 && hoverY > 0) {
      onPlaceRoom(hoverX, hoverY);
    }
  };

  const totalHeight = MAX_FLOORS * FLOOR_HEIGHT_PX;

  // --- SKY & AMBIANCE LOGIC ---

  const getCurrentHourFloat = () => {
    // Smooth hour based on ticks (100 ticks per hour)
    return gameState.hour + (gameState.time % 100) / 100;
  };

  const getSkyGradient = (currentHour: number) => {
    // Define Sky Palette Keyframes
    // t: Top Color [r,g,b], b: Bottom Color [r,g,b]
    const stops = [
        { h: 0, t: [0, 0, 10], b: [0, 0, 30] },        // Deep Night
        { h: 4, t: [0, 0, 20], b: [10, 10, 50] },      // Night fading
        { h: 5, t: [10, 20, 60], b: [120, 60, 60] },   // Dawn start
        { h: 6, t: [40, 80, 140], b: [255, 140, 80] }, // Sunrise Orange
        { h: 7, t: [70, 130, 200], b: [255, 200, 120] },// Golden Hour
        { h: 9, t: [100, 180, 255], b: [200, 230, 255] }, // Day Bright
        { h: 16, t: [100, 180, 255], b: [200, 230, 255] }, // Day Hold
        { h: 17, t: [80, 140, 210], b: [255, 210, 100] }, // Late Afternoon
        { h: 18, t: [50, 70, 140], b: [255, 120, 60] },   // Sunset Red
        { h: 19, t: [30, 40, 90], b: [160, 60, 60] },     // Dusk Purple
        { h: 20, t: [15, 20, 50], b: [60, 30, 50] },      // Twilight
        { h: 22, t: [0, 0, 10], b: [0, 0, 30] },          // Night
        { h: 24, t: [0, 0, 10], b: [0, 0, 30] },          // Wrap
    ];

    // Find current segment
    let start = stops[0];
    let end = stops[stops.length - 1];
    
    for (let i = 0; i < stops.length - 1; i++) {
        if (currentHour >= stops[i].h && currentHour < stops[i+1].h) {
            start = stops[i];
            end = stops[i+1];
            break;
        }
    }

    // Interpolate
    const range = end.h - start.h;
    const progress = (currentHour - start.h) / range;
    
    const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
    const lerpColor = (c1: number[], c2: number[], t: number) => 
        `rgb(${lerp(c1[0],c2[0],t)}, ${lerp(c1[1],c2[1],t)}, ${lerp(c1[2],c2[2],t)})`;

    return `linear-gradient(to bottom, ${lerpColor(start.t, end.t, progress)}, ${lerpColor(start.b, end.b, progress)})`;
  };

  const getStarOpacity = (currentHour: number) => {
    // Night: 22 to 4 (Full Stars)
    if (currentHour >= 22 || currentHour < 4) return 0.7;
    
    // Dawn Fade: 4 to 6
    if (currentHour >= 4 && currentHour < 6) {
        return 0.7 * (1 - (currentHour - 4) / 2);
    }
    
    // Dusk Fade In: 20 to 22
    if (currentHour >= 20 && currentHour < 22) {
        return 0.7 * ((currentHour - 20) / 2);
    }
    
    return 0;
  };

  const currentHourFloat = getCurrentHourFloat();
  const skyBackground = getSkyGradient(currentHourFloat);
  const starOpacity = getStarOpacity(currentHourFloat);

  // --- RENDER HELPERS ---

  const getRoomStyle = (type: RoomType, color: string) => {
      // Use AI Texture if available for Office
      if (type === RoomType.OFFICE && officeTexture) {
          return {
              backgroundImage: `url(${officeTexture})`,
              backgroundSize: 'contain', // Or cover, depending on generation aspect ratio
              backgroundRepeat: 'repeat-x',
              backgroundColor: color, // Fallback
          };
      }

      // Inline patterns for retro feel (Fallback)
      if (type === RoomType.OFFICE) {
          return {
              backgroundColor: color,
              backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0.2) 50%, transparent 50%), linear-gradient(rgba(255,255,255,0.2) 50%, transparent 50%)',
              backgroundSize: '10px 10px'
          };
      }
      if (type === RoomType.CONDO) {
           return {
              backgroundColor: color,
              backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.4) 2px, transparent 2.5px)',
              backgroundSize: '20px 20px'
           };
      }
      if (type === RoomType.RETAIL) {
           return {
               backgroundColor: color,
               backgroundImage: 'repeating-linear-gradient(45deg, rgba(0,0,0,0.05) 0px, rgba(0,0,0,0.05) 5px, transparent 5px, transparent 10px)'
           }
      }
      if (type === RoomType.LOBBY) {
           return {
               backgroundColor: color,
               backgroundImage: 'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%, #ccc)',
               backgroundSize: '20px 20px',
               backgroundPosition: '0 0, 10px 10px'
           }
      }
      return { backgroundColor: color };
  };

  return (
    <div 
        className="relative w-full h-full overflow-auto shadow-inner border-2 border-gray-600 cursor-crosshair"
        style={{ background: skyBackground }}
    >
       <div 
        ref={containerRef}
        className="relative mx-auto bg-transparent"
        style={{ width: TOWER_WIDTH_PX, height: totalHeight }}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
        onMouseLeave={() => setHover(-1, -1)}
       >
          {/* Stars */}
          <div 
            className="absolute inset-0 pointer-events-none transition-opacity duration-1000" 
            style={{
                backgroundImage: 'radial-gradient(white 1px, transparent 1px), radial-gradient(rgba(255,255,255,0.5) 1px, transparent 1px)', 
                backgroundSize: '50px 50px, 30px 30px',
                backgroundPosition: '0 0, 15px 15px',
                opacity: starOpacity
            }}
          />

          {/* Ground */}
          <div className="absolute bottom-0 w-full h-[4px] bg-[#5a4d41] z-0" style={{bottom: -4}} />

          {/* Grid Lines */}
          <div className="absolute inset-0 pointer-events-none opacity-10" 
               style={{ 
                 backgroundImage: `linear-gradient(to right, #000 1px, transparent 1px), linear-gradient(to bottom, #000 1px, transparent 1px)`,
                 backgroundSize: `${CELL_WIDTH}px ${FLOOR_HEIGHT_PX}px`
               }} 
          />

          {/* Rooms */}
          {gameState.rooms.map(room => {
             const bottomPos = (room.floor - 1) * FLOOR_HEIGHT_PX;
             return (
               <div
                 key={room.id}
                 className="absolute border border-black box-border flex items-center justify-center text-[10px] overflow-hidden select-none"
                 style={{
                   left: room.x * CELL_WIDTH,
                   bottom: bottomPos,
                   width: room.width * CELL_WIDTH,
                   height: FLOOR_HEIGHT_PX,
                   ...getRoomStyle(room.type, ROOM_STATS[room.type].color),
                   boxShadow: 'inset 2px 2px 0px rgba(255,255,255,0.5), inset -2px -2px 0px rgba(0,0,0,0.2)'
                 }}
               >
                 <span className="font-bold bg-white/50 px-1 rounded shadow-sm text-xs drop-shadow-md z-10">{ROOM_STATS[room.type].name}</span>
               </div>
             );
          })}

          {/* Elevators (Shafts + Cars) */}
          {gameState.elevators.map(ev => {
             const shaftHeight = (ev.maxFloor - ev.minFloor + 1) * FLOOR_HEIGHT_PX;
             const bottomPos = (ev.minFloor - 1) * FLOOR_HEIGHT_PX;
             const isFull = ev.passengers.length >= ev.capacity;
             
             // Calculate all floors this shaft covers
             const coveredFloors = Array.from({length: ev.maxFloor - ev.minFloor + 1}, (_, i) => ev.minFloor + i);

             return (
               <div key={ev.id} className="absolute pointer-events-none z-10"
                style={{
                  left: ev.x, // x is already pixel coord from shaft placement
                  bottom: bottomPos,
                  width: ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH,
                  height: shaftHeight,
                }}
               >
                 {/* Shaft Backgrounds (Per Floor) */}
                 {coveredFloors.map(f => (
                     <div key={f} 
                        className="absolute w-full border-x-2 border-[#333] bg-black/20 flex items-center justify-center"
                        style={{
                            height: FLOOR_HEIGHT_PX,
                            bottom: (f - ev.minFloor) * FLOOR_HEIGHT_PX,
                        }}
                     >
                        <span className="text-white/30 font-mono font-bold text-xl select-none" style={{textShadow: '0px 1px 0px rgba(255,255,255,0.1)'}}>
                            {f === 1 ? 'L' : f}
                        </span>
                     </div>
                 ))}
                 
                 {/* Car */}
                 <div className="absolute w-[34px] h-[36px] bg-[#902e2e] border border-black left-1/2 -translate-x-1/2 transition-none shadow-sm z-30"
                    style={{
                      bottom: ev.currentY - bottomPos + 2 // Relative to shaft bottom
                    }}
                 >
                    {/* Passenger Silhouettes Container */}
                    <div className="absolute inset-0 flex flex-wrap content-end justify-center px-[2px] pb-[1px] gap-[1px] z-10 overflow-hidden">
                       {ev.passengers.map((pId, idx) => (
                          <div 
                            key={pId} 
                            className="flex flex-col items-center"
                          >
                              {/* Head */}
                              <div className="w-[3px] h-[3px] bg-black rounded-full mb-[0.5px]"></div>
                              {/* Body - using index for deterministic variation */}
                              <div 
                                className="w-[4px] bg-black rounded-t-[1px]"
                                style={{
                                  height: (6 + (idx % 3)) + 'px'
                                }}
                              />
                          </div>
                       ))}
                    </div>

                    {/* Glass Door / Shine Effect */}
                    <div className={`absolute inset-0 bg-blue-200 pointer-events-none z-20 transition-all duration-200
                        ${ev.state === ElevatorState.OPEN ? 'opacity-0 w-0' : 'opacity-20 w-full'}
                    `} style={{borderRight: '1px solid rgba(255,255,255,0.4)'}}></div>
                    
                    {/* Status Light */}
                     <div className={`absolute top-0 right-0 w-1.5 h-1.5 z-30 ${isFull ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`}></div>
                 </div>
               </div>
             )
          })}

          {/* People */}
          {gameState.people.map(p => {
             // If inside elevator, don't render (they are now silhouettes inside the car)
             if (p.state === PersonState.RIDING_ELEVATOR) return null;

             const bottomPos = (p.floor - 1) * FLOOR_HEIGHT_PX;
             return (
               <div 
                 key={p.id}
                 className="absolute w-[10px] h-[18px] pointer-events-none z-40 transition-none flex justify-center"
                 style={{
                   left: p.x - 5,
                   bottom: bottomPos + 2,
                 }}
               >
                  {/* Body */}
                  <div 
                    className="w-full h-full rounded-sm border border-black/30"
                    style={{ backgroundColor: p.color }}
                  ></div>
                  
                  {/* Head */}
                  <div className="absolute -top-[5px] left-1/2 -translate-x-1/2 w-[6px] h-[6px] bg-[#ffdbac] rounded-full border border-black/30"></div>
                  
                  {/* Waiting Indicator */}
                  {p.state === PersonState.WAITING_FOR_ELEVATOR && (
                      <div className="absolute -top-[14px] left-1/2 -translate-x-1/2 text-[10px] font-bold text-red-600 animate-bounce">!</div>
                  )}
                  {/* Idle Indicator (Stuck) */}
                  {p.state === PersonState.IDLE && (
                      <div className="absolute -top-[14px] left-1/2 -translate-x-1/2 text-[10px] font-bold text-gray-600 animate-pulse">?</div>
                  )}
               </div>
             );
          })}
          
          {/* Placement Ghost */}
          {gameState.selectedTool && hoverX >= 0 && hoverY > 0 && (
             <div 
               className="absolute opacity-70 pointer-events-none border-2 border-white z-50 animate-pulse"
               style={{
                  left: hoverX * CELL_WIDTH,
                  bottom: (hoverY - 1) * FLOOR_HEIGHT_PX,
                  width: ROOM_STATS[gameState.selectedTool].width * CELL_WIDTH,
                  height: FLOOR_HEIGHT_PX,
                  backgroundColor: ROOM_STATS[gameState.selectedTool].color
               }}
             />
          )}

       </div>
    </div>
  );
};

export default TowerView;