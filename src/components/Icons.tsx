import React from 'react';
import {
  Atom,
  BatteryCharging,
  Cloud,
  CloudLightning,
  Cpu,
  Droplets,
  Factory,
  Flame,
  FlaskConical,
  Sun,
  Wind,
} from 'lucide-react';
import { BuildingType, WeatherType } from '../types/game';

export const BuildingIcon: React.FC<{ type: BuildingType; className?: string }> = ({
  type,
  className = 'h-5 w-5',
}) => {
  switch (type) {
    case 'solar':
      return <Sun className={className} />;
    case 'wind':
      return <Wind className={className} />;
    case 'battery':
      return <BatteryCharging className={className} />;
    case 'gas':
      return <Factory className={className} />;
    case 'hydro':
      return <Droplets className={className} />;
    case 'substation':
      return <Cpu className={className} />;
    case 'research_lab':
      return <FlaskConical className={className} />;
    case 'geothermal':
      return <Flame className={className} />;
    case 'fusion':
      return <Atom className={className} />;
  }
};

export const WeatherIcon: React.FC<{ weather: WeatherType; className?: string }> = ({
  weather,
  className = 'h-4 w-4',
}) => {
  switch (weather) {
    case 'clear':
      return <Sun className={className} />;
    case 'windy':
      return <Wind className={className} />;
    case 'cloudy':
      return <Cloud className={className} />;
    case 'heatwave':
      return <Flame className={className} />;
    case 'storm':
      return <CloudLightning className={className} />;
  }
};
