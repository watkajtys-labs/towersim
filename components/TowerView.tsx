import React, { useRef, useMemo } from 'react';
import { GameState, RoomType, ElevatorState, PersonState, ToolType, Room, Elevator } from '../types';
import { CELL_WIDTH, FLOOR_HEIGHT_PX, TOWER_WIDTH_PX, ROOM_STATS, MAX_FLOORS } from '../constants';
import { isValidPlacement } from '../utils/gameLogic';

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

  // Performance: Create a set of occupied room IDs for O(1) lookup during render
  const occupiedRoomIds = useMemo(() => {
    const ids = new Set<string>();
    gameState.people.forEach(p => {
        if (p.state === PersonState.WORKING && p.destinationRoomId) {
            ids.add(p.destinationRoomId);
        }
    });
    return ids;
  }, [gameState.people]);

  // Convert pixel coordinate to grid coordinate
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Calculate grid X
    const gridX = Math.floor(x / CELL_WIDTH);
    
    // Calculate Floor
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
    return gameState.hour + (gameState.time % 100) / 100;
  };

  const getSkyGradient = (currentHour: number) => {
    const stops = [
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

    let start = stops[0];
    let end = stops[stops.length - 1];
    
    for (let i = 0; i < stops.length - 1; i++) {
        if (currentHour >= stops[i].h && currentHour < stops[i+1].h) {
            start = stops[i];
            end = stops[i+1];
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

  const currentHourFloat = getCurrentHourFloat();
  const skyBackground = getSkyGradient(currentHourFloat);
  const starOpacity = getStarOpacity(currentHourFloat);

  // --- RENDER HELPERS ---

  const getRoomBaseStyle = (type: RoomType, color: string, isOccupied: boolean) => {
      // 1. OFFICE
      if (type === RoomType.OFFICE) {
          if (isOccupied) {
              return {
                  backgroundColor: '#cceeff', // Lit window
                  backgroundImage: `linear-gradient(#add8e6 1px, transparent 1px), linear-gradient(90deg, #add8e6 1px, transparent 1px)`,
                  backgroundSize: '10px 20px',
                  boxShadow: 'inset 0 0 10px rgba(255,255,255,0.5)'
              };
          } else {
              return {
                  backgroundColor: '#1a2a3a', // Dark window
                  backgroundImage: `linear-gradient(#2a3a4a 1px, transparent 1px), linear-gradient(90deg, #2a3a4a 1px, transparent 1px)`,
                  backgroundSize: '10px 20px',
                  boxShadow: 'inset 0 0 10px rgba(0,0,0,0.8)'
              };
          }
      }

      // 2. CONDO
      if (type === RoomType.CONDO) {
           if (isOccupied) {
               return {
                  backgroundColor: '#f0d0a0', // Warm light
                  boxShadow: 'inset 0 0 15px rgba(255, 200, 100, 0.5)'
               };
           } else {
               return {
                  backgroundColor: '#3d2e24', // Lights out
                  backgroundImage: 'none'
               };
           }
      }

      // 3. RETAIL
      if (type === RoomType.RETAIL) {
           if (isOccupied) {
               return {
                   backgroundColor: '#fff5f5',
                   backgroundImage: 'repeating-linear-gradient(90deg, #ffe0e0 0px, #ffe0e0 20px, #fff5f5 20px, #fff5f5 40px)',
                   boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.1)'
               }
           } else {
               return {
                   backgroundColor: '#2a1a1a', // Closed - matching pattern but dark
                   backgroundImage: 'repeating-linear-gradient(90deg, #1a0a0a 0px, #1a0a0a 20px, #2a1a1a 20px, #2a1a1a 40px)',
                   boxShadow: 'inset 0 0 10px rgba(0,0,0,0.8)'
               }
           }
      }

      // 4. LOBBY
      if (type === RoomType.LOBBY) {
           return {
               backgroundColor: '#8C7B6C', // Warm gray/beige stone
               borderTop: '2px solid #5C4B3C',
               borderBottom: '6px solid #2C1B0C', // Dark floor strip
               boxShadow: 'inset 0 5px 15px rgba(0,0,0,0.3)',
           }
      }

      // 5. STAIRS
      if (type === RoomType.STAIRS) {
        return {
            backgroundColor: 'transparent',
            // No background color, purely overlaid
        }
      }

      return { backgroundColor: color };
  };

  // Ghost Validity & Demolish Targeting Logic
  let ghostValid = false;
  let ghostReason = "";
  let demolishTarget: Room | Elevator | undefined = undefined;
  
  if (gameState.selectedTool && hoverX >= 0 && hoverY > 0) {
      if (gameState.selectedTool === 'DEMOLISH') {
          // Identify what we are hovering over
          const roomHere = gameState.rooms.find(r => 
            r.floor === hoverY && hoverX >= r.x && hoverX < r.x + r.width
          );
          
          const elevatorHere = gameState.elevators.find(e => {
            const width = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width;
            const eX = Math.floor(e.x / CELL_WIDTH);
            return hoverY >= e.minFloor && hoverY <= e.maxFloor &&
                   hoverX >= eX && hoverX < eX + width;
          });

          if (roomHere) demolishTarget = roomHere;
          if (elevatorHere) demolishTarget = elevatorHere;
          
          ghostValid = !!demolishTarget;
      } else {
          // Building logic
          const check = isValidPlacement(gameState, hoverX, hoverY, gameState.selectedTool);
          ghostValid = check.valid;
          ghostReason = check.reason || "";
      }
  }

  // --- RENDERING PASSES ---
  // We want standard rooms first, then stairs on top.
  const standardRooms = gameState.rooms.filter(r => r.type !== RoomType.STAIRS);
  const stairRooms = gameState.rooms.filter(r => r.type === RoomType.STAIRS);

  // Helper to render a room
  const renderRoom = (room: Room) => {
     const bottomPos = (room.floor - 1) * FLOOR_HEIGHT_PX;
     const isOccupied = occupiedRoomIds.has(room.id);
     const style = getRoomBaseStyle(room.type, ROOM_STATS[room.type].color, isOccupied);
     const isStairs = room.type === RoomType.STAIRS;
     const roomWidthPx = room.width * CELL_WIDTH;

     return (
       <div
         key={room.id}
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
         {/* --- STAIRS SPECIAL RENDER --- */}
         {isStairs && (
             <svg width="100%" height="100%" viewBox={`0 0 ${roomWidthPx} ${FLOOR_HEIGHT_PX}`} preserveAspectRatio="none" className="drop-shadow-sm">
                 <defs>
                     {/* Step pattern for the ramp */}
                     <pattern id="stepPattern" x="0" y="0" width="8" height="8" patternUnits="userSpaceOnUse">
                         <line x1="0" y1="0" x2="0" y2="8" stroke="#444" strokeWidth="2" />
                     </pattern>
                 </defs>

                 {/* Switchback Design:
                     Starts Bottom Left (15px inset)
                     Goes to Mid Right (15px inset)
                     Goes to Top Left (15px inset)
                 */}
                 <path 
                    d={`M 15 ${FLOOR_HEIGHT_PX} 
                        L ${roomWidthPx-15} ${FLOOR_HEIGHT_PX * 0.5} 
                        L 15 0`}
                    stroke="#888"
                    strokeWidth="6"
                    fill="none"
                    strokeLinecap="square"
                    strokeLinejoin="round"
                 />
                 {/* Inner Detail Line (Steps) */}
                 <path 
                    d={`M 15 ${FLOOR_HEIGHT_PX} 
                        L ${roomWidthPx-15} ${FLOOR_HEIGHT_PX * 0.5} 
                        L 15 0`}
                    stroke="#666"
                    strokeWidth="2"
                    fill="none"
                    strokeDasharray="4 4"
                    strokeLinecap="butt"
                 />
                 
                 {/* Landings */}
                 <rect x="10" y={FLOOR_HEIGHT_PX - 2} width="10" height="2" fill="#555" />
                 <rect x={roomWidthPx - 20} y={(FLOOR_HEIGHT_PX/2) - 1} width="10" height="2" fill="#555" />
                 <rect x="10" y="0" width="10" height="2" fill="#555" />
             </svg>
         )}

         {/* --- ABSTRACTED ACTIVITY LAYERS (Regular Rooms) --- */}

         {/* 1. OFFICE: Silhouettes (Desks/Workers) */}
         {room.type === RoomType.OFFICE && isOccupied && (
            <div className="absolute bottom-0 w-full h-full flex items-end justify-around px-2 pb-[1px] opacity-70">
                {/* Randomized static silhouettes to look like busy desks */}
                <div className="w-2 h-3 bg-black/40 rounded-t-sm"></div>
                <div className="w-3 h-2 bg-black/30 rounded-t-sm"></div>
                <div className="w-2 h-4 bg-black/50 rounded-t-sm"></div>
            </div>
         )}

         {/* 2. CONDO: Silhouettes (Residents relaxing) + TV Flicker */}
         {room.type === RoomType.CONDO && isOccupied && (
             <>
                {/* TV Glow */}
                <div className="absolute inset-0 bg-blue-400/20 animate-pulse mix-blend-overlay pointer-events-none" style={{animationDuration: '3s'}}></div>
                
                {/* Silhouettes: 1 person standing, 1 sitting/couch */}
                <div className="absolute bottom-0 w-full h-full flex items-end justify-start px-4 pb-[1px] opacity-60 gap-4">
                    {/* Couch/Person sitting */}
                    <div className="w-4 h-2 bg-black/40 rounded-t-md"></div> 
                    {/* Person standing near window/lamp */}
                    <div className="w-2 h-5 bg-black/40 rounded-t-full"></div>
                </div>

                 {/* Little lamp */}
                 <div className="absolute bottom-2 right-4 w-1 h-1 bg-yellow-200 rounded-full shadow-[0_0_8px_4px_rgba(255,200,100,0.6)]"></div>
             </>
         )}

         {/* 3. RETAIL: Silhouettes (Shop counter + Shoppers) + Brightness */}
         {room.type === RoomType.RETAIL && isOccupied && (
             <>
                {/* Sign */}
                 <div className="absolute top-1 right-2 w-8 h-2 bg-red-500/80 rounded-sm flex items-center justify-center">
                     <div className="w-full h-[1px] bg-white/50 animate-pulse"></div>
                 </div>
                
                {/* Silhouettes: Counter and Clerk */}
                <div className="absolute bottom-0 w-full h-full flex items-end justify-between px-3 pb-[1px] opacity-70">
                     {/* Customer browsing */}
                     <div className="w-2 h-4 bg-black/40 rounded-t-full mx-2"></div>
                     
                     {/* Counter + Clerk */}
                     <div className="flex items-end">
                        <div className="w-2 h-5 bg-black/50 rounded-t-full -mr-1 z-10"></div> {/* Clerk */}
                        <div className="w-8 h-3 bg-black/30 rounded-t-sm"></div> {/* Counter */}
                     </div>
                </div>
             </>
         )}
         
         {/* 4. LOBBY: Decor & Structure */}
         {room.type === RoomType.LOBBY && (
             <>
                 {/* Pillars overlay */}
                 <div className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{
                        backgroundImage: `
                            linear-gradient(90deg, 
                                rgba(0,0,0,0.2) 0px, 
                                rgba(0,0,0,0.2) 2px, 
                                transparent 2px
                            )
                        `,
                        backgroundSize: `${CELL_WIDTH * 2}px 100%` // Pillar every 80px (2 cells)
                    }}
                 />
                 
                 {/* Layout Container */}
                 <div className="absolute inset-0 flex items-end justify-between px-10 pb-[6px]">
                     
                     {/* Left Wing Entrances */}
                     <div className="flex gap-8">
                         {[1,2,3].map(i => (
                             <div key={`l-${i}`} className="w-10 h-8 bg-[#222] border-x border-t border-[#444] flex relative group">
                                 <div className="w-1/2 h-full border-r border-[#444]/50 bg-blue-500/10"></div>
                                 <div className="w-1/2 h-full bg-blue-500/10"></div>
                                 <div className="absolute -top-3 w-full text-center text-[8px] text-white/30">EXIT</div>
                             </div>
                         ))}
                     </div>

                     {/* Center Concierge */}
                     <div className="flex flex-col items-center">
                         <div className="bg-[#4a3b30] text-[8px] text-[#dacbb0] px-1 rounded-t-sm tracking-widest mb-[1px]">CONCIERGE</div>
                         <div className="w-24 h-4 bg-[#5c4b3c] border-t-2 border-[#7c6b5c] relative shadow-md">
                             {/* Receptionist */}
                             <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-900 rounded-full"></div>
                         </div>
                     </div>

                     {/* Right Wing Entrances */}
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

         {/* Room Label */}
         {room.type !== RoomType.LOBBY && room.type !== RoomType.STAIRS && (
             <span className={`font-bold px-1 rounded shadow-sm text-xs drop-shadow-md z-10 transition-colors duration-1000 
                ${isOccupied ? 'bg-white/40 text-black' : 'bg-black/40 text-white/40'}`}>
                {ROOM_STATS[room.type].name}
             </span>
         )}
       </div>
     );
  }

  return (
    <div 
        className="relative w-full h-full overflow-auto shadow-inner border-2 border-gray-600 cursor-crosshair"
        style={{ background: skyBackground }}
    >
       <div 
        ref={containerRef}
        className="relative mx-auto bg-transparent overflow-hidden"
        style={{ width: TOWER_WIDTH_PX, height: totalHeight }}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
        onMouseLeave={() => setHover(-1, -1)}
       >
          {/* Stars */}
          <div 
            className="absolute inset-0 pointer-events-none transition-opacity duration-1000" 
            style={{
                backgroundImage: 
                  'radial-gradient(rgba(255,255,255,0.9) 1px, transparent 1px), ' + 
                  'radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), ' + 
                  'radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1px)', 
                backgroundSize: '433px 433px, 277px 277px, 167px 167px',
                backgroundPosition: '0 0, 40px 70px, 100px 120px',
                opacity: starOpacity
            }}
          />

          {/* Ground */}
          <div className="absolute bottom-0 w-full h-[4px] bg-[#5a4d41] z-0" style={{bottom: -4}} />

          {/* 1. RENDER STANDARD ROOMS (Bottom Layer) */}
          {standardRooms.map(renderRoom)}

          {/* 2. RENDER STAIRS (Overlay Layer) */}
          {stairRooms.map(renderRoom)}

          {/* Elevators (Shafts + Cars) */}
          {gameState.elevators.map(ev => {
             const shaftHeight = (ev.maxFloor - ev.minFloor + 1) * FLOOR_HEIGHT_PX;
             const bottomPos = (ev.minFloor - 1) * FLOOR_HEIGHT_PX;
             const isFull = ev.passengers.length >= ev.capacity;
             
             // Calculate all floors this shaft covers
             const coveredFloors = Array.from({length: ev.maxFloor - ev.minFloor + 1}, (_, i) => ev.minFloor + i);
             const shaftWidthPx = ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH;

             return (
               <div key={ev.id} className="absolute pointer-events-none z-10"
                style={{
                  left: ev.x, // x is already pixel coord from shaft placement
                  bottom: bottomPos,
                  width: shaftWidthPx,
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

                 {/* CABLES - SIDE CABLES ONLY (Center removed) */}
                 <div className="absolute left-1/3 top-0 bottom-0 w-[1px] bg-black/20 z-0"></div>
                 <div className="absolute right-1/3 top-0 bottom-0 w-[1px] bg-black/20 z-0"></div>
                 
                 {/* Car */}
                 <div className="absolute w-[34px] h-[36px] bg-[#902e2e] border border-black left-1/2 -translate-x-1/2 transition-none shadow-md z-30"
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

          {/* People - Filtered so working people are invisible (handled by room visuals) */}
          {gameState.people.map(p => {
             // If inside elevator, don't render (they are now silhouettes inside the car)
             if (p.state === PersonState.RIDING_ELEVATOR) return null;
             // If working, don't render
             if (p.state === PersonState.WORKING) return null;

             const bottomPos = (p.floor - 1) * FLOOR_HEIGHT_PX;
             
             // STAIRS RENDER LOGIC
             // We use precise Lerp to move the person along the switchback vectors
             if (p.state === PersonState.USING_STAIRS) {
                const isGoingUp = p.targetFloor > p.floor;
                const progress = 1 - (p.stateTimer / 60); // 0 -> 1

                // Stair Geometry (Must match SVG)
                const stairWidth = ROOM_STATS[RoomType.STAIRS].width * CELL_WIDTH; 
                const xLeft = 15;
                const xRight = stairWidth - 15;
                const yBottom = 0;
                const yMid = 20; // 50% height
                const yTop = 40; // 100% height

                let xOffset = 0;
                let yOffset = 0;

                // Path Calculation
                if (isGoingUp) {
                    // Floor 1 -> 2. Moving UP.
                    // 1st Half: Left-Bottom -> Right-Mid
                    // 2nd Half: Right-Mid -> Left-Top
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
                    // Floor 2 -> 1. Moving DOWN.
                    // Person base is Floor 2 (at +40px relative to floor 1).
                    // We need negative offsets to go down.
                    // 1st Half: Left-Top -> Right-Mid (Relative to Floor 2 base)
                    // Visual Start: 0 (Top of SVG is 0 relative to Floor 2 base)
                    
                    if (progress < 0.5) {
                        const t = progress / 0.5;
                        xOffset = xLeft + (xRight - xLeft) * t;
                        yOffset = 0 + (-20 - 0) * t; // Down 20px
                    } else {
                        const t = (progress - 0.5) / 0.5;
                        xOffset = xRight + (xLeft - xRight) * t;
                        yOffset = -20 + (-40 - (-20)) * t; // Down another 20px
                    }
                }

                // Snap X to the stair room location
                const stairRoom = gameState.rooms.find(r => r.id === p.usingStairId);
                let finalX = p.x;
                if (stairRoom) {
                    finalX = (stairRoom.x * CELL_WIDTH) + xOffset;
                }

                return (
                   <div 
                     key={p.id}
                     className="absolute w-[10px] h-[18px] pointer-events-none z-40 transition-none flex justify-center"
                     style={{
                       left: finalX - 5,
                       bottom: bottomPos + 2 + yOffset,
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
                  
                  {/* Idle Indicator (Stuck) */}
                  {p.state === PersonState.IDLE && (
                      <div className="absolute -top-[14px] left-1/2 -translate-x-1/2 text-[10px] font-bold text-gray-600 animate-pulse">?</div>
                  )}
               </div>
             );
          })}
          
          {/* Placement Ghost */}
          {gameState.selectedTool && hoverX >= 0 && hoverY > 0 && (
            gameState.selectedTool === 'DEMOLISH' ? (
                demolishTarget ? (
                   // DEMOLISH TARGET HIGHLIGHT (Full size)
                   <div 
                    className="absolute z-50 pointer-events-none bg-red-600/50 border-4 border-red-600 animate-pulse flex items-center justify-center"
                    style={{
                        // Determine positioning based on what we are targeting
                        left: 'width' in demolishTarget 
                            ? (demolishTarget as Room).x * CELL_WIDTH // Room
                            : (demolishTarget as Elevator).x,          // Elevator (already px)
                        
                        bottom: 'minFloor' in demolishTarget
                            ? ((demolishTarget as Elevator).minFloor - 1) * FLOOR_HEIGHT_PX // Elevator
                            : ((demolishTarget as Room).floor - 1) * FLOOR_HEIGHT_PX,       // Room
                        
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
                    // Demolish Cursor (Nothing targeted)
                    <div 
                      className={`absolute pointer-events-none border-2 border-dashed border-red-500 z-50 flex items-center justify-center opacity-50`}
                      style={{
                        left: hoverX * CELL_WIDTH,
                        bottom: (hoverY - 1) * FLOOR_HEIGHT_PX,
                        width: CELL_WIDTH,
                        height: FLOOR_HEIGHT_PX,
                      }}
                    >
                    </div>
                )
            ) : (
                // Build Ghost
                <div 
                  className={`absolute pointer-events-none border-2 z-50 transition-colors duration-100 flex items-center justify-center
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
                    {/* Visual indicator for invalid placement */}
                    {!ghostValid && <span className="text-white font-bold drop-shadow-md text-xs p-1 text-center bg-black/50">{ghostReason}</span>}
                    {ghostValid && <span className="text-black/50 font-bold">{ROOM_STATS[gameState.selectedTool as RoomType].name}</span>}
                </div>
            )
          )}

       </div>
    </div>
  );
};

export default TowerView;