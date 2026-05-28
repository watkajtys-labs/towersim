
import React, { useState } from 'react';
import { GameState, RoomType, ToolType, PersonState } from '../types';
import { ROOM_STATS, HOUR_TICK_MS } from '../constants';

interface ControlsProps {
  gameState: GameState;
  onSelectTool: (tool: ToolType | null) => void;
}

const Controls: React.FC<ControlsProps> = ({ gameState, onSelectTool }) => {
  const [isHelpOpen, setHelpOpen] = useState(true);

  const formatMoney = (amount: number) => `$${amount.toLocaleString()}`;
  const formatTime = (day: number, hour: number) => `Day ${day} - ${hour.toString().padStart(2, '0')}:00`;

  const getStarRating = () => {
      const pop = gameState.people.length;
      if (pop > 100) return "⭐⭐⭐⭐⭐";
      if (pop > 50) return "⭐⭐⭐⭐";
      if (pop > 20) return "⭐⭐⭐";
      if (pop > 10) return "⭐⭐";
      return "⭐";
  };

  const getInspectorMessage = () => {
      // 1. Tool Tips
      if (gameState.selectedTool) {
          if (gameState.selectedTool === 'DEMOLISH') {
              return "BULLDOZER: Click rooms or elevators to destroy them. Costs vary.";
          }
          const stats = ROOM_STATS[gameState.selectedTool];
          return `BUILDING: ${stats.name} | COST: $${stats.cost} | INCOME: $${stats.income}/day | CAPACITY: ${stats.capacity}`;
      }
      
      // 2. Critical Alerts
      if (!gameState.rooms.some(r => r.type === RoomType.OFFICE)) {
          return "⚠ WARNING: No Offices built! Build offices to attract tenants.";
      }
      
      // 3. Smart Advisor (Scheduling Hints)
      const waitingPeople = gameState.people.filter(p => p.state === PersonState.WAITING_FOR_ELEVATOR);
      const lobbyQueue = waitingPeople.filter(p => p.floor === 1).length;
      const upperQueue = waitingPeople.filter(p => p.floor > 1 && p.targetFloor === 1).length;

      if (lobbyQueue > 5 && gameState.hour >= 6 && gameState.hour <= 10) {
          return `⚠ ALERT: ${lobbyQueue} people waiting at Lobby! Enable UP PEAK mode to clear morning rush.`;
      }
      if (upperQueue > 5 && gameState.hour >= 16) {
          return `⚠ ALERT: ${upperQueue} people trying to leave! Enable DOWN PEAK mode to clear evening rush.`;
      }

      // 4. General Status
      if (gameState.hour === 0 && (gameState.time % HOUR_TICK_MS) < (HOUR_TICK_MS / 2)) return "Daily income collected.";
      
      const movingCount = gameState.elevators.reduce((acc,e) => acc + e.passengers.length, 0);
      if (movingCount > 0) return `TRANSPORT: ${movingCount} people currently in elevators.`;

      if (gameState.people.length > 0 && (gameState.time % HOUR_TICK_MS) < (HOUR_TICK_MS / 5)) return "Simulating tenant behavior...";

      return "Ready. Select a tool from the left menu to start building.";
  };

  return (
    <>
      {/* Top Status Bar */}
      <div className="fixed top-0 left-0 w-full h-10 bg-[#000080] text-white font-bold text-lg border-b-2 border-white shadow-md z-[60] flex items-center justify-between px-4 font-['VT323'] select-none">
         <div className="flex gap-6 items-center">
            <span className="text-yellow-300 mr-2">TOWER TYCOON 95</span>
            <span>{formatMoney(gameState.money)}</span>
            <span>{formatTime(gameState.day, gameState.hour)}</span>
            <span className="text-yellow-300 tracking-widest text-sm">{getStarRating()}</span>
            <span>Pop: {gameState.people.length}</span>
         </div>
         <div className="flex gap-4">
             <button 
                onClick={() => setHelpOpen(!isHelpOpen)}
                className="bg-[#c0c0c0] text-black border-t border-l border-white border-b border-r border-black px-2 text-sm active:border-t-black active:border-l-black active:border-b-white active:border-r-white"
             >
                 {isHelpOpen ? 'Close Help' : 'Help'}
             </button>
         </div>
      </div>

      {/* Left Sidebar - Tools */}
      <div className="fixed top-10 left-0 bottom-8 w-20 bg-[#c0c0c0] border-r-2 border-white border-t-2 border-t-white/50 flex flex-col p-1 gap-2 z-50 font-['VT323'] select-none shadow-xl overflow-y-auto">
           <div className="bg-[#000080] text-white px-1 text-center text-sm mb-1 shadow-sm border border-black/20">TOOLS</div>
           
           {/* Standard Build Tools */}
           {Object.values(RoomType).map((type) => {
              if (type === RoomType.LOBBY) return null;
              const stats = ROOM_STATS[type];
              const isSelected = gameState.selectedTool === type;
              const canAfford = gameState.money >= stats.cost;

              return (
                <button
                  key={type}
                  onClick={() => canAfford && onSelectTool(isSelected ? null : type)}
                  disabled={!canAfford}
                  className={`win95-btn p-1 flex flex-col items-center justify-center h-16 active:translate-y-[1px] relative shrink-0 transition-none
                    ${isSelected ? 'bg-white border-inset' : ''} 
                    ${!canAfford ? 'opacity-50 grayscale cursor-not-allowed' : ''}
                  `}
                >
                   <div className="w-14 h-4 mb-1 border-2 border-black/50 shadow-sm" style={{backgroundColor: stats.color}}></div>
                   <span className="leading-none text-base tracking-wide text-center mb-0.5 text-black">{stats.name}</span>
                   <span className={`text-xs font-bold ${canAfford ? 'text-green-900' : 'text-red-900'}`}>${stats.cost}</span>
                </button>
              )
          })}

          <div className="w-full h-[2px] bg-gray-500 my-1"></div>

          {/* Demolish Tool */}
          <button
              onClick={() => onSelectTool(gameState.selectedTool === 'DEMOLISH' ? null : 'DEMOLISH')}
              className={`win95-btn p-1 flex flex-col items-center justify-center h-16 active:translate-y-[1px] relative shrink-0 transition-none
                ${gameState.selectedTool === 'DEMOLISH' ? 'bg-red-200 border-inset' : 'bg-red-100'} 
              `}
          >
              <div className="w-14 h-6 mb-1 border-2 border-black bg-red-600 text-white flex items-center justify-center text-xs">X</div>
              <span className="leading-none text-base tracking-wide text-center text-red-900">DEMOLISH</span>
          </button>
      </div>

      {/* Bottom Inspector Bar */}
      <div className="fixed bottom-0 left-0 w-full h-8 bg-[#c0c0c0] border-t-2 border-white flex items-center px-2 z-50 font-['VT323'] select-none">
          <div className="win95-inset bg-white px-2 py-0.5 w-full flex items-center text-sm text-black whitespace-nowrap overflow-hidden">
             <span className="animate-pulse mr-2 text-blue-800">➤</span>
             {getInspectorMessage()}
          </div>
      </div>

      {/* Dismissible Help Window */}
      {isHelpOpen && (
         <div className="fixed top-16 right-4 w-64 win95-window z-[70] font-['VT323'] shadow-2xl">
            <div className="bg-[#000080] text-white px-1 py-0.5 flex justify-between items-center text-sm font-bold">
                <span>Help Topics</span>
                <button 
                    onClick={() => setHelpOpen(false)}
                    className="bg-[#c0c0c0] text-black w-4 h-4 flex items-center justify-center border-t border-l border-white border-b border-r border-black text-xs leading-none active:border-t-black active:border-l-black"
                >
                    X
                </button>
            </div>
            <div className="p-2 text-sm leading-tight bg-[#c0c0c0]">
                 <ul className="list-disc pl-4 space-y-1">
                     <li><strong>Elevators:</strong> Connect floors. Vital for movement.</li>
                     <li><strong>Scheduler:</strong> Use UP PEAK for morning rush (7-10am) and DOWN PEAK for evening (5-7pm).</li>
                     <li><strong>Skylobby:</strong> Allows people to transfer between different elevator shafts. Use these to build taller!</li>
                     <li><strong>Offices:</strong> Generate daily income.</li>
                     <li><strong>Condos:</strong> Increase population.</li>
                 </ul>
                 <div className="mt-3 pt-2 border-t border-gray-500 text-center text-gray-600 text-xs">
                     Tip: Click an elevator shaft to open the Inspector and set schedules.
                 </div>
            </div>
         </div>
      )}
    </>
  );
};

export default Controls;
