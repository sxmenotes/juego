import React from 'react';
import { GridCanvas } from './canvas/GridCanvas';
import { BuildDock } from './components/BuildDock';
import { CrisisBar } from './components/CrisisBar';
import { DecisionModal } from './components/DecisionModal';
import { EmergencyControls } from './components/EmergencyControls';
import { EndgameModal } from './components/EndgameModal';
import { EventToast } from './components/EventToast';
import { MissionBanner } from './components/MissionBanner';
import { SettingsModal } from './components/SettingsModal';
import { SideDrawer } from './components/SideDrawer';
import { TileInspector } from './components/TileInspector';
import { TopBar } from './components/TopBar';
import { WelcomeModal } from './components/WelcomeModal';

export const App: React.FC = () => {
  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#060b14] text-slate-100">
      {/* Full-viewport Isometric 2.5D Canvas */}
      <GridCanvas />

      {/* Executive Glass HUD Overlay */}
      <TopBar />
      <CrisisBar />
      <MissionBanner />
      <TileInspector />
      <SideDrawer />
      <EmergencyControls />
      <EventToast />
      <BuildDock />

      {/* Modals */}
      <WelcomeModal />
      <DecisionModal />
      <EndgameModal />
      <SettingsModal />
    </div>
  );
};

export default App;
