import React from 'react';
import { GameState, RoomType } from '../types';
import { ROOM_STATS } from '../constants';

interface ControlsProps {
  gameState: GameState;
  onSelectTool: (tool: RoomType | null) => void;
}

const Controls: React.FC<ControlsProps> = ({ gameState, onSelectTool }) => {
  
  const formatMoney = (amount: number) => {
    return `$${amount.toLocaleString()}`;
  };

  const formatTime = (day: number, hour: number) => {
    return `Day ${day} - ${hour.toString().padStart(2, '0')}:00`;
  };

  const getStarRating = () => {
      if (gameState.people.length > 100) return "⭐⭐⭐⭐⭐";
      if (gameState.people.length > 50) return "⭐⭐⭐⭐";
      if (gameState.people.length > 20) return "⭐⭐⭐";
      if (gameState.people.length > 10) return "⭐⭐";
      return "⭐";
  };

  const hasOffices = gameState.rooms.some(r => r.type === RoomType.OFFICE);

  return (
    <>
      {/* Top Status Bar */}
      <div className="fixed top-0 left-0 w-full h-10 bg-[#000080] text-white font-bold text-lg border-b-2 border-white shadow-md z-[60] flex items-center justify-between px-4 font-['VT323']">
         <div className="flex gap-6">
            <span>{formatMoney(gameState.money)}</span>
            <span>{formatTime(gameState.day, gameState.hour)}</span>
            <span className="text-yellow-300">{getStarRating()}</span>
            <span>Pop: {gameState.people.length}</span>
         </div>
         <div className="text-sm text-gray-300">TOWER TYCOON 95</div>
      </div>

      {/* Bottom Controls */}
      <div className="fixed bottom-0 left-0 w-full h-44 bg-[#c0c0c0] border-t-2 border-white flex gap-4 p-2 shadow-lg z-50 font-['VT323'] overflow-x-auto">
        
        {/* Build Tools */}
        <div className="win95-window p-1 flex flex-col gap-1 min-w-[300px]">
           <div className="bg-[#000080] text-white px-1 text-sm mb-1">CONSTRUCTION</div>
           <div className="grid grid-cols-3 gap-2 p-2 win95-inset bg-[#dfdfdf] h-full">
              {Object.values(RoomType).map((type) => {
                  if (type === RoomType.LOBBY) return null; // Lobby is auto
                  const stats = ROOM_STATS[type];
                  const isSelected = gameState.selectedTool === type;
                  const canAfford = gameState.money >= stats.cost;

                  return (
                    <button
                      key={type}
                      onClick={() => canAfford && onSelectTool(isSelected ? null : type)}
                      disabled={!canAfford}
                      className={`win95-btn p-1 flex flex-col items-center justify-center text-xs h-20 active:translate-y-[1px] ${isSelected ? 'bg-white border-inset' : ''} ${!canAfford ? 'opacity-50 grayscale' : ''}`}
                    >
                       <div className="w-8 h-8 mb-1 border border-black" style={{backgroundColor: stats.color}}></div>
                       <span className="font-bold">{stats.name}</span>
                       <span className="text-red-700">${stats.cost}</span>
                    </button>
                  )
              })}
           </div>
        </div>

        {/* Info Panel */}
        <div className="win95-window p-1 flex flex-col gap-1 w-[250px] flex-shrink-0">
            <div className="bg-[#000080] text-white px-1 text-sm mb-1">INSPECTOR</div>
            <div className="win95-inset bg-white p-2 h-full text-sm overflow-y-auto leading-tight font-mono">
               {!hasOffices && (
                   <p className="mb-2 text-red-600 animate-pulse font-bold">⚠ NO OFFICES BUILT!<br/>People need jobs to come to your tower.</p>
               )}
               <p className="mb-2 underline font-bold">Latest Events:</p>
               {gameState.hour === 0 && <p className="text-blue-600">- New Day! Rent collected.</p>}
               {gameState.people.length > 0 && gameState.time % 100 < 5 && <p>- People are moving.</p>}
               {gameState.elevators.some(e => e.passengers.length > 0) && <p className="text-green-600">- Elevator transporting {gameState.elevators.reduce((acc,e) => acc + e.passengers.length, 0)} pax.</p>}
               
               {gameState.selectedTool ? (
                   <div className="mt-2 p-1 bg-yellow-100 border border-yellow-500">
                       Selected: {ROOM_STATS[gameState.selectedTool].name}<br/>
                       Cost: ${ROOM_STATS[gameState.selectedTool].cost}<br/>
                       Income: ${ROOM_STATS[gameState.selectedTool].income}/day
                   </div>
               ) : (
                   <p className="mt-4 text-gray-500 italic">Select a tool to build...</p>
               )}
            </div>
        </div>

        {/* Instructions */}
         <div className="win95-window p-1 flex flex-col gap-1 w-[250px] flex-shrink-0">
            <div className="bg-[#000080] text-white px-1 text-sm mb-1">HELP</div>
             <div className="win95-inset bg-white p-2 h-full text-xs">
                 1. Build Elevators FIRST. They connect floors.<br/>
                 2. Build Offices for income.<br/>
                 3. Build Condos for population.<br/>
                 4. Watch people queue! If queues get too long, build more elevators.
             </div>
         </div>

      </div>
    </>
  );
};

export default Controls;