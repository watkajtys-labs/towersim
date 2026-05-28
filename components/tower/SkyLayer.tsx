
import React, { memo } from 'react';
import { HOUR_TICK_MS } from '../../constants';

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

export const SkyLayer = memo(({ hour, time }: { hour: number, time: number }) => {
    const currentHourFloat = hour + (time % HOUR_TICK_MS) / HOUR_TICK_MS;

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
