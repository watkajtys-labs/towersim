
import React, { useState, useEffect } from 'react';
import { Elevator, Person, PersonState, RoomType, ElevatorMode } from '../types';
import { MAX_FLOORS, ROOM_STATS, CELL_WIDTH } from '../constants';

interface ElevatorInspectorProps {
  selectedId: string;
  elevators: Elevator[];
  people: Person[];
  currentHour: number;
  onClose: () => void;
  onUpdate: (id: string, updates: Partial<Elevator>) => void;
}

type InspectorMode = 'SERVICE' | 'HOME';
type CarTab = 'CONTROLS' | 'SCHEDULE';

const ElevatorInspector: React.FC<ElevatorInspectorProps> = ({ selectedId, elevators, people, currentHour, onClose, onUpdate }) => {
  const [mode, setMode] = useState<InspectorMode>('SERVICE');
  const [carTab, setCarTab] = useState<CarTab>('CONTROLS');
  
  const [isDragging, setIsDragging] = useState(false);
  const [dragAction, setDragAction] = useState<boolean>(true); // For Service: true=ON, false=OFF
  const [dragMode, setDragMode] = useState<ElevatorMode>(ElevatorMode.NORMAL); // For Scheduler: Brush Color
  const [selectedBrush, setSelectedBrush] = useState<ElevatorMode>(ElevatorMode.UP_PEAK);
  
  const [focusedCarId, setFocusedCarId] = useState<string | null>(null);

  // 1. Identify the Shaft Group
  const targetElevator = elevators.find(e => e.id === selectedId);
  if (!targetElevator) return null;

  const shaftCars = elevators
    .filter(e => Math.abs(e.x - targetElevator.x) < 1)
    .sort((a, b) => a.id.localeCompare(b.id));

  // 2. Global Mouse Up for Dragging
  useEffect(() => {
      const handleGlobalMouseUp = () => setIsDragging(false);
      window.addEventListener('mouseup', handleGlobalMouseUp);
      return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  // 3. Service Toggle Logic
  const toggleFloor = (elevator: Elevator, floorIndex: number, forceState?: boolean) => {
    const newServiced = [...elevator.servicedFloors];
    const newState = forceState !== undefined ? forceState : !newServiced[floorIndex];
    if (newServiced[floorIndex] === newState) return;

    newServiced[floorIndex] = newState;
    onUpdate(elevator.id, { servicedFloors: newServiced });
  };

  const handleCellMouseDown = (elevator: Elevator, floor: number, currentServiceState: boolean) => {
      if (mode === 'HOME') {
          onUpdate(elevator.id, { returnFloor: floor });
      } else if (mode === 'SERVICE') {
          setIsDragging(true);
          const newState = !currentServiceState;
          setDragAction(newState);
          toggleFloor(elevator, floor - 1, newState);
      }
  };

  const handleCellMouseEnter = (elevator: Elevator, floor: number) => {
      if (mode === 'SERVICE' && isDragging) {
          toggleFloor(elevator, floor - 1, dragAction);
      }
  };

  const handleCellContextMenu = (e: React.MouseEvent, elevator: Elevator, floor: number) => {
      e.preventDefault();
      onUpdate(elevator.id, { returnFloor: floor });
  };

  // 4. Scheduler Paint Logic
  const handleScheduleMouseDown = (car: Elevator, hour: number) => {
      setIsDragging(true);
      setDragMode(selectedBrush);
      updateSchedule(car, hour, selectedBrush);
  };

  const handleScheduleMouseEnter = (car: Elevator, hour: number) => {
      if (isDragging) {
          updateSchedule(car, hour, dragMode);
      }
  };

  const updateSchedule = (car: Elevator, hour: number, newMode: ElevatorMode) => {
      const schedule = car.schedule ? [...car.schedule] : Array(24).fill(ElevatorMode.NORMAL);
      if (schedule[hour] !== newMode) {
          schedule[hour] = newMode;
          onUpdate(car.id, { schedule });
      }
  };

  const getQueueStats = (floor: number) => {
    const floorPeople = people.filter(p => 
        p.state === PersonState.WAITING_FOR_ELEVATOR && 
        p.floor === floor && 
        p.waitingAtShaftX !== undefined &&
        Math.abs(p.waitingAtShaftX - targetElevator.x) < (ROOM_STATS[RoomType.ELEVATOR_SHAFT].width * CELL_WIDTH * 2)
    );

    let up = 0;
    let down = 0;
    let maxWait = 0;

    floorPeople.forEach(p => {
        if (p.targetFloor > p.floor) up++;
        else down++;
        if (p.waitingTick > maxWait) maxWait = p.waitingTick;
    });

    return { up, down, maxWait };
  };

  const getStressColorClass = (waitTicks: number) => {
      if (waitTicks > 26400) return 'text-red-500 animate-pulse';
      if (waitTicks > 13200) return 'text-yellow-400';
      return 'text-green-400';
  };

  // --- DETAIL VIEW RENDER (SINGLE CAR) ---
  const focusedCar = shaftCars.find(c => c.id === focusedCarId);
  
  if (focusedCar) {
    const passengers = people.filter(p => focusedCar.passengers.includes(p.id));
    const floorRange = Array.from({length: focusedCar.maxFloor - focusedCar.minFloor + 1}, (_, i) => focusedCar.maxFloor - i);

    return (
        <div 
            className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 win95-window z-[100] shadow-2xl font-['VT323'] flex flex-col w-[400px] h-[550px]"
        >
            <div className="bg-[#000080] text-white px-2 py-1 flex justify-between items-center select-none shrink-0">
                <span className="font-bold text-sm">Car Control - {focusedCar.id.slice(-4)}</span>
                <button onClick={onClose} className="bg-[#c0c0c0] text-black w-4 h-4 flex items-center justify-center border-t border-l border-white border-b border-r border-black text-xs leading-none active:border-t-black active:border-l-black">X</button>
            </div>
            
            <div className="flex-1 p-2 bg-[#c0c0c0] flex flex-col min-h-0">
                <button 
                    onClick={() => { setFocusedCarId(null); setCarTab('CONTROLS'); }} 
                    className="mb-2 px-2 py-1 text-sm font-bold border-white border-t border-l border-b-black border-r-black bg-[#c0c0c0] shadow-sm active:border-t-black active:border-l-black w-full text-left"
                >
                    &lt; Back to Shaft View
                </button>

                {/* CAR TABS */}
                <div className="flex gap-1 mb-2">
                    <button 
                       onClick={() => setCarTab('CONTROLS')}
                       className={`flex-1 py-1 text-sm font-bold border-2 ${carTab === 'CONTROLS' ? 'bg-white border-gray-600 border-t-black border-l-black' : 'bg-[#c0c0c0] border-white border-b-black border-r-black'}`}
                    >
                        Controls & Manifest
                    </button>
                    <button 
                       onClick={() => setCarTab('SCHEDULE')}
                       className={`flex-1 py-1 text-sm font-bold border-2 ${carTab === 'SCHEDULE' ? 'bg-white border-gray-600 border-t-black border-l-black' : 'bg-[#c0c0c0] border-white border-b-black border-r-black'}`}
                    >
                        Schedule
                    </button>
                </div>

                {carTab === 'CONTROLS' && (
                    <div className="flex flex-1 min-h-0 gap-2">
                        {/* LEFT COLUMN: SHAFT CONTROLLER */}
                        <div className="w-40 flex flex-col">
                            <div className="text-xs font-bold mb-1 border-b border-gray-600 pb-0.5">Service Stops</div>
                            <div className="flex-1 bg-black border-2 border-gray-600 overflow-y-auto relative font-mono text-xs shadow-inner">
                                {floorRange.map(floor => {
                                    const isServiced = focusedCar.servicedFloors[floor - 1];
                                    const isCurrent = Math.round(focusedCar.floor) === floor;
                                    const isTarget = focusedCar.targetFloors.includes(floor);
                                    
                                    return (
                                        <div key={floor} className="flex items-center h-6 border-b border-gray-800 hover:bg-gray-900 select-none group">
                                            {/* Toggle Switch */}
                                            <div 
                                                className="w-8 h-full flex items-center justify-center border-r border-gray-700 cursor-pointer bg-gray-900 group-hover:bg-gray-800"
                                                onClick={() => toggleFloor(focusedCar, floor - 1)}
                                                title="Click to toggle service"
                                            >
                                                <div className={`w-3 h-3 border border-gray-500 shadow-sm ${isServiced ? 'bg-green-500 shadow-[0_0_2px_#0f0]' : 'bg-red-900/50'}`}></div>
                                            </div>
                                            
                                            {/* Floor Number */}
                                            <div className={`w-8 text-center text-gray-400 border-r border-gray-700 ${isTarget ? 'text-yellow-300 font-bold bg-yellow-900/20' : ''}`}>
                                                {floor === 1 ? 'L' : floor}
                                            </div>

                                            {/* Visual Track */}
                                            <div className="flex-1 h-full relative bg-gray-900/50">
                                                <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-gray-800"></div>
                                                {isCurrent && (
                                                    <div className="absolute inset-0 m-[2px] bg-[#b03030] border border-white flex items-center justify-center z-10 shadow-md">
                                                        <span className="text-[9px] text-white font-bold leading-none scale-75">
                                                            {focusedCar.direction === 'UP' ? '▲' : focusedCar.direction === 'DOWN' ? '▼' : '■'}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                            <div className="text-[9px] text-gray-600 mt-1 text-center bg-gray-300 border border-gray-400 p-0.5">
                                Click box to toggle stop
                            </div>
                        </div>

                        {/* RIGHT COLUMN: MANIFEST & STATS */}
                        <div className="flex-1 flex flex-col min-w-0">
                            <div className="win95-inset bg-white p-2 mb-2 text-xs space-y-1">
                                <div className="flex justify-between border-b border-gray-300 pb-1 mb-1">
                                    <span className="text-gray-500">Status</span> 
                                    <span className={`font-bold ${focusedCar.state === 'IDLE' ? 'text-gray-600' : 'text-blue-600'}`}>{focusedCar.state}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Direction</span> 
                                    <span className="font-bold">{focusedCar.direction}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Load</span> 
                                    <span className="font-bold">{passengers.length} / {focusedCar.capacity}</span>
                                </div>
                                <div className="w-full bg-gray-200 h-2 border border-gray-600 relative mt-1">
                                    <div 
                                        className={`h-full ${passengers.length >= focusedCar.capacity ? 'bg-red-500' : 'bg-blue-600'}`}
                                        style={{width: `${Math.min(100, (passengers.length / focusedCar.capacity) * 100)}%`}} 
                                    />
                                </div>
                            </div>

                            <div className="font-bold text-xs mb-1 px-1 flex justify-between items-end">
                                <span>Manifest</span>
                                <span className="text-[10px] text-gray-500">{passengers.length} Pax</span>
                            </div>
                            <div className="win95-inset bg-white flex-1 overflow-y-auto p-1">
                                {passengers.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-gray-400 italic text-xs">
                                        <span>Car is empty</span>
                                    </div>
                                ) : (
                                    passengers.map(p => (
                                        <div key={p.id} className="flex items-center gap-2 border-b border-gray-100 py-1 last:border-0 hover:bg-gray-50">
                                            <div className="w-3 h-5 border border-black/20 shrink-0 relative bg-gray-100">
                                                <div className="absolute inset-0 opacity-80" style={{backgroundColor: p.baseColor}}></div>
                                            </div>
                                            <div className="flex flex-col text-[10px] leading-tight w-full">
                                                <div className="flex justify-between w-full">
                                                    <span className="font-bold text-gray-700">Passenger</span>
                                                    <span className="font-mono bg-gray-200 px-1 rounded text-black">FL {p.targetFloor}</span>
                                                </div>
                                                {p.color !== p.baseColor && <span className="text-red-500 font-bold scale-90 origin-left">STRESSED</span>}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {carTab === 'SCHEDULE' && (
                    <div className="flex flex-col flex-1 min-h-0 bg-[#d0d0d0] p-1 border-2 border-white border-r-gray-500 border-b-gray-500">
                        {/* PALETTE */}
                        <div className="flex gap-2 mb-4 p-2 border border-white border-b-gray-500 border-r-gray-500 bg-gray-200 shadow-sm">
                            <div className="flex flex-col gap-2 w-full">
                                <span className="text-xs font-bold text-gray-600">Select Mode Brush:</span>
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => setSelectedBrush(ElevatorMode.NORMAL)}
                                        className={`flex-1 py-1 text-xs border-2 flex flex-col items-center gap-1 ${selectedBrush === ElevatorMode.NORMAL ? 'border-black bg-white font-bold' : 'border-white border-b-black border-r-black bg-gray-300'}`}
                                    >
                                        <div className="w-4 h-4 bg-gray-400 border border-black"></div> Normal
                                    </button>
                                    <button 
                                        onClick={() => setSelectedBrush(ElevatorMode.UP_PEAK)}
                                        className={`flex-1 py-1 text-xs border-2 flex flex-col items-center gap-1 ${selectedBrush === ElevatorMode.UP_PEAK ? 'border-black bg-white font-bold' : 'border-white border-b-black border-r-black bg-gray-300'}`}
                                    >
                                        <div className="w-4 h-4 bg-red-500 border border-black"></div> Up Peak
                                    </button>
                                    <button 
                                        onClick={() => setSelectedBrush(ElevatorMode.DOWN_PEAK)}
                                        className={`flex-1 py-1 text-xs border-2 flex flex-col items-center gap-1 ${selectedBrush === ElevatorMode.DOWN_PEAK ? 'border-black bg-white font-bold' : 'border-white border-b-black border-r-black bg-gray-300'}`}
                                    >
                                        <div className="w-4 h-4 bg-green-500 border border-black"></div> Down Peak
                                    </button>
                                </div>
                            </div>
                        </div>
                        
                        {/* TIMELINE */}
                        <div className="flex-1 bg-black border-2 border-gray-600 p-2 overflow-y-auto">
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                                {Array.from({length: 24}, (_, i) => i).map(h => {
                                     const mode = focusedCar.schedule ? focusedCar.schedule[h] : ElevatorMode.NORMAL;
                                     let bg = '#666';
                                     if (mode === ElevatorMode.UP_PEAK) bg = '#f00';
                                     if (mode === ElevatorMode.DOWN_PEAK) bg = '#0f0';
                                     const isCurrent = h === currentHour;

                                     return (
                                        <div 
                                            key={h} 
                                            className="flex items-center gap-2 group cursor-pointer"
                                            onMouseDown={() => handleScheduleMouseDown(focusedCar, h)}
                                            onMouseEnter={() => handleScheduleMouseEnter(focusedCar, h)}
                                        >
                                            <span className={`text-xs font-mono w-12 text-right ${isCurrent ? 'text-yellow-300 font-bold' : 'text-gray-400'}`}>
                                                {h.toString().padStart(2, '0')}:00
                                            </span>
                                            <div className="flex-1 h-6 border border-gray-600 relative">
                                                <div className="absolute inset-0" style={{backgroundColor: bg}}></div>
                                                {/* Hover Highlight */}
                                                <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-20"></div>
                                                
                                                {isCurrent && (
                                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 bg-yellow-400 rounded-full animate-pulse shadow-md"></div>
                                                )}
                                            </div>
                                            <div className="text-[10px] w-16 text-gray-500 uppercase tracking-tighter">
                                                {mode.replace('_', ' ')}
                                            </div>
                                        </div>
                                     )
                                })}
                            </div>
                        </div>
                        
                        <div className="mt-2 text-[10px] text-gray-600">
                             Drag to paint. Logic applies <b>only</b> to this car.
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
  }

  // --- SHAFT VIEW (DEFAULT) ---
  const shaftMax = Math.max(...shaftCars.map(e => e.maxFloor));
  const shaftMin = Math.min(...shaftCars.map(e => e.minFloor));

  const rows = [];
  for (let f = MAX_FLOORS; f >= 1; f--) {
      if (f >= shaftMin && f <= shaftMax) {
          const stats = getQueueStats(f);
          const carData = shaftCars.map(car => ({
             car,
             isServiced: car.servicedFloors[f - 1],
             isCurrentFloor: Math.round(car.floor) === f,
             isTarget: car.targetFloors.includes(f),
             isHome: car.returnFloor === f
          }));
          rows.push({ floor: f, stats, cars: carData });
      }
  }

  const windowWidth = 80 + (shaftCars.length * 50);

  return (
    <div 
        className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 win95-window z-[100] shadow-2xl font-['VT323'] flex flex-col h-[600px]"
        style={{ width: Math.max(400, windowWidth) }}
    >
      <div className="bg-[#000080] text-white px-2 py-1 flex justify-between items-center select-none shrink-0">
        <span className="font-bold text-sm">Elevator Bank - {targetElevator.id.slice(-4)}</span>
        <button 
            onClick={onClose}
            className="bg-[#c0c0c0] text-black w-4 h-4 flex items-center justify-center border-t border-l border-white border-b border-r border-black text-xs leading-none active:border-t-black active:border-l-black"
        >
            X
        </button>
      </div>

      <div className="flex-1 p-2 bg-[#c0c0c0] flex flex-col min-h-0">
          <div className="flex gap-2 mb-2 shrink-0">
              <button 
                onClick={() => setMode('SERVICE')}
                className={`flex-1 px-2 py-1 text-sm font-bold border-2 leading-none flex items-center justify-center gap-2
                    ${mode === 'SERVICE' 
                        ? 'border-gray-600 border-t-black border-l-black bg-white shadow-[inset_1px_1px_0px_0px_rgba(0,0,0,0.5)]' 
                        : 'border-white border-b-black border-r-black bg-[#c0c0c0] shadow-sm active:border-t-black active:border-l-black'}
                `}
              >
                  <div className="w-2 h-2 rounded-full bg-green-500"></div>
                  Edit Service Stops
              </button>
              <button 
                onClick={() => setMode('HOME')}
                className={`flex-1 px-2 py-1 text-sm font-bold border-2 leading-none flex items-center justify-center gap-2
                    ${mode === 'HOME' 
                        ? 'border-gray-600 border-t-black border-l-black bg-white shadow-[inset_1px_1px_0px_0px_rgba(0,0,0,0.5)]' 
                        : 'border-white border-b-black border-r-black bg-[#c0c0c0] shadow-sm active:border-t-black active:border-l-black'}
                `}
              >
                  <div className="w-2 h-2 flex items-center justify-center text-blue-800 font-bold text-[10px]">H</div>
                  Set Home Floor
              </button>
          </div>

          <div className="flex text-white bg-[#008080] border-b border-gray-500 text-xs py-1 z-10 font-bold shadow-md shrink-0">
                <div className="w-8 text-center border-r border-white/20 shrink-0">FLR</div>
                <div className="w-6 text-center border-r border-white/20 shrink-0 text-green-300">▲</div>
                <div className="w-6 text-center border-r border-white/20 shrink-0 text-red-300">▼</div>
                {shaftCars.map((car, idx) => (
                    <div 
                        key={car.id} 
                        onClick={() => setFocusedCarId(car.id)}
                        className="w-[50px] text-center border-r border-white/20 shrink-0 flex flex-col cursor-pointer hover:bg-white/20 active:bg-black/20"
                        title="Click to inspect this car"
                    >
                        <span className="underline decoration-dotted decoration-white/50">C{idx + 1}</span>
                        <span className={`text-[9px] font-normal ${car.state === 'IDLE' ? 'text-gray-300' : 'text-white'}`}>
                            {car.passengers.length}/{car.capacity}
                        </span>
                    </div>
                ))}
          </div>
          
          <div className="flex-1 border-2 border-gray-600 bg-black overflow-y-auto relative min-h-0 cursor-default">
                <div className="flex flex-col min-w-full inline-block">
                    {rows.map((row) => (
                        <div 
                            key={row.floor}
                            className="flex items-center h-6 border-b border-gray-800 hover:bg-white/5 select-none"
                        >
                            <div className="w-8 text-center text-gray-400 font-bold text-sm bg-gray-900 h-full flex items-center justify-center border-r border-gray-700 shrink-0">
                                {row.floor === 1 ? 'L' : row.floor}
                            </div>
                            <div className={`w-6 h-full flex items-center justify-center border-r border-gray-700 bg-gray-900/50 shrink-0 text-xs font-bold ${getStressColorClass(row.stats.maxWait)}`}>
                                {row.stats.up > 0 ? row.stats.up : '-'}
                            </div>
                            <div className={`w-6 h-full flex items-center justify-center border-r border-gray-700 bg-gray-900/50 shrink-0 text-xs font-bold ${getStressColorClass(row.stats.maxWait)}`}>
                                {row.stats.down > 0 ? row.stats.down : '-'}
                            </div>
                            {row.cars.map((data) => (
                                <div 
                                    key={data.car.id}
                                    className={`w-[50px] h-full border-r border-gray-700 relative flex items-center justify-center shrink-0
                                        ${mode === 'HOME' ? 'cursor-pointer hover:bg-blue-900/30' : 'cursor-pointer'}
                                        ${data.isServiced 
                                            ? (mode === 'SERVICE' && isDragging ? 'bg-green-900/30' : 'bg-green-900/20') 
                                            : 'bg-[url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAIklEQVQIW2NkQAKrVq36zwjjgzjIHFBMkAFMxC4AF0UWBwB4wQwK52t4LwAAAABJRU5ErkJggg==")] opacity-80'}
                                        ${mode === 'SERVICE' && !data.isServiced ? 'hover:opacity-100' : ''}
                                    `}
                                    onMouseDown={() => handleCellMouseDown(data.car, row.floor, data.isServiced)}
                                    onMouseEnter={() => handleCellMouseEnter(data.car, row.floor)}
                                    onContextMenu={(e) => handleCellContextMenu(e, data.car, row.floor)}
                                >
                                    {data.isHome && (
                                        <div className="absolute inset-0 border-2 border-cyan-400/60 bg-cyan-900/20 z-0 flex items-start justify-start p-0.5">
                                            <span className="text-[10px] font-bold text-cyan-200 bg-cyan-900/80 px-1 rounded border border-cyan-500/50 leading-none select-none shadow-sm z-10">H</span>
                                        </div>
                                    )}
                                    <div className={`w-1 h-1 rounded-full absolute left-1 bottom-1 ${data.isServiced ? 'bg-green-500' : 'bg-red-900'}`}></div>
                                    {data.isTarget && (
                                        <div className="absolute right-1 top-1 w-1.5 h-1.5 border border-yellow-500 rotate-45 z-10"></div>
                                    )}
                                    {data.isCurrentFloor && (
                                        <div className="w-6 h-4 bg-[#b03030] border border-white shadow-md z-20 flex items-center justify-center relative">
                                            <span className="text-[8px] text-white font-bold leading-none drop-shadow-md">
                                                {data.car.direction === 'UP' ? '▲' : data.car.direction === 'DOWN' ? '▼' : '■'}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
          </div>
          
          <div className="mt-2 text-[10px] text-gray-600 text-center border-t border-gray-400 pt-1">
              Click on a car header (C1, C2...) to open its Schedule and Controls.
          </div>
      </div>
    </div>
  );
};

export default ElevatorInspector;
