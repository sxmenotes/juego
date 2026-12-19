import { create } from 'zustand';
import { soundEngine } from '../audio/soundEngine';
import {
  BUILDINGS,
  getDemolishRefund,
  getUpgradeCost,
} from '../data/buildings';
import { TECH_MAP } from '../data/techTree';
import {
  clearSavedGame,
  downloadSaveFile,
  hasSavedGame,
  loadGameFromStorage,
  parseSavedState,
  saveGameToStorage,
} from '../engine/saveManager';
import {
  canBuildOnTile,
  computeGridMetrics,
  createInitialState,
  evaluateMissions,
  simulateTick,
} from '../engine/simulation';
import {
  ActiveBuff,
  BatteryMode,
  BuildingType,
  Difficulty,
  FloatingText,
  GameSpeed,
  GameState,
  GridCoord,
  NotificationItem,
} from '../types/game';

export type ActiveTool = BuildingType | 'demolish' | null;
export type DrawerTab = 'contracts' | 'tech' | 'finance' | null;

const GAME_HOURS_PER_REAL_SECOND_AT_1X = 0.55; // ~44 real seconds per full 24h day at 1x

let notifSeq = 1;
let floatSeq = 1;
let lastAutoSaveMs = 0;

interface GameStore {
  game: GameState;
  selectedTool: ActiveTool;
  selectedTile: GridCoord | null;
  activeDrawer: DrawerTab;
  showWelcome: boolean;
  showSettings: boolean;
  hasSave: boolean;
  soundMuted: boolean;
  floatingTexts: FloatingText[];
  notifications: NotificationItem[];

  // Actions
  startNewGame: (difficulty?: Difficulty) => void;
  continueSavedGame: () => void;
  dismissWelcome: () => void;
  setShowSettings: (show: boolean) => void;
  selectTool: (tool: ActiveTool) => void;
  selectTile: (coord: GridCoord | null) => void;
  setActiveDrawer: (tab: DrawerTab) => void;
  setSpeed: (speed: GameSpeed) => void;
  toggleMute: () => void;

  tick: (dtRealSeconds: number) => void;
  buildOnTile: (x: number, y: number) => boolean;
  upgradeTile: (x: number, y: number) => boolean;
  demolishTile: (x: number, y: number) => boolean;
  acceptContract: (id: string) => void;
  researchTech: (id: string) => void;
  claimMission: (id: string) => void;
  takeLoan: () => void;
  repayLoan: () => void;
  setBatteryMode: (mode: BatteryMode) => void;
  toggleAutoImport: () => void;
  resolveEvent: (choiceId: string) => void;
  toggleRationing: () => void;
  triggerOverdrive: () => void;
  payCrisisRepair: () => void;
  dismissVictory: () => void;

  saveGame: () => void;
  exportSave: () => void;
  importSave: (rawJson: string) => boolean;
  resetGame: () => void;
  dismissNotification: (id: string) => void;
  addFloatingText: (gridX: number, gridY: number, text: string, color: string) => void;
  pushNotification: (title: string, message: string, tone: NotificationItem['tone']) => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  game: createInitialState(),
  selectedTool: null,
  selectedTile: null,
  activeDrawer: null,
  showWelcome: true,
  showSettings: false,
  hasSave: hasSavedGame(),
  soundMuted: soundEngine.isMuted(),
  floatingTexts: [],
  notifications: [],

  startNewGame: (difficulty = 'challenge') => {
    const fresh = createInitialState(difficulty);
    saveGameToStorage(fresh);
    soundEngine.playBuild();
    set({
      game: fresh,
      showWelcome: false,
      selectedTool: 'solar',
      selectedTile: null,
      activeDrawer: null,
      hasSave: true,
      floatingTexts: [],
      notifications: [
        {
          id: `n-${notifSeq++}`,
          title: 'Partida en pausa (08:00)',
          message: 'Coloca tu primer generador o pulsa Espacio. ¡La ciudad crecerá rápido!',
          tone: 'info',
          timestamp: Date.now(),
        },
      ],
    });
  },

  continueSavedGame: () => {
    const loaded = loadGameFromStorage();
    if (loaded) {
      soundEngine.playBuild();
      set({
        game: loaded,
        showWelcome: false,
        selectedTool: null,
        selectedTile: null,
        activeDrawer: null,
      });
    } else {
      get().startNewGame();
    }
  },

  dismissWelcome: () => set({ showWelcome: false }),
  setShowSettings: (show) => set({ showSettings: show }),

  selectTool: (tool) => {
    soundEngine.playHover();
    set((s) => ({
      selectedTool: s.selectedTool === tool ? null : tool,
      selectedTile: tool ? null : s.selectedTile,
    }));
  },

  selectTile: (coord) => {
    if (coord) soundEngine.playHover();
    set({ selectedTile: coord });
  },

  setActiveDrawer: (tab) => {
    soundEngine.playHover();
    set((s) => ({ activeDrawer: s.activeDrawer === tab ? null : tab }));
  },

  setSpeed: (speed) => {
    soundEngine.playHover();
    set((s) => ({ game: { ...s.game, speed } }));
  },

  toggleMute: () => {
    const muted = soundEngine.toggleMute();
    set({ soundMuted: muted });
  },

  tick: (dtRealSeconds) => {
    const { game, showWelcome } = get();
    const now = Date.now();

    // Clean expired floating texts
    const activeFloats = get().floatingTexts.filter((f) => now - f.createdAt < 1400);

    if (
      showWelcome ||
      game.speed === 0 ||
      game.gameOver ||
      (game.victoryAchieved && !game.victoryDismissed)
    ) {
      if (activeFloats.length !== get().floatingTexts.length) {
        set({ floatingTexts: activeFloats });
      }
      return;
    }

    const clampedDt = Math.min(dtRealSeconds, 0.12);
    const dtHours = clampedDt * game.speed * GAME_HOURS_PER_REAL_SECOND_AT_1X;
    const nextGame = simulateTick(game, dtHours);

    let nextNotifications = get().notifications;
    if (nextGame.pendingNotifications.length > 0) {
      for (const p of nextGame.pendingNotifications) {
        const existingIdx = nextNotifications.findIndex((n) => n.title === p.title);
        if (existingIdx !== -1) {
          // Deduplicate identical alerts (e.g., repeated blackout warnings) by refreshing in place
          const refreshed: NotificationItem = {
            ...nextNotifications[existingIdx],
            message: p.message,
            tone: p.tone,
            timestamp: now,
          };
          nextNotifications = [
            refreshed,
            ...nextNotifications.filter((_, i) => i !== existingIdx),
          ];
        } else {
          nextNotifications = [
            { ...p, id: `n-${notifSeq++}`, timestamp: now },
            ...nextNotifications,
          ];
        }
      }
      nextNotifications = nextNotifications.slice(0, 4);
      if (nextGame.pendingBlackoutEvent) {
        soundEngine.playWarning();
      } else if (nextGame.pendingNotifications.some((a) => a.tone === 'success')) {
        soundEngine.playCash();
      }
    }

    // Auto-expire notifications older than 7s
    nextNotifications = nextNotifications.filter((n) => now - n.timestamp < 7000);

    // Auto-save every 15 real seconds
    if (now - lastAutoSaveMs > 15000) {
      lastAutoSaveMs = now;
      saveGameToStorage(nextGame);
    }

    set({
      game: nextGame,
      floatingTexts: activeFloats,
      notifications: nextNotifications,
    });
  },

  buildOnTile: (x, y) => {
    const { game, selectedTool } = get();
    if (!selectedTool || selectedTool === 'demolish') return false;

    const check = canBuildOnTile(game, x, y, selectedTool);
    if (!check.ok) {
      soundEngine.playError();
      get().pushNotification('No se puede construir', check.reason ?? 'Acción inválida', 'warning');
      return false;
    }

    const def = BUILDINGS[selectedTool];
    const newGrid = game.grid.map((row, ry) =>
      ry === y
        ? row.map((tile, rx) =>
            rx === x
              ? {
                  ...tile,
                  building: {
                    id: `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                    type: selectedTool,
                    level: 1 as const,
                    builtAtHour: game.totalHours,
                  },
                }
              : tile
          )
        : row
    );

    const nextGame: GameState = {
      ...game,
      grid: newGrid,
      cash: game.cash - def.cost,
      stats: {
        ...game.stats,
        buildingsBuilt: game.stats.buildingsBuilt + 1,
      },
      missions: game.missions.map((m) => ({ ...m })),
    };

    const m = computeGridMetrics(nextGame);
    nextGame.batteryCapacityMWh = m.batteryCapacityMWh;
    nextGame.lastTickStats = {
      ...nextGame.lastTickStats,
      generationMW: m.generationMW,
      solarMW: m.solarMW,
      windMW: m.windMW,
      hydroMW: m.hydroMW,
      geoMW: m.geoMW,
      fusionMW: m.fusionMW,
      upkeepPerHour: m.upkeepPerHour,
      rpPerHour: m.rpPerHour,
      netMW: m.generationMW - nextGame.lastTickStats.demandMW,
      maxChargeMW: m.maxChargeMW,
      maxDischargeMW: m.maxDischargeMW,
    };

    evaluateMissions(nextGame);
    saveGameToStorage(nextGame);
    soundEngine.playBuild();

    const badge =
      def.baseOutputMW > 0
        ? `-${def.cost} · +${def.baseOutputMW}MW`
        : def.baseStorageMWh > 0
        ? `-${def.cost} · +${def.baseStorageMWh}MWh`
        : def.baseRPPerHour > 0
        ? `-${def.cost} · +${def.baseRPPerHour} I+D/h`
        : `-$${def.cost}`;

    set({ game: nextGame });
    get().addFloatingText(x, y, badge, def.accentColor);
    return true;
  },

  upgradeTile: (x, y) => {
    const { game } = get();
    const tile = game.grid[y]?.[x];
    if (!tile?.building || tile.building.level >= 3) return false;

    const targetLevel = (tile.building.level + 1) as 2 | 3;
    const cost = getUpgradeCost(tile.building.type, targetLevel);
    if (game.cash < cost) {
      soundEngine.playError();
      get().pushNotification('Fondos insuficientes', `Necesitas $${cost} para mejorar.`, 'warning');
      return false;
    }

    const newGrid = game.grid.map((row, ry) =>
      ry === y
        ? row.map((t, rx) =>
            rx === x && t.building
              ? { ...t, building: { ...t.building, level: targetLevel } }
              : t
          )
        : row
    );

    const nextGame: GameState = {
      ...game,
      grid: newGrid,
      cash: game.cash - cost,
    };
    const m = computeGridMetrics(nextGame);
    nextGame.batteryCapacityMWh = m.batteryCapacityMWh;
    nextGame.lastTickStats = {
      ...nextGame.lastTickStats,
      generationMW: m.generationMW,
      upkeepPerHour: m.upkeepPerHour,
      rpPerHour: m.rpPerHour,
      netMW: m.generationMW - nextGame.lastTickStats.demandMW,
      maxChargeMW: m.maxChargeMW,
      maxDischargeMW: m.maxDischargeMW,
    };

    saveGameToStorage(nextGame);
    soundEngine.playUpgrade();
    set({ game: nextGame });
    get().addFloatingText(x, y, `¡Nivel ${targetLevel}!`, '#34d399');
    return true;
  },

  demolishTile: (x, y) => {
    const { game } = get();
    const tile = game.grid[y]?.[x];
    if (!tile?.building) return false;

    const refund = getDemolishRefund(tile.building.type, tile.building.level);
    const newGrid = game.grid.map((row, ry) =>
      ry === y
        ? row.map((t, rx) => (rx === x ? { ...t, building: null } : t))
        : row
    );

    const nextGame: GameState = {
      ...game,
      grid: newGrid,
      cash: game.cash + refund,
    };
    const m = computeGridMetrics(nextGame);
    nextGame.batteryCapacityMWh = m.batteryCapacityMWh;
    nextGame.batteryChargeMWh = Math.min(nextGame.batteryChargeMWh, m.batteryCapacityMWh);
    nextGame.lastTickStats = {
      ...nextGame.lastTickStats,
      generationMW: m.generationMW,
      upkeepPerHour: m.upkeepPerHour,
      rpPerHour: m.rpPerHour,
      netMW: m.generationMW - nextGame.lastTickStats.demandMW,
      maxChargeMW: m.maxChargeMW,
      maxDischargeMW: m.maxDischargeMW,
    };

    saveGameToStorage(nextGame);
    soundEngine.playDemolish();
    set((s) => ({
      game: nextGame,
      selectedTile: s.selectedTile?.x === x && s.selectedTile?.y === y ? null : s.selectedTile,
    }));
    get().addFloatingText(x, y, `+$${refund}`, '#fbbf24');
    return true;
  },

  acceptContract: (id) => {
    const { game } = get();
    if (game.contracts.some((c) => c.status === 'active')) {
      soundEngine.playError();
      get().pushNotification('Contrato en curso', 'Completa el contrato activo antes de aceptar otro.', 'warning');
      return;
    }
    const target = game.contracts.find((c) => c.id === id);
    if (!target) return;

    const nextGame: GameState = {
      ...game,
      contracts: game.contracts.map((c) =>
        c.id === id ? { ...c, status: 'active', elapsedHours: 0, stabilitySum: 0, mwSum: 0, ticks: 0 } : c
      ),
    };
    soundEngine.playBuild();
    saveGameToStorage(nextGame);
    set({ game: nextGame });
    get().pushNotification('Contrato aceptado', `${target.title} (${target.durationHours}h)`, 'info');
  },

  researchTech: (id) => {
    const { game } = get();
    const node = TECH_MAP[id];
    if (!node) return;
    if (game.unlockedTechIds.includes(id)) return;
    if (node.requires && !game.unlockedTechIds.includes(node.requires)) {
      soundEngine.playError();
      return;
    }
    if (game.researchPoints < node.costRP || game.cash < node.costCash) {
      soundEngine.playError();
      get().pushNotification(
        'Recursos insuficientes',
        `Requiere ${node.costRP} I+D y $${node.costCash}.`,
        'warning'
      );
      return;
    }

    const nextGame: GameState = {
      ...game,
      researchPoints: game.researchPoints - node.costRP,
      cash: game.cash - node.costCash,
      unlockedTechIds: [...game.unlockedTechIds, id],
      missions: game.missions.map((m) => ({ ...m })),
    };

    const m = computeGridMetrics(nextGame);
    nextGame.batteryCapacityMWh = m.batteryCapacityMWh;
    evaluateMissions(nextGame);
    saveGameToStorage(nextGame);
    soundEngine.playTechUnlock();
    set({ game: nextGame });
    get().pushNotification(`I+D Desbloqueada: ${node.name}`, node.effectLabel, 'success');
  },

  claimMission: (id) => {
    const { game } = get();
    const target = game.missions.find((m) => m.id === id);
    if (!target || !target.completed || target.claimed) return;

    const nextGame: GameState = {
      ...game,
      cash: game.cash + target.rewardCash,
      researchPoints: game.researchPoints + target.rewardRP,
      missions: game.missions.map((m) => (m.id === id ? { ...m, claimed: true } : m)),
    };
    soundEngine.playCash();
    saveGameToStorage(nextGame);
    set({ game: nextGame });
    get().pushNotification(
      `Misión completada: ${target.title}`,
      `+$${target.rewardCash}${target.rewardRP > 0 ? ` · +${target.rewardRP} I+D` : ''}`,
      'success'
    );
  },

  takeLoan: () => {
    const { game } = get();
    if (game.loanDebt >= 5000) {
      soundEngine.playError();
      get().pushNotification('Límite alcanzado', 'La deuda máxima de emergencia es $5,000.', 'warning');
      return;
    }
    const nextGame: GameState = {
      ...game,
      cash: game.cash + 2500,
      loanDebt: game.loanDebt + 2500,
    };
    soundEngine.playCash();
    saveGameToStorage(nextGame);
    set({ game: nextGame });
    get().pushNotification('Bono emitido', 'Recibiste +$2,500. Se amortiza automáticamente.', 'info');
  },

  repayLoan: () => {
    const { game } = get();
    if (game.loanDebt <= 0) return;
    const amount = Math.min(game.loanDebt, game.cash);
    if (amount <= 0) {
      soundEngine.playError();
      return;
    }
    const nextGame: GameState = {
      ...game,
      cash: game.cash - amount,
      loanDebt: game.loanDebt - amount,
    };
    soundEngine.playCash();
    saveGameToStorage(nextGame);
    set({ game: nextGame });
    get().pushNotification('Deuda reducida', `Pagaste $${Math.round(amount)} de la línea de crédito.`, 'success');
  },

  setBatteryMode: (mode) => {
    soundEngine.playHover();
    set((s) => {
      const next = { ...s.game, batteryMode: mode };
      saveGameToStorage(next);
      return { game: next };
    });
    get().pushNotification(
      mode === 'arbitrage' ? 'Baterías: Modo Arbitraje' : 'Baterías: Equilibrio Auto',
      mode === 'arbitrage'
        ? 'Carga en horas baratas y vende en hora punta.'
        : 'Prioriza cubrir cualquier déficit de la red.',
      'info'
    );
  },

  toggleAutoImport: () => {
    soundEngine.playHover();
    set((s) => {
      const next = { ...s.game, autoImportEnabled: !s.game.autoImportEnabled };
      saveGameToStorage(next);
      return { game: next };
    });
  },

  resolveEvent: (choiceId) => {
    const { game } = get();
    const evt = game.activeEvent;
    if (!evt) return;
    const choice = evt.choices.find((c) => c.id === choiceId);
    if (!choice) return;

    if (choice.cashDelta && choice.cashDelta < 0 && game.cash < Math.abs(choice.cashDelta)) {
      soundEngine.playError();
      get().pushNotification('Fondos insuficientes', 'No tienes suficiente caja para esta opción.', 'warning');
      return;
    }

    const nextBuffs: ActiveBuff[] = choice.buff
      ? [...game.activeBuffs, { ...choice.buff, id: `buff-${Date.now().toString(36)}` }]
      : game.activeBuffs;

    const nextGame: GameState = {
      ...game,
      cash: Math.max(0, game.cash + (choice.cashDelta ?? 0)),
      researchPoints: game.researchPoints + (choice.rpDelta ?? 0),
      activeBuffs: nextBuffs,
      activeEvent: null,
      speed: 1,
      stats: {
        ...game.stats,
        eventsResolved: game.stats.eventsResolved + 1,
      },
    };
    soundEngine.playTechUnlock();
    saveGameToStorage(nextGame);
    set({ game: nextGame });
    get().pushNotification(`Decisión: ${evt.title}`, choice.label, 'success');
  },

  toggleRationing: () => {
    const { game } = get();
    const nextEnabled = !game.rationingEnabled;
    soundEngine.playWarning();
    set((s) => {
      const baseNext = { ...s.game, rationingEnabled: nextEnabled };
      const preview = simulateTick(baseNext, 0.0001);
      const next: GameState = {
        ...baseNext,
        lastTickStats: preview.lastTickStats,
      };
      saveGameToStorage(next);
      return { game: next };
    });
    get().pushNotification(
      nextEnabled ? '¡Racionamiento Activado!' : 'Racionamiento Levantado',
      nextEnabled
        ? '-30% demanda, pero -4.5% Confianza/h y -45% ingresos.'
        : 'La ciudad vuelve al consumo normal.',
      nextEnabled ? 'warning' : 'success'
    );
  },

  triggerOverdrive: () => {
    const { game } = get();
    if (game.overdriveCooldownHours > 0 || game.overdriveHoursLeft > 0) {
      soundEngine.playError();
      return;
    }
    soundEngine.playUpgrade();
    set((s) => {
      const baseNext = {
        ...s.game,
        overdriveHoursLeft: 6,
        overdriveCooldownHours: 14,
      };
      const preview = simulateTick(baseNext, 0.0001);
      const next: GameState = {
        ...baseNext,
        lastTickStats: preview.lastTickStats,
      };
      saveGameToStorage(next);
      return { game: next };
    });
    get().pushNotification(
      '¡Overdrive Activado (6h)!',
      '+35% generación total. Mantenimiento al doble (2x).',
      'warning'
    );
  },

  payCrisisRepair: () => {
    const { game } = get();
    const crisis = game.activeCrisis;
    if (!crisis?.repairCost) return;
    if (game.cash < crisis.repairCost) {
      soundEngine.playError();
      get().pushNotification(
        'Fondos insuficientes',
        `Necesitas $${crisis.repairCost} para reparar la avería.`,
        'warning'
      );
      return;
    }
    soundEngine.playTechUnlock();
    set((s) => {
      const next: GameState = {
        ...s.game,
        cash: s.game.cash - (crisis.repairCost ?? 0),
        activeCrisis: null,
        crisisCooldownHours: 18,
        trust: Math.min(100, s.game.trust + 6),
        stats: {
          ...s.game.stats,
          crisesSurvived: s.game.stats.crisesSurvived + 1,
        },
      };
      saveGameToStorage(next);
      return { game: next };
    });
    get().pushNotification(
      'Avería Reparada',
      'Generación restaurada al 100% (+6% Confianza).',
      'success'
    );
  },

  dismissVictory: () => {
    set((s) => ({
      game: { ...s.game, victoryDismissed: true, speed: 1 },
    }));
  },

  saveGame: () => {
    const ok = saveGameToStorage(get().game);
    if (ok) {
      set({ hasSave: true });
      get().pushNotification('Partida guardada', 'Progreso guardado en este navegador.', 'success');
    }
  },

  exportSave: () => {
    downloadSaveFile(get().game);
    get().pushNotification('Archivo exportado', 'Se descargó tu respaldo JSON.', 'info');
  },

  importSave: (rawJson) => {
    const parsed = parseSavedState(rawJson);
    if (!parsed) {
      soundEngine.playError();
      get().pushNotification('Archivo inválido', 'No se pudo cargar la partida JSON.', 'danger');
      return false;
    }
    saveGameToStorage(parsed);
    soundEngine.playBuild();
    set({ game: parsed, hasSave: true, showWelcome: false, showSettings: false });
    get().pushNotification('Partida importada', `Continuando en Día ${parsed.day}.`, 'success');
    return true;
  },

  resetGame: () => {
    clearSavedGame();
    const fresh = createInitialState();
    saveGameToStorage(fresh);
    soundEngine.playDemolish();
    set({
      game: fresh,
      selectedTool: 'solar',
      selectedTile: null,
      activeDrawer: null,
      showSettings: false,
      floatingTexts: [],
      notifications: [
        {
          id: `n-${notifSeq++}`,
          title: 'Nueva partida iniciada',
          message: 'El mapa se ha reiniciado con $2,200.',
          tone: 'info',
          timestamp: Date.now(),
        },
      ],
    });
  },

  dismissNotification: (id) => {
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) }));
  },

  addFloatingText: (gridX, gridY, text, color) => {
    const item: FloatingText = {
      id: `f-${floatSeq++}`,
      gridX,
      gridY,
      text,
      color,
      createdAt: Date.now(),
    };
    set((s) => ({ floatingTexts: [...s.floatingTexts, item] }));
  },

  pushNotification: (title, message, tone) => {
    const item: NotificationItem = {
      id: `n-${notifSeq++}`,
      title,
      message,
      tone,
      timestamp: Date.now(),
    };
    set((s) => ({ notifications: [item, ...s.notifications].slice(0, 4) }));
  },
}));
